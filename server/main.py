"""
main.py — V5 服务器入口（模块装配）

职责（老大定稿）：
- MAIN 按启动参数装配模块；未激活模块不运行不干扰
- --replay：激活重放模块（登录洪流走素材流）
- 组装 CORE（core.dispatch）+ network.server（网络层）+ 数据库

架构（V5架构总览.md）：
  network.server ──→ core ──→ (generator / codec / account_db / skeleton)
  replay（旁路，--replay 激活才挂载）

启动：
  python -m server.main                    # 纯 CORE 模式（无重放）
  python -m server.main --replay <素材目录>  # 重放模式（登录洪流素材流）
  python -m server.main capture --help     # 登录抓包转档模式
  python -m server.main --self-check       # 自检退出
"""

import argparse
import contextlib
import os
import struct
import sys
import threading
import time
from ipaddress import IPv4Address
from typing import Any

# 强制 UTF-8 编码支持（标准输入输出与 Windows 控制台代码页 65001）
os.environ["PYTHONIOENCODING"] = "utf-8"
os.environ["PYTHONUTF8"] = "1"
for _stream in (sys.stdin, sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        with contextlib.suppress(OSError, ValueError):
            stream: Any = _stream
            stream.reconfigure(encoding="utf-8", errors="replace")
if sys.platform == "win32":
    try:
        import ctypes

        kernel32: Any = ctypes.windll.kernel32
        kernel32.SetConsoleOutputCP(65001)
        kernel32.SetConsoleCP(65001)
    except Exception:
        pass

import server.engine.core as core_mod
import server.engine.generator as _gen

# 网络层与重放模块（--replay 激活才加载）
import server.network.server as server_net
from server import STATE_ROOT
from server.network.protocol.codec import decode as _dec
from server.network.protocol.codec import encode as _enc
from server.storage.account_db import get_db
from server.storage.save_slot_manager import TOTAL_SLOTS, slot_id_to_port

_replay = None


def _load_replay():
    global _replay
    if _replay is None:
        import server.network.replay as replay

        _replay = replay
    return _replay


# ---------------- MAIN 装配 ----------------


def build_core(db=None, generator=None, codec_encode=None, codec_decode=None, log=None):
    """组装 CORE 单例（main 装配用）。"""
    core = core_mod.Core(
        db=db,
        generator=generator,
        codec_encode=codec_encode,
        codec_decode=codec_decode,
        log=log or (lambda *a, **k: None),
    )
    core_mod.set_core(core)
    return core


def _check_protocol_assets(encoder):
    """在打开数据库或监听端口前校验网关所需的协议定义。"""
    for message in ("sc_10039", "sc_10043"):
        if encoder(message, {"result": 1}) != b"\x08\x01":
            raise RuntimeError(
                f"协议数据缺失或不可用: {message}，请检查 lua_proto_messages.json"
            )


def main(argv=None, *, launcher_arg_count=None):
    raw_args = list(sys.argv[1:] if argv is None else argv)
    if raw_args[:1] in (["capture"], ["--capture"]):
        from server.capture.cli import main as capture_main

        return capture_main(raw_args[1:])
    import server.admin.launch_settings as launch_settings

    if launcher_arg_count is None and raw_args[:1] == ["--supervised"]:
        return launch_settings.run_supervised(raw_args[1:])
    ap = argparse.ArgumentParser(
        description="V5 模块化服务器（MAIN 装配）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "官服登录采集与转档\n"
            "  python -m server.main capture --help\n"
            "  python -m server.main capture --auto-tcp [--with-backhome]\n"
            "  python -m server.main capture <上游地址> <上游端口> [--with-backhome]\n"
            "  python -m server.main capture --import-file <文件.bin> --uid <本地UID>\n"
            "自动 TCP 适用于以管理员身份运行的 Windows PC。\n"
            "CDN 资源采集参数适用于正常启动服务。"
        ),
    )
    ap.add_argument(
        "--supervised", action="store_true", help="放在首位，启用命令行托管和面板重启"
    )
    ap.add_argument(
        "--host-ip",
        default="",
        help="对外发布 IP（公网或局域网 IPv4，默认自动检测 LAN 地址）",
    )
    ap.add_argument(
        "--https-port", type=int, default=443, help="HTTPS SDK/区服端口（443 需管理员）"
    )
    ap.add_argument(
        "--http-port",
        type=int,
        default=80,
        help="HTTP 辅助端口（0=关闭，反代部署可禁用）",
    )
    ap.add_argument(
        "--web-bind",
        type=IPv4Address,
        default=IPv4Address("0.0.0.0"),
        help="HTTP/HTTPS 本机监听地址（反代可使用 127.0.0.1）",
    )
    ap.add_argument("--gw-port", type=int, default=8102, help="gateway TCP 端口")
    ap.add_argument("--game-port", type=int, default=8105, help="game TCP 端口")
    ap.add_argument(
        "--capture-cdn",
        action="store_true",
        default=False,
        help="开启官方 CDN 资源智能穿透与抓包（默认关闭）",
    )
    ap.add_argument(
        "--no-capture-cdn",
        action="store_true",
        help="强制禁用官方 CDN 抓包（纯离线模式）",
    )
    ap.add_argument(
        "--cdn-mode",
        choices=("off", "relay", "cache"),
        default="off",
        help="CDN模式：off关闭，relay仅流式穿透（适合本地设备），cache穿透并存盘",
    )
    ap.add_argument(
        "--dns",
        action="store_true",
        help="启动内置轻量 UDP/TCP:53 DNS 服务器（需管理员权限）",
    )
    ap.add_argument(
        "--no-dns",
        action="store_false",
        dest="dns",
        default=argparse.SUPPRESS,
        help="禁用内置 DNS",
    )
    ap.add_argument(
        "--dns-upstream",
        action="append",
        type=IPv4Address,
        metavar="IPv4",
        help="DNS 转发上游，可重复指定；本机代理改写公共 DNS 时可指定局域网路由器",
    )
    ap.add_argument(
        "--dns-upstream-default",
        action="store_const",
        const=None,
        dest="dns_upstream",
        default=argparse.SUPPRESS,
        help="使用默认 DNS 上游",
    )
    ap.add_argument(
        "--replay",
        default="",
        metavar="素材目录",
        help="激活重放模块并指定素材目录（如 archive/20260805_全流程_服务器2_蒂卡拉/complete_replay）",
    )
    ap.add_argument(
        "--frame-delay", type=float, default=0.0, help="登录帧间等待（秒，0 为关闭）"
    )
    ap.add_argument(
        "--shuffle-login-frames",
        action="store_true",
        help="临时测试：将登录帧随机乱序发送",
    )
    ap.add_argument("--frame-override", default="", help="覆盖帧 bin（改数据）")
    ap.add_argument(
        "--battle-port",
        type=int,
        default=6105,
        help="UDP 动态战斗服端口（0=禁用；sc_54007 下发给客户端）",
    )
    ap.add_argument(
        "--db",
        default=os.environ.get("ACCOUNT_DB_PATH", "account.db"),
        help="指定挂载的数据库文件路径或名称 (默认: account.db)",
    )
    ap.add_argument(
        "--res-version",
        default="auto",
        help="资源选择预设：auto=各渠道默认（Windows可读本机PC清单），或原生构建号；精确方案用--resource-profile",
    )
    ap.add_argument(
        "--game-version",
        default="",
        help="缺少渠道信息时的业务默认版本；游戏连接按渠道及原生BASE独立判定",
    )
    ap.add_argument(
        "--resource-profile",
        action="append",
        default=[],
        metavar="渠道=方案",
        help="可重复指定 pc/ios/android=方案名称或短ID（支持中文）",
    )
    ap.add_argument(
        "--list-resource-profiles",
        action="store_true",
        help="列出原生/派生清单名称与短ID并退出",
    )
    ap.add_argument(
        "--check-update",
        action="store_true",
        help="主动检查官方服务器最新版本及差异文件并退出",
    )
    ap.add_argument(
        "--sync-update",
        action="store_true",
        help="主动检查并下载官方最新版本资源与清单并退出",
    )
    ap.add_argument(
        "--client-assets-dir",
        default="",
        help="指定客户端 StreamingAssets 资源目录（用于自动版本探测，留空使用默认官方路径）",
    )
    ap.add_argument(
        "--log-level",
        choices=["DEBUG", "INFO", "WARN", "ERROR"],
        default=os.environ.get("LOG_LEVEL", "INFO").upper(),
        help="设置服务端日志打印级别 (默认: INFO, 可选: DEBUG, INFO, WARN, ERROR)",
    )
    ap.add_argument("--self-check", action="store_true", help="自检并退出")
    ap.add_argument("--custom-domain", default="", help="自定义面板访问域名")
    ap.add_argument(
        "--domain-proxy-mode",
        choices=("none", "semi", "manual", "no_https"),
        default="none",
        help="域名反代对接方式",
    )
    ap.add_argument("--site-conf-path", default="", help="外部站点配置文件绝对路径")
    ap.add_argument("--admin-auth-configured", default=None, help=argparse.SUPPRESS)
    args = launch_settings.parse_args(
        ap, raw_args, launcher_arg_count=launcher_arg_count
    )
    if args.supervised:
        ap.error("--supervised 必须放在首位")

    if args.list_resource_profiles:
        import server.resource_delivery.manifests as resource_manifests

        for profile in resource_manifests.get_status()["profiles"]:
            if not profile.get("removed"):
                print(
                    f"{profile['platform']}={profile['id']}  {profile['label']}  {'可用' if profile['ready'] else '未就绪'}"
                )
        return 0

    if args.check_update:
        import server.resource_delivery.versions as res_version_manager

        res_version_manager.check_and_print_update(sync=False)
        sys.exit(0)

    if args.sync_update:
        import server.resource_delivery.versions as res_version_manager

        result = res_version_manager.check_and_print_update(sync=True)
        sys.exit(result or 0)

    for name in ("https_port", "http_port", "gw_port", "game_port", "battle_port"):
        minimum = 0 if name in ("http_port", "battle_port") else 1
        if not minimum <= getattr(args, name) <= 65535:
            ap.error(f"{name} 端口范围错误")
    from server.admin.access import validate_environment

    validate_environment()
    if not args.self_check:
        from server.admin.linux.manager import check_ports

        try:
            check_ports(
                args.https_port,
                args.http_port,
                args.gw_port,
                args.game_port,
                args.battle_port,
                str(args.web_bind),
                args.dns,
            )
        except OSError as exc:
            ap.error(str(exc))

    import server.engine.logger as _logger

    _logger.set_level(args.log_level)

    try:
        _check_protocol_assets(_enc)
    except Exception as exc:
        ap.error(f"协议资源校验失败，未打开数据库或监听端口: {exc}")

    # 确定权威数据库挂载路径（默认使用 account.db 生产库）
    target_db = args.db
    if not os.path.isabs(target_db):
        cand = os.path.join(STATE_ROOT, target_db)
        if os.path.exists(cand) or not os.path.exists(target_db):
            target_db = cand
    target_db = os.path.abspath(target_db)
    os.environ["ACCOUNT_DB_PATH"] = target_db
    import server.storage.account_db as account_db

    account_db.DEFAULT_DB = target_db
    import server.storage.gm_reader as gm_reader

    gm_reader.DEFAULT_DB = target_db

    # 同步初始化多存档管理器活跃库
    slot_mgr = None
    try:
        from server.storage.save_slot_manager import get_slot_manager

        slot_mgr = get_slot_manager(
            str(STATE_ROOT), base_port=args.gw_port, game_port=args.game_port
        )
        slot_mgr.set_active_db(target_db)
    except Exception as _e:
        _logger.log(f"多存档管理器初始化异常: {_e}", "WARN", module="SAVE")

    # Resource channel selections and global gameplay are independent.
    import server.resource_delivery.manifests as resource_manifests
    import server.resource_delivery.versions as res_version_manager

    target_res_ver = str(args.res_version).strip()
    client_dir = args.client_assets_dir.strip() if args.client_assets_dir else None
    game_version = args.game_version.strip()
    if not game_version and target_res_ver.isdigit():
        game_version = (
            target_res_ver  # compatibility with existing numeric CMD commands
        )
    if game_version:
        changed, reason = res_version_manager.set_current_version(game_version)
        if not changed:
            raise ValueError(reason)
    resource_manifests.configure_startup(
        target_res_ver, client_dir, args.resource_profile
    )

    # 记录服务启动时间戳
    server_start_ts = int(time.time())
    os.environ["SERVER_START_TIME"] = str(server_start_ts)
    gm_reader.SERVER_START_TIME = server_start_ts

    log_dir = os.path.join(STATE_ROOT, "logs")
    os.makedirs(log_dir, exist_ok=True)
    live_log_path = os.path.join(log_dir, "server_live.log")

    # 启动时轮转历史日志，保证当前会话启动时不加载过往残留日志
    if os.path.isfile(live_log_path):
        try:
            prev_log_path = os.path.join(log_dir, "server_live.prev.log")
            if os.path.isfile(prev_log_path):
                os.remove(prev_log_path)
            os.rename(live_log_path, prev_log_path)
        except Exception:
            pass

    class _TeeLogger:
        def __init__(self, stream, file_path):
            self.stream = stream
            # _TeeLogger 与进程同生命周期，无法用 with
            self.file = open(file_path, "w", encoding="utf-8", buffering=1)  # noqa: SIM115
            self.lock = threading.Lock()

        def write(self, data):
            with self.lock:
                try:
                    self.stream.write(data)
                    self.stream.flush()
                except UnicodeEncodeError:
                    try:
                        enc = getattr(self.stream, "encoding", "utf-8") or "utf-8"
                        safe_text = data.encode(enc, errors="replace").decode(enc)
                        self.stream.write(safe_text)
                        self.stream.flush()
                    except Exception:
                        pass
                except Exception:
                    pass
                try:
                    self.file.write(data)
                    self.file.flush()
                except Exception:
                    pass

        def flush(self):
            with self.lock:
                with contextlib.suppress(Exception):
                    self.stream.flush()
                with contextlib.suppress(Exception):
                    self.file.flush()

    if not isinstance(sys.stdout, _TeeLogger):
        sys.stdout = _TeeLogger(sys.stdout, live_log_path)
        sys.stderr = _TeeLogger(sys.stderr, live_log_path)

    # 统一挂接服务端日志器
    log = _logger.log

    curr_ver = res_version_manager.get_current_version()
    log(f"业务版本 Build {curr_ver}；资源按各渠道清单选择独立分发", module="VERSION")
    client_info = res_version_manager.get_detected_client_info()
    if client_info.get("detected"):
        log(
            f"PC本机资源提示: {client_info.get('matched_file')}（仅PC渠道）",
            module="VERSION",
        )

    import server.network.certificates as gen_cert
    import server.resource_delivery.cdn.proxy as cdn_proxy

    host_ip = args.host_ip.strip() if args.host_ip else gen_cert.get_default_lan_ip()
    server_net.set_host_ip(host_ip)
    capture_mode = (
        "off" if args.no_capture_cdn else "cache" if args.capture_cdn else args.cdn_mode
    )
    if capture_mode != "off":
        try:
            outbound_ip = cdn_proxy.select_source_ip(host_ip)
            cdn_proxy.set_source_ip(outbound_ip)
        except (OSError, ValueError) as error:
            capture_mode = "off"
            log(
                f"CDN 出站地址未就绪，已关闭被动捕获，本地服务继续启动: {error}",
                "WARN",
                module="CDN",
            )
        else:
            log(f"CDN 本机出站 IP: {outbound_ip}", module="NET")
    cdn_proxy.set_capture_mode(capture_mode)
    log(f"对外发布 IP: {host_ip}", module="NET")
    server_net.set_host_ip_explicit(bool(args.host_ip and args.host_ip.strip()))

    if args.self_check:
        print("=== 深空之眼单机服务核心自检 ===")
        print(f"工作目录: {os.path.dirname(os.path.abspath(__file__))}")
        print("网络核心: OK (network.server)")
        curr_ver = res_version_manager.get_current_version()
        curr_cfg = res_version_manager.get_version_config(curr_ver)
        client_info = res_version_manager.get_detected_client_info()
        print(f"分发版本: {curr_ver} ({curr_cfg['display_name']})")
        if client_info.get("detected"):
            print(
                f"资源对齐: [已对齐] 命中客户端 Build {client_info['version']} ({client_info['matched_file']})"
            )
        else:
            print(f"资源对齐: [未对齐/兜底] {client_info.get('detail')}")
        print(
            f"CDN 抓包: {'[已开启]' if cdn_proxy.is_capture_enabled() else '[已关闭]'}"
        )
        print(f"局域网IP: {host_ip}")
        print(f"CORE 操作注册表: {sorted(core_mod.OPERATIONS.keys())}")
        print(f"代码版操作数: {len(core_mod.OPERATIONS)}")
        try:
            import server.engine.middleware as _mw

            print(f"骨架条目: {len(_mw.load_skeleton())}")
        except Exception as e:
            print(f"骨架加载: 跳过 ({e})")
        print("自检通过")
        return 0

    # ---------------- 服务端单例生命周期管理 (Singleton Process Management) ----------------
    # 严格遵循同名同路径进程匹配原则；严禁通过端口占用判断或杀伤进程，杜绝误杀 Nginx/系统关键服务
    try:
        from server.admin.linux.manager import is_server_process, stop_server_process
    except ImportError:
        is_server_process: Any = None
        stop_server_process: Any = None

    curr_pid = os.getpid()
    pid_file = os.path.join(STATE_ROOT, ".server.pid")

    if os.path.isfile(pid_file):
        try:
            with open(pid_file, encoding="utf-8") as f:
                raw_pid = f.read().strip()
            if raw_pid.isdigit():
                old_pid = int(raw_pid)
                if old_pid > 0 and old_pid != curr_pid:
                    if is_server_process and is_server_process(old_pid, STATE_ROOT):
                        log(
                            f"发现同目录下正在运行的上一实例 (PID: {old_pid})，正在安全停止...",
                            module="MAIN",
                        )
                        stop_server_process(STATE_ROOT)
                        log(f"上一实例 PID {old_pid} 已安全终止。", module="MAIN")
                    else:
                        # PID 已失效或属于非游戏无关进程，仅清理过期文件，绝不误杀
                        with contextlib.suppress(Exception):
                            os.remove(pid_file)
        except Exception:
            pass

    try:
        with open(pid_file, "w", encoding="utf-8") as f:
            f.write(str(curr_pid))
    except Exception as e:
        log(f"记录 .server.pid 失败: {e}", "WARN", module="MAIN")

    if sys.platform == "win32":
        try:
            import ctypes

            ctypes.windll.kernel32.SetConsoleTitleW(
                f"Tianchuan San (Mirfak) Server [PID: {curr_pid}]"
            )
        except Exception:
            pass

    log(f"进程就绪，当前服务单例 PID: {curr_pid}", module="MAIN")

    # 自动校验与生成 ATS 合规双层证书与 iPhone 描述文件（若已有对应证书则不主动生成）
    if not gen_cert.generate_dual_layer_certs(
        extra_ips=[host_ip], log=log, force=False
    ):
        log("证书准备失败，请在启动壳重新部署证书后再启动。", module="CERT")
        return 1

    # 启动可选内置 DNS 服务
    if args.dns:
        import server.network.dns as dns_server

        upstreams = (
            [(str(ip), 53) for ip in args.dns_upstream] if args.dns_upstream else None
        )
        dns_server.start_dns_service(host_ip=host_ip, log=log, upstreams=upstreams)

    # 装配数据库 + CORE
    db = get_db(target_db)
    owner_uid = _gen.bind_save_owner(db)
    core = build_core(
        db=db, generator=_gen, codec_encode=_enc, codec_decode=_dec, log=log
    )
    log(f"权威数据库挂载: {os.path.basename(target_db)} ({target_db})", module="MAIN")
    log(f"默认登录账号 UID={owner_uid}", module="MAIN")
    log(f"CORE 装配完成，操作注册 {len(core_mod.OPERATIONS)} 个", module="MAIN")

    # 挂载版本守卫：若当前客户端资源分发版本为 229，执行幂等清洗下架 311 专属卡池
    try:
        from server.domains.gacha.draw import DrawService

        draw_svc = DrawService.get_instance(db=db)
        cleaned = draw_svc.sanitize_pools_for_version(curr_ver)
        if cleaned > 0:
            log(
                f"启动版本守卫拦截: 已自动下架 {cleaned} 个 Build 311 专属卡池并同步活动状态",
                module="GACHA",
            )
    except Exception as _e_sanitize:
        log(f"启动版本守卫异常: {_e_sanitize}", "WARN", module="GACHA")

    # 装配全局时间与周期事件订阅器
    import server.engine.timer_listeners as timer_listeners

    timer_listeners.register_timer_listeners()

    # 注册进程优雅退出信号捕获与生命周期清理
    import atexit
    import signal

    import server.engine.event_bus as event_bus

    _gws = None
    _srv = None
    _battle_srv = None
    _shutting_down = False
    from server.network.login_prewarm import LoginPrewarm

    login_prewarm = LoginPrewarm()
    login_prewarm.start(
        target_db,
        slot_mgr.registered_save_paths if slot_mgr else lambda: (),
        curr_ver,
        log,
        include_channel_versions=True,
    )

    def _shutdown_server(signum=None):
        nonlocal _shutting_down
        if _shutting_down:
            return
        _shutting_down = True
        login_prewarm.close()
        if signum is not None:
            log(f"收到进程退出信号 ({signum})，正在安全停止服务...", module="MAIN")
        else:
            log("正在安全停止服务...", module="MAIN")

        with contextlib.suppress(Exception):
            event_bus.bus.emit(
                event_bus.Events.SERVER_SHUTDOWN,
                ctx=core,
                uid=None,
                shutdown_ts=int(time.time()),
            )

        # 1. 立即清除 .server.pid
        try:
            pid_file = os.path.join(STATE_ROOT, ".server.pid")
            if os.path.isfile(pid_file):
                os.remove(pid_file)
        except Exception:
            pass

        # 2. 快速释放所有服务器套接字与监听池
        if _gws is not None:
            try:
                _gws.shutdown()
                _gws.server_close()
            except Exception:
                pass
        if _srv is not None:
            with contextlib.suppress(Exception):
                _srv.server_close()
        if _battle_srv is not None:
            with contextlib.suppress(Exception):
                _battle_srv.stop()

        try:
            from server.resource_delivery.cdn.download_queue import close_manager

            close_manager()
        except Exception as error:
            log(f"主动下载队列退出失败: {error}", "WARN", module="CDN")

        log("服务端已安全停止，端口与资源已释放。", module="MAIN")
        if signum is not None:
            os._exit(0)

    try:
        signal.signal(signal.SIGINT, lambda s, f: _shutdown_server(s))
        signal.signal(signal.SIGTERM, lambda s, f: _shutdown_server(s))
    except Exception:
        pass

    atexit.register(lambda: _shutdown_server())

    # 准备并校验客户端静态资源清单与语音包文件 (resources & D:\iOS_DATA)
    # 纯本地模式不得触发任何官方 CDN 请求，只同步已经存在的本地清单。
    try:
        if cdn_proxy.get_capture_mode() != "cache":
            log(
                f"CDN模式{cdn_proxy.get_capture_mode()}：跳过启动清单自动下载",
                module="CDN",
            )
        else:
            import server.resource_delivery.fetch as fetch_manifests

            fetch_manifests.prepare_manifests(log=log)
        cdn_proxy.sync_initial_manifests()
        log(f"资源存储路径已就绪: {cdn_proxy.get_data_dir()}", module="CDN")
    except Exception as e:
        log(f"静态资源准备异常: {e}", "WARN", module="CDN")

    # 装配重放模块（--replay 激活才加载）
    replay_mod = None
    material = None
    if args.replay and os.path.isdir(args.replay):
        replay_mod = _load_replay()
        override_map = {}
        if args.frame_override and os.path.isfile(args.frame_override):
            with open(args.frame_override, "rb") as fh:
                data = fh.read()
            try:
                import re as _re

                m = _re.match(r"(\d+)_", os.path.basename(args.frame_override))
                cmd = int(m.group(1)) if m else None
                if cmd is None and len(data) >= 7:
                    cmd = struct.unpack(">H", data[5:7])[0]
                if cmd:
                    override_map[cmd] = data
                    log(f"帧覆盖 cmd={cmd}", module="REPLAY")
            except Exception:
                pass
        material = replay_mod.load_replay_material(args.replay, override_map)
        # 登录分段提取（gw_seq/game_resp_map/gw_resp_map）
        _seg = replay_mod.split_login_segments(material["frames"], override_map)
        material["gw_seq"] = _seg["gw_seq"]
        material["game_resp_map"] = _seg["game_resp_map"]
        material["gw_resp_map"] = _seg["gw_resp_map"]
        log(
            f"重放模块激活: {len(material['frames'])} 帧素材, gw_seq={len(_seg['gw_seq'])}",
            module="REPLAY",
        )
    else:
        log("重放模块未激活（原生动态调度模式）", module="REPLAY")

    # 启动 UDP 动态战斗服（XServer/KCP 协议，2026-08-22 V5 重写版）
    battle_srv = None
    if args.battle_port > 0:
        import server.engine.middleware as _mw
        import server.network.battle as _bs

        battle_srv = _bs.BattleServer(
            args.battle_port,
            log=lambda *a, **k: log(*a, module="BATTLE"),
            server_ts=time.time,
            bind_host="0.0.0.0",
        )
        # 132 结果由战斗服内部登记（get_result/pop_battle_result 取用），
        # 客户端战毕必然回发 cs_54032 → h_54032 结算引擎被动应答，无需 UDP 线程推 TCP
        _mw.set_battle_server(battle_srv, args.battle_port, host_ip=host_ip)
        threading.Thread(target=battle_srv.run, daemon=True).start()
        log(
            f"UDP 动态战斗服监听 0.0.0.0:{args.battle_port}（下发目标 {host_ip}:{args.battle_port}）",
            module="BATTLE",
        )
    _battle_srv = battle_srv

    # 启动 game TCP 服务器（网络层）
    srv = server_net.start_game_server(
        args.game_port,
        core,
        db,
        _gen,
        _enc,
        _dec,
        replay=replay_mod,
        material=material,
        frame_delay=args.frame_delay,
        login_prewarm=login_prewarm,
        shuffle_login_frames=args.shuffle_login_frames,
    )
    _srv = srv
    log(f"game TCP 监听 {args.game_port}", module="NET")

    # 启动 gateway TCP 服务器池（登录握手与多存档槽位管理）
    gws = server_net.start_gateway_server(
        args.gw_port,
        core,
        db,
        _gen,
        _enc,
        _dec,
        material=material,
        host_ip=host_ip,
        game_port=args.game_port,
        game_server=srv,
    )
    gws.game_port = args.game_port
    gws.game_server = srv
    _gws = gws
    gw_thread = threading.Thread(target=gws.serve_forever, daemon=True)
    gw_thread.start()
    log(
        f"gateway TCP 服务器池监听 {args.gw_port}..{slot_id_to_port(TOTAL_SLOTS, args.gw_port, args.game_port)} (跳过 {args.game_port}) (下发目标 IP: {host_ip})",
        module="NET",
    )

    # 启动 HTTPS（SDK 层 + HTTP:80 辅助 + 官方 CDN 抓包拦截）
    restart_requested = threading.Event()

    def request_restart():
        restart_requested.set()
        srv.shutdown()

    launch_settings.configure(args, request_restart)
    app = server_net.build_https_app(
        core,
        material,
        args.game_port,
        args.gw_port,
        host_ip=host_ip,
        https_port=args.https_port,
        battle_port=args.battle_port,
        start_time=server_start_ts,
    )
    https_thread = threading.Thread(
        target=server_net.start_https,
        args=(app, args.https_port),
        kwargs={"http_port": args.http_port, "bind_ip": str(args.web_bind)},
        daemon=True,
    )
    https_thread.start()
    log(
        f"HTTPS(SDK) 监听 {args.web_bind}:{args.https_port}，HTTP 辅助端口 {args.http_port or '关闭'}",
        module="NET",
    )

    curr_ver = res_version_manager.get_current_version()
    curr_cfg = res_version_manager.get_version_config(curr_ver)
    client_info = res_version_manager.get_detected_client_info()

    print("=" * 64, flush=True)
    print("  [*] 深空之眼单机服务核心已启动：", flush=True)
    print(f"  - 宿主机局域网 IP : {host_ip}", flush=True)
    print(f"  - 客户端分发版本   : {curr_ver} ({curr_cfg['display_name']})", flush=True)
    if client_info.get("detected"):
        print(
            f"  - 客户端资源对齐   : [已对齐] 命中客户端 Build {client_info['version']} ({client_info['matched_file']})",
            flush=True,
        )
    else:
        print(
            f"  - 客户端资源对齐   : [未对齐/兜底] {client_info.get('detail')}",
            flush=True,
        )
    web_base = (
        (f"http://{host_ip}" + (f":{args.http_port}" if args.http_port != 80 else ""))
        if args.http_port
        else f"https://{host_ip}:{args.https_port}"
    )
    console_base = f"https://{host_ip}:{args.https_port}"
    if args.web_bind.is_loopback:
        web_base = console_base = "反代对外 HTTPS 地址"
    print(f"  - 根证书安装地址   : {web_base}/cert", flush=True)
    print(
        f"  - PC 端资源落盘目录 : {cdn_proxy.PLATFORM_DIRS.get('pc') or '未选择，请在Web面板配置'}",
        flush=True,
    )
    print(
        f"  - iOS 端资源落盘目录: {cdn_proxy.PLATFORM_DIRS.get('ios') or '未选择，请在Web面板配置'}",
        flush=True,
    )
    print(
        f"  - 官方资源智能抓包 : {'[已开启] (双向流式转发 + 物理分盘落库)' if cdn_proxy.is_capture_enabled() else '[已关闭] (纯本地缓存)'}",
        flush=True,
    )
    print(f"  - GM 运维控制台    : {console_base}/web/", flush=True)
    print(f"  - 客户端关于与排障 : {web_base}/web/agreement.html", flush=True)
    print("=" * 64, flush=True)

    try:
        retries = 0
        while True:
            try:
                srv.serve_forever()
                break
            except KeyboardInterrupt:
                log("正常退出 (KeyboardInterrupt)", module="MAIN")
                break
            except Exception as e:
                retries += 1
                if retries >= 3:
                    log(
                        f"game TCP 连续异常达到 3 次，停止服务: {e}",
                        "ERROR",
                        module="MAIN",
                    )
                    raise
                log(
                    f"game TCP 捕获异常: {e}，重试 {retries}/2...",
                    "WARN",
                    module="MAIN",
                )
                time.sleep(1)
    finally:
        _shutdown_server()
    return launch_settings.RESTART_EXIT_CODE if restart_requested.is_set() else 0


if __name__ == "__main__":
    sys.exit(main())
