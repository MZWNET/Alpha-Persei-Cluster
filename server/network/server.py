"""
network.server — V5 网络层（唯一碰 socket 的模块）

职责（老大定稿：组件独立模块，单向依赖）：
- TCP 监听（gateway/game）、每连接一线程
- 收帧 → transport 切帧/解 zlib → CoreRequest → core.dispatch → 组帧回发
- idx/srv 由网络层分配（传输计数，CORE 不碰）
- 登录洪流：replay 模块激活时 cs_10200 走素材流

依赖：transport（帧层）+ core（CORE 分发）。被 main.py 装配。
"""

import collections
import contextlib
import ipaddress
import os
import socket
import socketserver
import threading
import time
import uuid
from typing import Any

import server.engine.core as core_mod
import server.engine.generator as _gen
import server.network.certificates as gen_cert
from server.engine.logger import log as _logger_log
from server.network.transport import FrameParser, pack_down, unpack_up

_CUR_DIR = os.path.dirname(os.path.abspath(__file__))

_HOST_IP = [gen_cert.get_default_lan_ip()]
_HOST_IP_EXPLICIT = [True]


def get_host_ip():
    """获取当前配置的宿主机局域网 IP。"""
    return _HOST_IP[0]


def set_host_ip(ip):
    """设置宿主机局域网 IP。"""
    if ip and ip != "0.0.0.0":
        _HOST_IP[0] = str(ip)


def set_host_ip_explicit(explicit):
    _HOST_IP_EXPLICIT[0] = bool(explicit)


def is_host_ip_explicit():
    return bool(_HOST_IP_EXPLICIT[0])


# 全量数据初始化/快照帧（通常仅在登录洪流或初次拉取时全量下发一次）：
# 运行时业务操作中若被二次推送，极易因空包清空客户端对应系统内存（如 17009 空包清空材料，14009 空包清空英雄），
# 或引发客户端大列表重排刷新卡顿。通用网络层检测到此类帧二次推送时显式报警，方便后续开发与智能体缉查定位。
FULL_SYNC_FRAMES = {
    17009,  # 材料全量 (InitMaterialList -> materialList_ = {})，原子替代帧: 17023
    17007,  # 过期材料全量 (InitExpiredMaterialList -> expiredMaterialList_ = {})
    13009,  # 刻印全量 (EquipInit -> 全量重排与刷新)，原子替代帧: 13019
    14001,  # 英雄初始数据
    14009,  # 英雄/碎片全量 (InitHero -> 清空重置全部英雄内存)，原子替代帧: 14007
    46001,  # 钥从全量 (InitServant -> 全量重建)，原子替代帧: 46011/46013
    50001,  # 刻印芯片全量
    23009,  # 玩家信息全量
}


# ---------------- 真实服务端网络吞吐计量器 (ServerTrafficTracker) ----------------


class ServerTrafficTracker:
    """服务端真实网络传输流量计量器（线程安全，支持 1Hz 瞬时吞吐率计算）。"""

    def __init__(self):
        self._lock = threading.Lock()
        self._total_bytes = 0
        self._last_ts = time.time()
        self._last_total = 0
        self._current_kbps = 0.0

    def record_bytes(self, n):
        """记录传输的字节数（收/发均计入吞吐）。"""
        if n and n > 0:
            with self._lock:
                self._total_bytes += int(n)

    def get_throughput_kbps(self):
        """计算并获取当前瞬时网络吞吐（KB/s）。若无通信则返回 0.0。"""
        with self._lock:
            now = time.time()
            dt = now - self._last_ts
            if dt >= 0.5:
                delta_bytes = self._total_bytes - self._last_total
                kbps = (delta_bytes / 1024.0) / dt
                self._current_kbps = round(max(0.0, kbps), 1)
                self._last_ts = now
                self._last_total = self._total_bytes
            return self._current_kbps


traffic_tracker = ServerTrafficTracker()


# ---------------- 在线游戏客户端 TCP 长连接管理 (Online Game Connections) ----------------

_online_conns_lock = threading.Lock()
_ai_sticker_delivery_lock = threading.Lock()
_online_game_conns = {}  # uid (int) -> set of conn

# A gateway socket only hands the client over to game TCP. Keep it until the
# matching game handshake succeeds, then close it so the native client can
# connect to another slot after logout. Key by a unique handoff token as well
# as peer/slot/UID; two saves may deliberately share the same legacy UID.
_gateway_handoffs_lock = threading.Lock()
_gateway_handoffs = {}


def _gateway_handoff_key(peer_ip, login_data):
    if not isinstance(login_data, dict):
        return None
    try:
        peer = ipaddress.ip_address(peer_ip)
        peer = str(getattr(peer, "ipv4_mapped", None) or peer)
        slot = int(login_data.get("server_id", 0))
        uid = int(login_data.get("user_id", 0))
        token = str(login_data.get("gstoken") or "")
        if slot > 0 and uid > 0 and token:
            return peer, slot, uid, token
    except (ValueError, TypeError):
        pass
    return None


def _forget_gateway_handoff(gateway_socket):
    with _gateway_handoffs_lock:
        for key in [
            k for k, value in _gateway_handoffs.items() if value is gateway_socket
        ]:
            _gateway_handoffs.pop(key)


def _register_gateway_handoff(gateway_socket, peer_ip, login_data):
    key = _gateway_handoff_key(peer_ip, login_data)
    if key is not None:
        with _gateway_handoffs_lock:
            for old_key in [
                k for k, value in _gateway_handoffs.items() if value is gateway_socket
            ]:
                _gateway_handoffs.pop(old_key)
            _gateway_handoffs[key] = gateway_socket


def _complete_gateway_handoff(peer_ip, login_data):
    key = _gateway_handoff_key(peer_ip, login_data)
    with _gateway_handoffs_lock:
        gateway_socket = _gateway_handoffs.pop(key, None)
    if gateway_socket is None:
        return False
    # Wake the gateway thread's recv; TCPServer owns final socket closure.
    with contextlib.suppress(OSError):
        gateway_socket.shutdown(socket.SHUT_RDWR)
    return True


def register_game_conn(conn, uid):
    """注册在线游戏 TCP 长连接（支持 uid 动态更新与多连接共存）。"""
    if conn is None or not uid:
        return
    with _online_conns_lock:
        uid_int = int(uid)
        s = _online_game_conns.setdefault(uid_int, set())
        s.add(conn)


def unregister_game_conn(conn, uid=None):
    """注销在线游戏 TCP 长连接。"""
    if conn is None:
        return
    with _online_conns_lock:
        if uid:
            uid_int = int(uid)
            s = _online_game_conns.get(uid_int)
            if s:
                s.discard(conn)
                if not s:
                    _online_game_conns.pop(uid_int, None)
        else:
            to_remove = []
            for u, s in _online_game_conns.items():
                s.discard(conn)
                if not s:
                    to_remove.append(u)
            for u in to_remove:
                _online_game_conns.pop(u, None)


def get_online_uids(save_path=None):
    """获取当前所有在线客户端 UID 列表。"""
    expected = os.path.normcase(os.path.realpath(save_path)) if save_path else None
    with _online_conns_lock:
        if expected is None:
            return list(_online_game_conns)
        return [
            uid
            for uid, conns in _online_game_conns.items()
            if any(
                (path := getattr(getattr(conn, "db", None), "path", None))
                and os.path.normcase(os.path.realpath(path)) == expected
                for conn in conns
            )
        ]


def run_while_save_offline(
    path, uid, action, *, busy_message="请先退出这个存档的游戏账号，再重置本期"
):
    """Keep game registration and a selected save's offline mutation mutually exclusive."""
    expected = os.path.normcase(os.path.realpath(path))
    with _online_conns_lock:
        for owner, connections in _online_game_conns.items():
            for connection in connections:
                mounted = getattr(getattr(connection, "db", None), "path", None)
                if (
                    mounted
                    and os.path.normcase(os.path.realpath(mounted)) == expected
                    or not mounted
                    and owner == uid
                ):
                    raise ValueError(busy_message)
        return action()


def active_version_for_save(path):
    if not path:
        return None
    expected = os.path.normcase(os.path.abspath(path))
    with _online_conns_lock:
        values = {
            getattr(conn, "resource_version", None)
            for group in _online_game_conns.values()
            for conn in group
            if getattr(getattr(conn, "db", None), "path", None)
            and os.path.normcase(os.path.abspath(conn.db.path)) == expected
            and getattr(conn, "resource_version", None)
        }
    return next(iter(values)) if len(values) == 1 else None


def _online_conns_for_save(uid, expected_db):
    with _online_conns_lock:
        return [
            c
            for c in _online_game_conns.get(int(uid), [])
            if getattr(c, "db", None) is expected_db
        ]


def _push_save_packets(uid, expected_db, build_packets, label):
    import server.resource_delivery.versions as versions

    pushed = 0
    for conn in _online_conns_for_save(uid, expected_db):
        try:
            with versions.connection_version(getattr(conn, "resource_version", None)):
                packets = build_packets()
            for cmd, payload in packets:
                if not payload:
                    raise ValueError(f"{label}刷新sc_{cmd}为空")
                conn.send_push(cmd, payload)
            pushed += 1
        except Exception as exc:
            if hasattr(conn, "log"):
                conn.log(f"[PUSH] {label}更新失败: {exc}", "WARN")
    return pushed


def push_paid_entitlements(uid, expected_db):
    """Push only into the selected save, even when another save shares its UID."""
    import server.engine.generator as generator

    uid_int = int(uid)

    def _build():
        packets = [
            (cmd, generator.gen_payload(cmd, uid=uid_int, db=expected_db))
            for cmd in (34031, 34023, 34101)
        ]
        packets.append(
            (
                17023,
                generator.gen_payload(
                    17023,
                    uid=uid_int,
                    db=expected_db,
                    touched_items={14},
                    strict=True,
                ),
            )
        )
        return packets

    pushed = _push_save_packets(uid_int, expected_db, _build, "权益")
    push_mail_notice(uid, expected_db=expected_db)
    return pushed


def push_recharge_status(uid, expected_db, cmds=(34007,)):
    """Push cumulative or first-recharge status frames into the selected save"""
    import server.engine.generator as generator

    uid_int = int(uid)
    return _push_save_packets(
        uid_int,
        expected_db,
        lambda: [
            (cmd, generator.gen_payload(cmd, uid=uid_int, db=expected_db))
            for cmd in cmds
        ],
        "累充状态",
    )


def push_mail_notice(uid, expected_db=None):
    """主动向指定 UID 的在线长连接下发 sc_30001（未读红点摘要通知帧）。
    返回成功下发通知的客户端连接数。
    """
    try:
        uid_int = int(uid)
    except (TypeError, ValueError):
        return 0

    with _online_conns_lock:
        conns = list(_online_game_conns.get(uid_int, []))
    if expected_db is not None:
        conns = [conn for conn in conns if getattr(conn, "db", None) is expected_db]
    if not conns:
        return 0

    conn0 = conns[0]
    db = getattr(conn0, "db", None)
    codec_encode = getattr(conn0, "codec_encode", None)
    if not db or not codec_encode:
        try:
            from server.storage.account_db import get_db

            db = db or get_db()
        except Exception:
            pass

    if not db or not codec_encode:
        return 0

    try:
        from server.domains.mail.service import MailService

        summary = MailService.get_instance(db).get_login_summary(uid_int)
        payload = codec_encode("sc_30001", summary)
        if not payload:
            return 0
    except Exception as _e:
        if hasattr(conn0, "log"):
            conn0.log(f"[PUSH] 构建 sc_30001 异常: {_e}", "WARN")
        return 0

    pushed_count = 0
    for c in conns:
        try:
            if hasattr(c, "send_push"):
                c.send_push(30001, payload)
                pushed_count += 1
        except Exception as _pe:
            if hasattr(c, "log"):
                c.log(f"[PUSH] push_mail_notice 异常: {_pe}", "WARN")

    return pushed_count


def push_ai_proactive_message(uid, char_id, message_id, message, expected_db):
    """Push a persisted greeting only to initialized connections of its owning save."""
    with _online_conns_lock:
        conns = [
            conn
            for conn in _online_game_conns.get(int(uid), ())
            if getattr(conn, "db", None) is expected_db
            and getattr(conn, "login_ready", False)
        ]
    character = expected_db.get_ai_character(char_id)
    if not character:
        return False
    delivered = False
    for conn in conns:
        try:
            payload = conn.codec_encode(
                "sc_19039",
                {
                    "friend_msg_list": [
                        {
                            "chat_base_info": {
                                "id": int(char_id),
                                "user_profile_base": {
                                    "nick": str(character["char_name"]),
                                    "icon": int(character.get("avatar_icon") or 1084),
                                    "icon_frame": int(
                                        character.get("icon_frame") or 2001
                                    ),
                                },
                                "type": 1,
                                "content": message["content"],
                                "timestamp": int(message["timestamp"]),
                                "msg_id": int(message_id),
                                "ip_location": str(
                                    character.get("ip_location") or "未知"
                                ),
                                "jump_link": "",
                            },
                            "receive_uid": int(uid),
                        }
                    ]
                },
            )
            if payload and conn.send_push(19039, payload) is True:
                delivered = True
        except Exception:
            _logger_log("[AIHello] 私聊推送失败，保留原消息等待重登补送", "WARN")
    return delivered


def push_pending_ai_stickers(uid, expected_db):
    """Deliver persisted Web stickers to ready game connections on the same save"""
    uid = int(uid)
    with _ai_sticker_delivery_lock:
        with _online_conns_lock:
            conns = [
                conn
                for conn in _online_game_conns.get(uid, ())
                if getattr(conn, "db", None) is expected_db
                and getattr(conn, "login_ready", False)
            ]
        if not conns:
            return
        try:
            users = expected_db.query(
                "SELECT nick,portrait,icon_frame FROM users WHERE uid=?", (uid,)
            )
            if not users:
                return
            user = users[0]
            pending = expected_db.query(
                "SELECT m.item_id, f.msg_id, f.peer_uid, f.content, f.timestamp "
                "FROM ops_common m JOIN friend_chat f ON f.uid=m.uid "
                "AND f.msg_id=json_extract(m.value_json,'$.msg_id') "
                "WHERE m.uid=? AND m.kind='ai_chat_sticker' AND f.sender_uid=? "
                "AND json_extract(m.value_json,'$.pending')=1 ORDER BY f.msg_id",
                (uid, uid),
            )
            for row in pending:
                message = {
                    "chat_base_info": {
                        "id": uid,
                        "user_profile_base": {
                            "nick": user["nick"] or f"管理员{uid}",
                            "icon": int(user["portrait"] or 1084),
                            "icon_frame": int(user["icon_frame"] or 2001),
                        },
                        "type": 2,
                        "content": row["content"],
                        "timestamp": row["timestamp"],
                        "msg_id": row["msg_id"],
                        "ip_location": "同服",
                        "jump_link": "",
                    },
                    "receive_uid": row["peer_uid"],
                }
                delivered = False
                for conn in conns:
                    try:
                        payload = conn.codec_encode(
                            "sc_19039", {"friend_msg_list": [message]}
                        )
                        if payload and conn.send_push(19039, payload) is True:
                            delivered = True
                    except Exception:
                        _logger_log("[AIChat] 原生表情推送失败，等待重新投递", "WARN")
                if delivered:
                    expected_db.execute(
                        "UPDATE ops_common SET value_json=json_set(value_json,'$.pending',0) "
                        "WHERE uid=? AND kind='ai_chat_sticker' AND item_id=?",
                        (uid, row["item_id"]),
                    )
        except Exception:
            _logger_log("[AIChat] 读取或更新待投递表情失败", "WARN")


class GameHandler(socketserver.StreamRequestHandler):
    """game TCP 连接处理：收帧 → CORE 分发 → 组帧回发。
    server 属性由 ThreadedServer 装配注入（core/db/generator/codec/replay/material/frame_delay）。"""

    server: Any

    def handle(self):
        peer = f"{self.client_address[0]}:{self.client_address[1]}"
        self.server.core.log(f"[TCP:{self.server.game_port}] [{peer}] 连接建立", "INFO")
        uid = _gen.DEFAULT_UID  # 雏形：登录后 uid 绑定（后续接登录链）
        conn = core_mod.Connection(
            uid=uid,
            db=self.server.db,
            generator=self.server.generator,
            codec_encode=self.server.codec_encode,
            codec_decode=self.server.codec_decode,
            log=self.server.core.log,
            peer_ip=self.client_address[0],
        )

        sent_sc_counts = collections.defaultdict(int)
        self.sent_sc_counts = sent_sc_counts

        def _check_secondary_full_frame(sc_cmd, trigger_source):
            sent_sc_counts[sc_cmd] += 1
            if sc_cmd in FULL_SYNC_FRAMES and sent_sc_counts[sc_cmd] > 1:
                self.server.core.log(
                    f"[server_net][WARN] SC_{sc_cmd} 检测到二次推送，出现问题时需要缉查是否要替换为原子帧 ({trigger_source})",
                    "WARN",
                )

        _send_lock = threading.Lock()

        def _send_push(sc_cmd, payload, flag=0):
            try:
                _check_secondary_full_frame(sc_cmd, "push")
                with _send_lock:
                    srv = (conn.seq[0] if hasattr(conn, "seq") and conn.seq else 0) + 1
                    if hasattr(conn, "seq") and conn.seq:
                        conn.seq[0] = srv
                    raw = pack_down(sc_cmd, payload, 0, srv, flag=flag, compress=None)
                    traffic_tracker.record_bytes(len(raw))
                    self.request.sendall(raw)
                self.server.core.log(
                    f"[PUSH #{srv}] -> SC_{sc_cmd} | Size: {len(payload)}B | flag={flag}",
                    "INFO",
                )
                return True
            except Exception as _e:
                self.server.core.log(f"[PUSH] SC_{sc_cmd} 推送异常: {_e}", "WARN")
                return False

        conn.send_push = _send_push
        register_game_conn(conn, conn.uid)
        fp = FrameParser("up")
        self.request.settimeout(1.0)
        import server.resource_delivery.versions as _versions

        version_scope = _versions.enter_connection_version()
        try:
            while True:
                try:
                    data = self.request.recv(65536)
                    received_ns = time.perf_counter_ns()
                    if data:
                        traffic_tracker.record_bytes(len(data))
                except TimeoutError:
                    # 挂机/空闲滴答：检查在线体力是否未满且到达 360 秒，若满足主动推送 sc_15009
                    if conn.uid:
                        try:
                            import server.domains.fatigue.service as _fs

                            _fs.check_and_push_fatigue(
                                conn, conn.uid, self.server.db, self.server.codec_encode
                            )
                        except Exception:
                            pass
                    continue
                if not data:
                    break
                # 调试期诊断：每次 recv 的原始数据（前 60B hex）+ 切帧结果
                self.server.core.log(
                    f"[TCP:{self.server.game_port}] recv {len(data)}B buf前={len(fp.buf)}B "
                    f"hex={data[:60].hex(' ')}",
                    "DEBUG",
                )
                frames_in = []
                for frame in fp.feed(data):
                    try:
                        up = unpack_up(frame)
                    except Exception as e:
                        # 调试期记录吞帧（防静默丢请求导致客户端卡）
                        self.server.core.log(
                            f"[TCP:{self.server.game_port}] 吞帧 {len(frame)}B 异常: {e} "
                            f"hex={frame[:10].hex(' ') if len(frame) > 4 else frame.hex(' ')}",
                            "WARN",
                        )
                        continue
                    frames_in.append(up)
                heartbeat_ns = None
                if frames_in:
                    commands = [up["cmd"] for up in frames_in]
                    self.server.core.log(
                        f"[TCP:{self.server.game_port}] 本次切帧 {len(frames_in)} 个 buf剩={len(fp.buf)}B "
                        f"cmds={commands}",
                        "DEBUG",
                    )
                    # 注入客户端活跃心跳脉冲（滑动时间窗口记录在线时长）
                    if conn.uid and conn.resource_version:
                        heartbeat_started_ns = (
                            time.perf_counter_ns() if 10200 in commands else None
                        )
                        try:
                            from server.engine.lazy_timer import lazy_timer

                            lazy_timer.pulse_heartbeat(conn.to_handler_ctx(), conn.uid)
                        except Exception:
                            pass
                        finally:
                            if heartbeat_started_ns is not None:
                                heartbeat_ns = (
                                    time.perf_counter_ns() - heartbeat_started_ns
                                )
                for up in frames_in:
                    cmd = up["cmd"]
                    # 登录洪流（10200 触发）——DB 驱动（login_push 表 + generator 动态帧）
                    # 2026-08-16 阶段2：重放系统从功能链路退役，洪流不再读素材文件
                    if cmd == 10200:
                        conn.login_ready = False
                        import server.network.login as _login

                        sent, _ = _login.send_login_flood(
                            self.request,
                            self.server.db,
                            conn.uid,
                            self.server.generator,
                            frame_delay=self.server.frame_delay,
                            log=self.server.core.log,
                            prewarm=self.server.login_prewarm,
                            handler_ctx=conn.to_handler_ctx(),
                            shuffle_frames=self.server.shuffle_login_frames,
                            received_ns=received_ns,
                            heartbeat_ns=heartbeat_ns,
                        )
                        if not sent:
                            return
                        # 登录洪流完成：标记全量初始化帧已下发首次初态基准
                        for _init_sc in FULL_SYNC_FRAMES:
                            sent_sc_counts[_init_sc] = max(1, sent_sc_counts[_init_sc])
                        # [Boss Directive] 登录洪流下发完毕，广播/注册激活在线体力主动定时器与长连接连接池
                        register_game_conn(conn, conn.uid)
                        conn.login_ready = True
                        push_pending_ai_stickers(conn.uid, conn.db)
                        try:
                            from server.engine.event_bus import Events, bus

                            bus.emit(Events.GAME_LOGIN_READY, conn, conn.uid)
                        except Exception as _aie:
                            self.server.core.log(
                                f"[AIHello] 登录主动问候入口异常: {_aie}", "WARN"
                            )
                        try:
                            import server.domains.fatigue.service as _fs

                            _fs.register_active_conn(conn)
                        except Exception as _fse:
                            self.server.core.log(
                                f"[Fatigue] 注册主动定时器异常: {_fse}", "WARN"
                            )
                        continue
                    # 登录验证帧（10042→10043）——原生动态生成
                    if cmd == 10042:
                        dec_up = None
                        try:
                            dec_up = self.server.codec_decode(up["payload"], "cs_10042")
                            if isinstance(dec_up, dict) and dec_up.get("user_id"):
                                old_uid = conn.uid
                                new_uid = int(dec_up["user_id"])
                                if new_uid != old_uid:
                                    unregister_game_conn(conn, old_uid)
                                    conn.uid = new_uid
                                    register_game_conn(conn, conn.uid)
                        except Exception:
                            pass
                        try:
                            from server.network.client_version import resolve

                            binding = resolve(
                                dec_up,
                                local_pc=gen_cert.is_loopback_ip(
                                    self.client_address[0]
                                ),
                            )
                            conn.client_platform = binding["platform"]
                            conn.resource_version = binding["version"]
                            _versions.enter_connection_version(conn.resource_version)
                            self.server.core.log(
                                f"[CLIENT-VERSION] uid={conn.uid} platform={conn.client_platform or 'legacy'} "
                                f"reported={binding['reported'] or '-'} advertised={binding['advertised'] or '-'} "
                                f"native={conn.resource_version} reason={binding['reason']}",
                                "INFO",
                            )
                        except (ValueError, OSError) as error:
                            self.server.core.log(
                                f"[CLIENT-VERSION] 无法绑定登录资源版本: {error}",
                                "ERROR",
                            )
                            failure = pack_down(
                                10043,
                                self.server.codec_encode("sc_10043", {"result": 2}),
                                up["index"],
                                up["server_idx"] + 1,
                            )
                            self.request.sendall(failure)
                            return
                        d_10043 = {
                            "result": 0,
                            "register_timestamp": 1690000000,
                            "timestamp": int(time.time()),
                            "verify_timestamp": 316800,
                            "uid_sign": "mock_uid_sign",
                        }
                        payload = (
                            self.server.codec_encode("sc_10043", d_10043)
                            or b"\x08\x00\x10\x80\xb5\xed\xa5\x06\x18\x96\x96\xc5\xd4\x06\x20\x80\xab\x13\x2a\x09\x6d\x6f\x63\x6b\x5f\x73\x69\x67\x6e"
                        )
                        out = pack_down(
                            10043, payload, up["index"], up["server_idx"] + 1
                        )
                        traffic_tracker.record_bytes(len(out))
                        self.request.sendall(out)
                        if _complete_gateway_handoff(self.client_address[0], dec_up):
                            self.server.core.log(
                                "[GAME] 登录交接完成，回收对应网关连接", "INFO"
                            )
                        self.server.core.log(
                            f"[GAME] cs_10042 → sc_10043（原生动态生成，uid={conn.uid}）",
                            "INFO",
                        )
                        continue
                    # CORE 分发
                    req = core_mod.CoreRequest(
                        cmd,
                        up["payload"],
                        uid=conn.uid,
                        index=up["index"],
                        server_idx=up["server_idx"],
                    )
                    try:
                        resp = self.server.core.dispatch(req, conn)
                    except Exception as _de:
                        self.server.core.log(
                            f"[GAME] 处理 CS_{cmd} 内部异常已隔离: {_de}", "ERROR"
                        )
                        if cmd != 54032:
                            continue
                        import server.engine.middleware as _middleware

                        error_resp = _middleware._error_response(
                            req, conn.to_handler_ctx()
                        )
                        resp = core_mod.CoreResponse.from_cs_response(error_resp)
                    src_tag = str(getattr(resp, "src", "dynamic") or "dynamic").upper()
                    if not resp.reply:
                        self.server.core.log(
                            f"CS_{cmd} -> (No Reply) | Source: [{src_tag}]",
                            "DEBUG",
                            module="NET",
                            to_console=False,
                        )
                        continue
                    # 组帧回发（idx 回显请求，srv 递增；91xxx 用连接级）
                    out = b""
                    next_srv = up["server_idx"] + 1
                    for f in resp.frames:
                        srv = f["srv"] if f["srv"] is not None else next_srv
                        _check_secondary_full_frame(f["sc"], f"cmd=CS_{cmd}")
                        # compress=None = 自动：payload>10KB 就 deflate（与真实服务器一致）。
                        try:
                            out += pack_down(
                                f["sc"],
                                f["payload"],
                                up["index"],
                                srv,
                                flag=f["flag"],
                                compress=None,
                            )
                        except Exception as _pe:
                            # 单帧组装失败只丢这一帧并留日志，不连坐整条连接
                            self.server.core.log(
                                f"CS_{cmd} -> SC_{f['sc']} 组帧失败已丢弃: {_pe}",
                                "ERROR",
                                module="NET",
                            )
                            continue
                        # 底层逐帧写入底账文件，控制台由 LOGISTICS 物流日志高亮呈现
                        self.server.core.log(
                            f"[FRAME #{srv}] CS_{cmd} -> SC_{f['sc']} | Source: [{src_tag}] | Size: {len(f['payload'])}B | flag={f.get('flag', 0)}",
                            "DEBUG",
                            module="NET",
                            to_console=False,
                        )
                        next_srv = srv + 1
                    if out:
                        traffic_tracker.record_bytes(len(out))
                        with _send_lock:
                            self.request.sendall(out)
        except (ConnectionResetError, BrokenPipeError, OSError):
            pass
        finally:
            conn.login_ready = False
            with contextlib.suppress(Exception):
                unregister_game_conn(conn, conn.uid)
            try:
                import server.domains.fatigue.service as _fs

                _fs.unregister_active_conn(conn)
            except Exception:
                pass
            if conn.uid:
                try:
                    from server.engine.lazy_timer import lazy_timer

                    lazy_timer.on_disconnect(conn.to_handler_ctx(), conn.uid)
                except Exception:
                    pass
            try:
                self.server.core.log(
                    f"[TCP:{self.server.game_port}] [{peer}] 连接关闭", "INFO"
                )
            finally:
                _versions.leave_connection_version(version_scope)


class ThreadedServer(socketserver.ThreadingTCPServer):
    """每连接一线程 TCP 服务器。main 装配后注入依赖。"""

    core: Any
    db: Any
    generator: Any
    codec_encode: Any
    codec_decode: Any
    material: Any
    gw_port: Any
    base_gw_port: Any
    host_ip: Any
    game_port: Any
    game_server: Any
    pool: Any
    replay: Any
    frame_delay: Any
    login_prewarm: Any
    shuffle_login_frames: bool

    allow_reuse_address = True
    daemon_threads = True


class GatewayHandler(socketserver.StreamRequestHandler):
    """gateway TCP 连接（8102）：登录握手 + 心跳。

    10038 → 原生 SC_10039（下发目标 game TCP 端口 + 动态时间戳）
    10042 → 原生 SC_10043（登录验证）
    10050 → 原生 SC_10051（心跳）
    """

    server: Any

    def handle(self):
        peer = f"{self.client_address[0]}:{self.client_address[1]}"
        self.server.core.log(f"[GW:{self.server.gw_port}] [{peer}] 连接建立", "INFO")
        gw_resp_map = (
            self.server.material.get("gw_resp_map") or {}
            if self.server.material
            else {}
        )
        fp = FrameParser("up")
        gateway_login_ok = False
        try:
            while True:
                data = self.request.recv(65536)
                if not data:
                    break
                traffic_tracker.record_bytes(len(data))
                for frame in fp.feed(data):
                    try:
                        up = unpack_up(frame)
                    except Exception as e:
                        # 调试期记录吞帧
                        self.server.core.log(
                            f"[GW:{self.server.gw_port}] 吞帧 {len(frame)}B 异常: {e} "
                            f"hex={frame[:10].hex(' ') if len(frame) > 4 else frame.hex(' ')}",
                            "WARN",
                        )
                        continue
                    cmd = up["cmd"]
                    out = b""
                    close_after_reply = False
                    if cmd == 10038:
                        # Control slots and delete-mode selections only use
                        # the gateway. They must never continue to game login.
                        gateway_login_ok = False
                        close_after_reply = True
                        # 动态判断客户端来源（本机 127.0.0.1 或 局域网 IP）
                        sock_ip = (
                            self.request.getsockname()[0]
                            if hasattr(self.request, "getsockname")
                            else "127.0.0.1"
                        )
                        peer_ip = (
                            self.client_address[0]
                            if hasattr(self, "client_address")
                            else "127.0.0.1"
                        )
                        lan_ip = (
                            getattr(self.server, "host_ip", None)
                            or _HOST_IP[0]
                            or get_host_ip()
                        )
                        game_ip = gen_cert.resolve_client_target_ip(peer_ip, lan_ip)

                        from server.storage.save_slot_manager import (
                            SLOT_INDEX_DELETE_TOGGLE,
                            SLOT_INDEX_NEW,
                            STATE_CREATE_MODE,
                            STATE_DELETE_MODE,
                            STATE_TIMEOUT_SECONDS,
                            get_slot_manager,
                            port_to_slot_id,
                            switch_active_database,
                        )

                        base_gw = getattr(self.server, "base_gw_port", 8102)
                        game_p = self.server.game_port or 8105
                        slot_id = port_to_slot_id(
                            self.server.gw_port, base_port=base_gw, game_port=game_p
                        )
                        slot_mgr = get_slot_manager()
                        slot_mgr.configure_host(lan_ip)
                        with slot_mgr.gateway_action(peer_ip):
                            sess_state = slot_mgr.get_session_state(peer_ip)

                            if sess_state == STATE_CREATE_MODE:
                                if slot_id == SLOT_INDEX_NEW:
                                    _, msg = slot_mgr.toggle_create_mode(peer_ip)
                                else:
                                    _, msg = slot_mgr.create_preset_save(
                                        slot_id, peer_ip
                                    )
                                payload = self.server.codec_encode(
                                    "sc_10039",
                                    {
                                        "result": 1005,
                                        "ban_reason": msg,
                                        "unblocking_time": int(time.time())
                                        + int(STATE_TIMEOUT_SECONDS),
                                        "user_id": _gen.DEFAULT_UID,
                                        "timestamp": int(time.time()),
                                    },
                                )
                                out = pack_down(
                                    10039, payload, up["index"], up["server_idx"] + 1
                                )
                                self.server.core.log(
                                    f"[GW] 新建菜单 slot={slot_id}: {msg}", "INFO"
                                )

                            elif slot_id == SLOT_INDEX_NEW:
                                _, msg = slot_mgr.toggle_create_mode(peer_ip)
                                d = {
                                    "result": 1005,  # ACCOUNT_BAN 原生弹窗
                                    "ban_reason": msg,
                                    "unblocking_time": int(time.time())
                                    + int(STATE_TIMEOUT_SECONDS),
                                    "user_id": _gen.DEFAULT_UID,
                                    "timestamp": int(time.time()),
                                }
                                payload = self.server.codec_encode("sc_10039", d)
                                out = pack_down(
                                    10039, payload, up["index"], up["server_idx"] + 1
                                )
                                self.server.core.log(
                                    f"[GW] Slot {slot_id} [新建存档菜单] -> 客户端 {peer_ip}",
                                    "INFO",
                                )

                            elif slot_id == SLOT_INDEX_DELETE_TOGGLE:
                                # Slot 2: 删除模式切换跳板
                                new_state, msg = slot_mgr.toggle_delete_mode(peer_ip)
                                d = {
                                    "result": 1005,  # ACCOUNT_BAN 原生弹窗提示
                                    "ban_reason": msg,
                                    "unblocking_time": int(time.time())
                                    + int(STATE_TIMEOUT_SECONDS),
                                    "user_id": _gen.DEFAULT_UID,
                                    "timestamp": int(time.time()),
                                }
                                payload = self.server.codec_encode("sc_10039", d)
                                out = pack_down(
                                    10039, payload, up["index"], up["server_idx"] + 1
                                )
                                self.server.core.log(
                                    f"[GW] Slot {slot_id} [状态机切换 -> {new_state}] -> 客户端 {peer_ip}",
                                    "INFO",
                                )

                            else:
                                # Slot 3..32: 真实存档业务槽
                                if sess_state == STATE_DELETE_MODE:
                                    # 删除模式下点击存档：执行安全软删除
                                    success, msg = slot_mgr.delete_slot_save(
                                        slot_id, peer_ip
                                    )
                                    d = {
                                        "result": 1005,
                                        "ban_reason": msg,
                                        "unblocking_time": int(time.time())
                                        + int(STATE_TIMEOUT_SECONDS),
                                        "user_id": _gen.DEFAULT_UID,
                                        "timestamp": int(time.time()),
                                    }
                                    payload = self.server.codec_encode("sc_10039", d)
                                    out = pack_down(
                                        10039,
                                        payload,
                                        up["index"],
                                        up["server_idx"] + 1,
                                    )
                                    self.server.core.log(
                                        f"[GW] Slot {slot_id} [执行删除] -> {msg} 客户端 {peer_ip}",
                                        "INFO",
                                    )
                                else:
                                    # 正常游玩模式：检查并挂载存档进服
                                    mapping = slot_mgr.get_slot_mapping()
                                    slot_info = mapping.get(slot_id)
                                    if (
                                        not slot_info
                                        or not slot_info.db_path
                                        or not os.path.isfile(slot_info.db_path)
                                    ):
                                        d = {
                                            "result": 1005,
                                            "ban_reason": "❌ 所选存档不存在或已被移除！请重新打开列表。",
                                            "unblocking_time": int(time.time())
                                            + int(STATE_TIMEOUT_SECONDS),
                                            "user_id": _gen.DEFAULT_UID,
                                            "timestamp": int(time.time()),
                                        }
                                        payload = self.server.codec_encode(
                                            "sc_10039", d
                                        )
                                        out = pack_down(
                                            10039,
                                            payload,
                                            up["index"],
                                            up["server_idx"] + 1,
                                        )
                                        self.server.core.log(
                                            f"[GW] Slot {slot_id} [存档不存在] 客户端 {peer_ip}",
                                            "WARN",
                                        )
                                    else:
                                        # 动态热切换数据库
                                        active_db = slot_mgr.get_active_db()
                                        if not (
                                            active_db
                                            and os.path.exists(active_db)
                                            and os.path.samefile(
                                                slot_info.db_path, active_db
                                            )
                                        ):
                                            game_srv = getattr(
                                                self.server, "game_server", None
                                            )
                                            ok, switch_msg = switch_active_database(
                                                slot_info.db_path,
                                                core=self.server.core,
                                                game_server=game_srv,
                                            )
                                            if ok:
                                                # 同步更新 gateway pool 各实例的 db 属性
                                                pool = getattr(
                                                    self.server, "pool", None
                                                )
                                                if pool:
                                                    pool.db = self.server.core.db
                                                self.server.db = self.server.core.db
                                                self.server.core.log(
                                                    f"[GW] 热切换数据库成功: {slot_info.save_name} ({slot_info.db_path})",
                                                    "INFO",
                                                )
                                            else:
                                                self.server.core.log(
                                                    f"[GW] 热切换数据库失败: {switch_msg}",
                                                    "ERROR",
                                                )
                                                notice = self.server.codec_encode(
                                                    "sc_10039",
                                                    {
                                                        "result": 1005,
                                                        "ban_reason": "存档加载失败，请重新选择。\n"
                                                        + switch_msg,
                                                        "unblocking_time": int(
                                                            time.time()
                                                        )
                                                        + int(STATE_TIMEOUT_SECONDS),
                                                        "timestamp": int(time.time()),
                                                    },
                                                )
                                                failure = pack_down(
                                                    10039,
                                                    notice,
                                                    up["index"],
                                                    up["server_idx"] + 1,
                                                )
                                                traffic_tracker.record_bytes(
                                                    len(failure)
                                                )
                                                self.request.sendall(failure)
                                                return

                                        target_uid = slot_info.uid or _gen.DEFAULT_UID
                                        d = {
                                            "result": 0,
                                            "server_id": slot_id,
                                            "ip": game_ip,
                                            "port": self.server.game_port or 8105,
                                            "user_id": target_uid,
                                            "gstoken": uuid.uuid4().hex,
                                            "timestamp": int(time.time()),
                                        }
                                        from server.domains.new_player.service import (
                                            gateway_new_player,
                                        )

                                        d["is_new_player"] = (
                                            1
                                            if gateway_new_player(
                                                self.server.db, target_uid
                                            )
                                            else 0
                                        )
                                        payload = self.server.codec_encode(
                                            "sc_10039", d
                                        )
                                        out = pack_down(
                                            10039,
                                            payload,
                                            up["index"],
                                            up["server_idx"] + 1,
                                        )
                                        _register_gateway_handoff(
                                            self.request, peer_ip, d
                                        )
                                        gateway_login_ok = True
                                        close_after_reply = False
                                        self.server.core.log(
                                            f"[GW] 选服登录: Slot {slot_id} ({slot_info.save_name}) -> 下发 {game_ip}:{self.server.game_port or 8105}，UID: {target_uid}",
                                            "INFO",
                                        )
                    elif cmd == 10042:
                        if not gateway_login_ok:
                            out = pack_down(
                                10043,
                                self.server.codec_encode("sc_10043", {"result": 2}),
                                up["index"],
                                up["server_idx"] + 1,
                            )
                            traffic_tracker.record_bytes(len(out))
                            self.request.sendall(out)
                            return
                        # 原生下发 SC_10043（登录验证）
                        d = {
                            "result": 0,
                            "register_timestamp": 1690000000,
                            "timestamp": int(time.time()),
                            "verify_timestamp": 316800,
                            "uid_sign": "mock_uid_sign",
                        }
                        payload = self.server.codec_encode("sc_10043", d)
                        out = pack_down(
                            10043, payload, up["index"], up["server_idx"] + 1
                        )
                        self.server.core.log(
                            "[GW] cs_10042 → sc_10043（原生登录验证）", "INFO"
                        )
                    elif cmd == 10050:
                        # 心跳动态生成（verify_timestamp=316800 常量）
                        p = (
                            self.server.codec_encode(
                                "sc_10051",
                                {
                                    "state": 0,
                                    "timestamp": int(time.time()),
                                    "verify_timestamp": 316800,
                                },
                            )
                            or b"\x08\x00"
                        )
                        out = pack_down(10051, p, up["index"], up["server_idx"] + 1)
                    elif gw_resp_map and cmd in gw_resp_map:
                        # 其余心跳查表回放
                        raw = bytes.fromhex(gw_resp_map[cmd])
                        out = pack_down(
                            cmd + 1, raw[11:], up["index"], up["server_idx"] + 1
                        )
                    else:
                        self.server.core.log(f"[GW] 未知 cmd={cmd} 不回包", "WARN")
                    if out:
                        traffic_tracker.record_bytes(len(out))
                        self.request.sendall(out)
                        if close_after_reply:
                            # Returning hands the socket back to TCPServer,
                            # which finishes this request and closes it.
                            return
        except (ConnectionResetError, BrokenPipeError):
            pass
        except Exception:
            import traceback

            self.server.core.log(
                f"[GW:{self.server.gw_port}] [{peer}] 处理失败:\n{traceback.format_exc()}",
                "ERROR",
            )
            # 编码资源损坏时仍给出可识别的非零 result，不再次调用故障编码器。
            if locals().get("cmd") in (10038, 10042):
                with contextlib.suppress(OSError):
                    self.request.sendall(
                        pack_down(
                            cmd + 1, b"\x08\x01", up["index"], up["server_idx"] + 1
                        )
                    )
        finally:
            _forget_gateway_handoff(self.request)
            self.server.core.log(
                f"[GW:{self.server.gw_port}] [{peer}] 连接关闭", "INFO"
            )


class GatewayPool:
    """Gateway 端口池：监听 8102..8134 (跳过 8105)，映射 32 个区服槽位"""

    def __init__(self, servers, core=None, game_port=8105, game_server=None):
        self.servers = servers
        self.core = core
        self._game_port = game_port
        self.game_server = game_server
        self._threads = []

    @property
    def game_port(self):
        return self._game_port

    @game_port.setter
    def game_port(self, val):
        self._game_port = val
        for s in self.servers:
            s.game_port = val

    @property
    def db(self):
        return self.servers[0].db if self.servers else None

    @db.setter
    def db(self, val):
        for s in self.servers:
            s.db = val

    @property
    def gw_port(self):
        return self.servers[0].gw_port if self.servers else 8102

    def serve_forever(self):
        for s in self.servers[1:]:
            t = threading.Thread(target=s.serve_forever, daemon=True)
            t.start()
            self._threads.append(t)
        if self.servers:
            self.servers[0].serve_forever()

    def shutdown(self):
        # 并发向全部 32 个槽位发送停止请求，打破逐个串行等待轮询超时的卡顿
        for s in self.servers:
            with contextlib.suppress(Exception):
                s._BaseServer__shutdown_request = True
        for s in self.servers:
            with contextlib.suppress(Exception):
                s.server_close()

    def server_close(self):
        for s in self.servers:
            with contextlib.suppress(Exception):
                s.server_close()


def start_gateway_server(
    port,
    core,
    db,
    generator,
    codec_encode,
    codec_decode,
    material=None,
    host_ip=None,
    game_port=8105,
    game_server=None,
):
    """启动 gateway TCP 服务器池（支持 32 个区服槽位对应端口）。"""
    from server.storage.save_slot_manager import TOTAL_SLOTS, slot_id_to_port

    servers = []
    for slot_id in range(1, TOTAL_SLOTS + 1):
        p = slot_id_to_port(slot_id, base_port=port, game_port=game_port)
        try:
            srv = ThreadedServer(("0.0.0.0", p), GatewayHandler)
            srv.core = core
            srv.db = db
            srv.generator = generator
            srv.codec_encode = codec_encode
            srv.codec_decode = codec_decode
            srv.material = material
            srv.gw_port = p
            srv.base_gw_port = port
            srv.host_ip = host_ip or _HOST_IP[0]
            srv.game_port = game_port
            srv.game_server = game_server
            servers.append(srv)
        except Exception as e:
            if core:
                core.log(f"[GW_POOL] 槽位 {slot_id} 绑定端口 {p} 异常: {e}", "WARN")

    pool = GatewayPool(servers, core=core, game_port=game_port, game_server=game_server)
    for s in servers:
        s.pool = pool
    return pool


# ---------------- HTTPS 层（Flask：原生 SDK 服务 + 直通登录 + 区服列表） ----------------


def build_https_app(
    core,
    material=None,
    game_port=8105,
    gw_port=8102,
    host_ip=None,
    *,
    https_port=None,
    battle_port=None,
    start_time=None,
):
    """构建 Flask HTTPS 应用（原生 SDK 服务 + 直通鉴权 + 区服列表 + 官方 CDN 动态抓包代理）。

    1. 支持 Token 快速登录（秒进游戏，杜绝超时与降级验证码）
    2. 支持任意账密免验直通登录（留空方法口子，随时可做入库或校验扩展）
    3. 支持原生 SDK 配置、版本检查、公告、防沉迷与 OSS 直传
    4. 支持 cdn_proxy 官方 CDN 穿透抓包与自动持久化落盘
    5. 完全脱离外部素材依赖，零参数一键启动
    """
    from flask import Flask, request

    app = Flask("v5_https")
    from server.admin.access import install_admin_guard

    install_admin_guard(app)
    lan_ip = host_ip or _HOST_IP[0] or get_host_ip()
    # 注册 GM 控制台统一 API 蓝图
    try:
        from server.admin.api import gm_bp, init_gm_api

        init_gm_api(
            core=core,
            game_port=game_port,
            gw_port=gw_port,
            host_ip=lan_ip,
            https_port=https_port,
            battle_port=battle_port,
            start_time=start_time,
        )
        app.register_blueprint(gm_bp, url_prefix="/api/gm")
        # Existing launcher versions poll this legacy URL every 1.5 seconds.
        # Reuse the read-only GM endpoint instead of the noisy SDK catch-all.
        app.add_url_rule(
            "/api/system/res_version",
            endpoint="shell_res_version",
            view_func=app.view_functions["gm_api.get_res_version"],
            methods=["GET"],
        )
        print("[V5] GM API 统一蓝图已成功挂载到 /api/gm", flush=True)
    except Exception as _e:
        print(f"[V5] 挂载 GM API 蓝图异常: {_e}", flush=True)

    # 注册真实 HTTP 流量统计中间件（智能排除面板高频只读监控轮询 /api/gm/overview/*）
    @app.before_request
    def _track_request_traffic():
        if not request.path.startswith("/api/gm/overview/"):
            try:
                cl = request.content_length
                if cl and cl > 0:
                    traffic_tracker.record_bytes(cl)
                elif request.data:
                    traffic_tracker.record_bytes(len(request.data))
            except Exception:
                pass

    @app.after_request
    def _track_response_traffic(response):
        if not request.path.startswith("/api/gm/overview/"):
            try:
                cl = response.content_length
                if cl and cl > 0:
                    traffic_tracker.record_bytes(cl)
                elif hasattr(response, "data") and response.data:
                    traffic_tracker.record_bytes(len(response.data))
            except Exception:
                pass
        return response

    from server.network.http.routes import register_http_routes

    register_http_routes(
        app,
        core=core,
        material=material,
        game_port=game_port,
        gw_port=gw_port,
        host_ip=lan_ip,
    )
    return app


HTTPS_STATE_KEY = "https_listener_state"


def start_https(
    app, port, cert_file=None, key_file=None, *, http_port=80, bind_ip="0.0.0.0"
):
    """启动 Flask HTTPS（SDK 层）。端口 443 需管理员。
    证书：默认用 v5 目录的 sdk_cert.pem/sdk_key.pem（客户端需信任该证书）。"""
    status = app.config
    status[HTTPS_STATE_KEY] = "unknown"
    cert_file = cert_file or os.path.join(gen_cert.DATA_DIR, "sdk_cert.pem")
    key_file = key_file or os.path.join(gen_cert.DATA_DIR, "sdk_key.pem")
    if not (os.path.exists(cert_file) and os.path.exists(key_file)):
        status[HTTPS_STATE_KEY] = "error"
        raise FileNotFoundError(f"证书缺失: {cert_file} / {key_file}")
    ssl_ctx = (cert_file, key_file)

    import threading

    from werkzeug.serving import WSGIRequestHandler, make_server

    from server.network.http.streaming import (
        DisconnectAwareHandlerMixin,
        ensure_response_closed,
    )

    app = ensure_response_closed(app)

    class _FilteredWSGIRequestHandler(DisconnectAwareHandlerMixin, WSGIRequestHandler):
        def setup(self):
            super().setup()
            try:
                # 开启 TCP_NODELAY，禁用 Nagle 算法，消除对 iOS 客户端 40ms 延迟确认死锁
                self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                # 扩充发送缓冲区至 2MB，满足局域网 Wi-Fi 下的高带宽时延积 (BDP)
                self.connection.setsockopt(
                    socket.SOL_SOCKET, socket.SO_SNDBUF, 2 * 1024 * 1024
                )
            except Exception:
                pass

        def log_request(self, code="-", size="-"):
            # 屏蔽 GM 控制面板内部轮询与静态静态资源请求，避免高频日志污染监控流
            if (
                hasattr(self, "path")
                and self.path
                and (
                    self.path.startswith("/api/")
                    or self.path.startswith("/favicon.ico")
                    or self.path.startswith("/web/")
                )
            ):
                return
            super().log_request(code, size)

    # 同时在后台启动 HTTP:80 监听，专供 C# OSS SDK 免证书免 DNS 极速直传
    def _start_http():
        try:
            srv_http = make_server(
                bind_ip,
                http_port,
                app,
                request_handler=_FilteredWSGIRequestHandler,
                threaded=True,
            )
            with contextlib.suppress(Exception):
                srv_http.socket.setsockopt(
                    socket.SOL_SOCKET, socket.SO_SNDBUF, 2 * 1024 * 1024
                )
            srv_http.serve_forever()
        except Exception as e:
            print(f"[V5] HTTP:{http_port} 监听跳过: {e}")

    if http_port:
        threading.Thread(target=_start_http, daemon=True).start()

    try:
        srv_https = make_server(
            bind_ip,
            port,
            app,
            request_handler=_FilteredWSGIRequestHandler,
            ssl_context=ssl_ctx,
            threaded=True,
        )
        status[HTTPS_STATE_KEY] = "ready"
        with contextlib.suppress(Exception):
            srv_https.socket.setsockopt(
                socket.SOL_SOCKET, socket.SO_SNDBUF, 2 * 1024 * 1024
            )
        srv_https.serve_forever()
    except (Exception, SystemExit) as e:
        status[HTTPS_STATE_KEY] = "error"
        print(f"[V5] HTTPS:{port} 异常: {e}")
    finally:
        if status[HTTPS_STATE_KEY] == "ready":
            status[HTTPS_STATE_KEY] = "unknown"


def start_game_server(
    port,
    core,
    db,
    generator,
    codec_encode,
    codec_decode,
    replay=None,
    material=None,
    frame_delay=0.0,
    login_prewarm=None,
    shuffle_login_frames=False,
):
    """启动 game TCP 服务器（main 装配用）。返回 server 对象（serve_forever 前）。"""
    srv = ThreadedServer(("0.0.0.0", port), GameHandler)
    srv.core = core
    srv.db = db
    srv.generator = generator
    srv.codec_encode = codec_encode
    srv.codec_decode = codec_decode
    srv.replay = replay
    srv.material = material
    srv.frame_delay = frame_delay
    srv.login_prewarm = login_prewarm
    srv.shuffle_login_frames = shuffle_login_frames
    srv.game_port = port

    # 启动体力高精度主动定时器后台守护线程
    try:
        import server.domains.fatigue.service as _fs

        _fs.start_fatigue_ticker()
    except Exception as _e:
        print(f"[V5] 体力主动定时器启动异常: {_e}")

    return srv


if __name__ == "__main__":
    # 自检：模块加载 + 依赖存在
    print("server_net 模块加载 OK")
    print("  transport:", pack_down, unpack_up, FrameParser)
    print("  core:", core_mod.CoreRequest, core_mod.Connection)
    print("  generator:", _gen.DEFAULT_UID)
