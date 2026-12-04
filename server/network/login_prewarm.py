import json
import os
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from contextlib import closing
from hashlib import sha256
from importlib import import_module
from multiprocessing import get_context
from pathlib import Path
from threading import Event, Lock, Thread

from server.network.login_prewarm_policy import plan_login_prewarm
from server.storage.account_db import AccountDB


def _shop_inputs(db, version):
    from server.domains.commerce.shop import ShopService

    service = ShopService.__new__(ShopService)
    service.db = db
    return service.get_shop_cfg_payload(version)


def _fingerprint(inputs):
    return sha256(
        json.dumps(inputs, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).digest()


def _encode_shop(inputs):
    from server.network.protocol.codec import encode

    return encode("sc_20007", inputs)


def _encode_shop_versions(inputs_by_version):
    return [
        (version, _fingerprint(inputs), _encode_shop(inputs))
        for version, inputs in inputs_by_version
    ]


class _HeroReads:
    def __init__(self, db):
        self.db = db
        self.inputs = []
        self.failed = False

    def query(self, sql, args=()):
        try:
            rows = self.db.query(sql, args)
            self.inputs.append((sql, args, _fingerprint(rows)))
            return rows
        except Exception:
            self.failed = True
            raise


def _preload_login_config(log, stop):
    loaders = (
        ("server.domains.minigames.warchess.service", ()),
        ("server.engine.generator", ("_assignment_phases",)),
        (
            "server.domains.heroes.illustrated",
            ("_get_illu_meta", "_get_stage_media_graph", "_get_collect_picture_cfg"),
        ),
        ("server.domains.achievement.service", ("_ensure_cfg",)),
        ("server.domains.activities.content", ("_data",)),
    )
    ready = 0
    for name, getters in loaders:
        if stop.is_set():
            break
        try:
            module = import_module(name)
            for getter in getters:
                getattr(module, getter)()
            ready += 1
        except Exception as error:
            log(f"[login-prewarm] 静态配置 {name} 加载失败: {error}", "WARN")
    log(f"[login-prewarm] 静态配置已就绪 {ready}/{len(loaders)} 组", "INFO")


def _lower_worker_priority():
    try:
        if os.name == "nt":
            import ctypes
            from ctypes import wintypes

            kernel = ctypes.WinDLL("kernel32")
            get_process = kernel.GetCurrentProcess
            get_process.argtypes = []
            get_process.restype = wintypes.HANDLE
            set_priority = kernel.SetPriorityClass
            set_priority.argtypes = [wintypes.HANDLE, wintypes.DWORD]
            set_priority.restype = wintypes.BOOL
            below_normal_priority_class = 0x00004000
            set_priority(get_process(), below_normal_priority_class)
        elif hasattr(os, "nice"):
            os.nice(5)
    except OSError:
        pass


class LoginPrewarm:
    def __init__(self):
        self._payloads = {}
        self._heroes = {}
        self._lock = Lock()
        self._stop = Event()
        self._thread = None

    def start(
        self,
        default_path,
        registered_paths,
        version,
        log,
        *,
        include_channel_versions=False,
    ):
        self._thread = Thread(
            target=self._run,
            args=(
                default_path,
                registered_paths,
                str(version),
                log,
                include_channel_versions,
            ),
            name="login-prewarm",
            daemon=True,
        )
        self._thread.start()

    def close(self):
        self._stop.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join()
        with self._lock:
            self._payloads.clear()
            self._heroes.clear()

    def hero_payload(self, db, uid):
        path = getattr(db, "path", None)
        if not path or path == ":memory:" or not uid:
            return None
        key = (os.path.normcase(os.path.abspath(path)), int(uid))
        with self._lock:
            entry = self._heroes.get(key)
        if entry is None:
            return None
        inputs, payload = entry
        try:
            with db.transaction():
                if all(
                    _fingerprint(db.query(sql, args)) == signature
                    for sql, args, signature in inputs
                ):
                    return payload
        except Exception:
            return None
        with self._lock:
            if self._heroes.get(key) is entry:
                self._heroes.pop(key, None)
        return None

    def _prepare_hero(self, path, db):
        from server.domains.activities.archive import ArchiveService
        from server.domains.heroes.codec import build_hero_payload
        from server.engine.generator import resolve_save_owner_uid

        ArchiveService.get_instance()
        with db.transaction():
            uid = resolve_save_owner_uid(db)
            reads = _HeroReads(db)
            payload = build_hero_payload(reads, uid)
        if payload and reads.inputs and not reads.failed and not self._stop.is_set():
            with self._lock:
                self._heroes[(path, int(uid))] = (tuple(reads.inputs), payload)

    def shop_payload(self, db, version):
        path = getattr(db, "path", None)
        if not path or path == ":memory:":
            return None
        key = (os.path.normcase(os.path.abspath(path)), str(version))
        with self._lock:
            entry = self._payloads.get(key)
        if entry is None:
            return None
        if _fingerprint(_shop_inputs(db, version)) == entry[0]:
            return entry[1]
        with self._lock:
            if self._payloads.get(key) is entry:
                self._payloads.pop(key, None)
        return None

    def _run(
        self, default_path, registered_paths, version, log, include_channel_versions
    ):
        try:
            if self._stop.is_set() or not Path(default_path).is_file():
                return
            paths = dict.fromkeys(
                os.path.normcase(os.path.abspath(path))
                for path in (default_path, *registered_paths())
                if Path(path).is_file()
            )
            plan = plan_login_prewarm(len(paths))
            if self._stop.is_set() or not plan.worker_count:
                return
            _preload_login_config(log, self._stop)
            versions = [version]
            if include_channel_versions:
                try:
                    from server.resource_delivery.manifests import get_status

                    for channel in get_status()["platforms"].values():
                        native = str(
                            channel["effective"].get("base_resource_version") or ""
                        )
                        if native and native not in versions:
                            versions.append(native)
                except Exception as error:
                    log(f"[login-prewarm] 获取分发版本失败: {error}", "WARN")
            log(
                f"[login-prewarm] sc_20007 Build {','.join(versions)}，{plan.target_count} 档，"
                f"{plan.worker_count} 个后台进程",
                "INFO",
            )
            targets = iter(list(paths)[: plan.target_count])
            pending = {}
            exhausted = False
            with ProcessPoolExecutor(
                max_workers=plan.worker_count,
                mp_context=get_context("spawn"),
                initializer=_lower_worker_priority,
            ) as pool:
                while not self._stop.is_set():
                    for _ in range(plan.worker_count - len(pending)):
                        if exhausted or self._stop.is_set():
                            break
                        path = next(targets, None)
                        if path is None:
                            exhausted = True
                            break
                        try:
                            with closing(
                                AccountDB.open_existing(path, readonly=True)
                            ) as db:
                                try:
                                    self._prepare_hero(path, db)
                                except Exception as error:
                                    log(
                                        f"[login-prewarm] {Path(path).name} 角色帧预热失败: {error}",
                                        "WARN",
                                    )
                                inputs = [
                                    (build, _shop_inputs(db, build))
                                    for build in versions
                                ]
                        except Exception as error:
                            log(
                                f"[login-prewarm] {Path(path).name} 商店配置读取失败: {error}",
                                "WARN",
                            )
                            continue
                        if not self._stop.is_set():
                            pending[pool.submit(_encode_shop_versions, inputs)] = path
                    if not pending:
                        if exhausted:
                            break
                        continue
                    for future in wait(pending, return_when=FIRST_COMPLETED).done:
                        path = pending.pop(future)
                        try:
                            results = future.result()
                        except Exception as error:
                            log(
                                f"[login-prewarm] {Path(path).name} 商店配置编码失败: {error}",
                                "WARN",
                            )
                            continue
                        if not self._stop.is_set():
                            with self._lock:
                                for build, signature, payload in results:
                                    if payload:
                                        self._payloads[(path, build)] = (
                                            signature,
                                            payload,
                                        )
                for future in pending:
                    future.cancel()
            log(
                f"[login-prewarm] sc_14009 已就绪 {len(self._heroes)}/{plan.target_count} 档，"
                f"sc_20007 已就绪 {len(self._payloads)}/{plan.target_count * len(versions)} 项",
                "INFO",
            )
        except Exception as error:
            log(f"[login-prewarm] 启动预热失败，后续按需组帧: {error}", "WARN")
