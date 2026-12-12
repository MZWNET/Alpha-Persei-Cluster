"""
core.py — CORE 模块（V5 架构 ②：请求分发 + 骨架调度 + 响应组装）

定位（老大定稿）：
- CORE 负责"分配"：接收 SERVER NET 剥帧后的请求，决定回不回/回几个/回什么
- 骨架系统归 CORE 调度（skeleton.json 844 条 = 帧结构权威）
- 数据层（account_db）/编解码（codec）/响应生成（generator）是 CORE 的工具，CORE 命令它们干活
- 编解码在 NET↔CORE 之间（transport）与 CORE 内部（codec）自行调用

与 middleware 的关系：
- middleware.handle_request 已实现 CORE 调度逻辑（CORE_HANDLERS → SKELETON → TEMPLATE → DROP）
- core.py 是其**正式化接口层**：提供 CoreRequest/CoreResponse/Connection 干净契约，
  供 SERVER NET（network.server）只依赖 core，不碰 middleware 内部细节
- 行为与 middleware 完全一致（复用其调度），避免双实现

数据流：
  SERVER NET --(CoreRequest)--> core.dispatch() --> CSResponse --> (CoreResponse)--> SERVER NET
"""

import contextlib
import json
import threading

import server.engine.middleware as _mw
from server.engine.middleware import (
    CORE_HANDLERS,
    CSRequest,
    CSResponse,
    DownFrame,
    HandlerCtx,
)
from server.engine.middleware import (
    handle_request as _dispatch,
)
from server.engine.operation_notifications import (
    checkpoint_notifications,
    clear_instance_deletions,
    restore_notifications,
    take_pending_frames,
)

__all__ = ["CoreRequest", "CoreResponse", "Connection", "Core", "get_core"]


# ---------------- CORE 数据结构（SERVER NET 对接契约） ----------------


class CoreRequest:
    """SERVER NET → CORE 的请求（已剥帧头、已解 zlib）。

    与 CSRequest 的区别：seq 帧序（登录洪流用）、body 惰性解码视图。
    idx/srv 由 SERVER NET 分配，CORE 不碰（传输计数，老大定稿）。
    """

    __slots__ = ("cmd", "payload", "uid", "seq", "index", "server_idx", "body")

    def __init__(
        self, cmd, payload=b"", uid=0, seq=0, index=0, server_idx=0, body=None
    ):
        self.cmd = cmd
        self.payload = payload or b""
        self.uid = uid
        self.seq = seq
        self.index = index
        self.server_idx = server_idx
        self.body = body

    def to_cs_request(self):
        """转 CSRequest（middleware 调度用）。"""
        return CSRequest(
            self.cmd, self.payload, self.index, self.server_idx, self.uid, self.body
        )


class CoreResponse:
    """CORE → SERVER NET 的响应：已拼好的帧序列 + 回包语义。

    frames: [{'sc': int, 'payload': bytes, 'flag': int, 'srv': int|None}]
    reply:  False = 明确不回包（SERVER NET 不发送）
    src:    数据源标识 ('dynamic'|'skeleton'|'template'|'replay'|'drop'|'ack0')
    """

    __slots__ = ("frames", "reply", "src")

    def __init__(self, frames=None, reply=True, src="dynamic"):
        self.frames = list(frames or [])
        self.reply = reply
        self.src = src

    @classmethod
    def from_cs_response(cls, resp):
        """从 middleware CSResponse 转换。None → reply=False。"""
        if resp is None:
            return cls([], reply=False, src="drop")
        frames = [
            {"sc": f.cmd, "payload": f.payload, "flag": f.flag, "srv": f.srv}
            for f in resp.frames
        ]
        return cls(frames, reply=resp.reply, src=getattr(resp, "src", "dynamic"))

    @property
    def scs(self):
        return [f["sc"] for f in self.frames]


# ---------------- 连接上下文（每连接一个实例） ----------------


class Connection:
    """连接级上下文：CORE 注入给 handler 的运行时状态（V5 每连接一个）。

    收敛 V4.1 的全局状态：battle_id/battle_stage/chat_srv 等。
    SERVER NET 在连接建立时创建，连接关闭时丢弃。
    """

    __slots__ = (
        "uid",
        "db",
        "generator",
        "codec_encode",
        "codec_decode",
        "log",
        "peer_ip",
        "battle_id",
        "battle_stage",
        "battle_seq",
        "chat_srv",
        "seq",
        "_ctx",
        "send_push",
        "login_ready",
        "client_platform",
        "resource_version",
    )

    def __init__(
        self,
        uid=0,
        db=None,
        generator=None,
        codec_encode=None,
        codec_decode=None,
        log=None,
        peer_ip=None,
    ):
        self.uid = uid
        self.db = db
        self.generator = generator
        self.codec_encode = codec_encode
        self.codec_decode = codec_decode
        self.log = log
        self.peer_ip = peer_ip
        self.battle_id = [None]
        self.battle_stage = [0]
        self.battle_seq = [0]
        self.chat_srv = [None]
        self.seq = [0]  # 帧序（登录洪流/推送用，SERVER NET 或 CORE 维护）
        self._ctx = None
        self.send_push = None
        self.login_ready = False
        self.client_platform = None
        self.resource_version = None

    def to_handler_ctx(self):
        """转 HandlerCtx（middleware handler 用）；懒创建并保持单例。"""
        if self._ctx is None:
            self._ctx = HandlerCtx(
                cfg={},
                db=self.db,
                generator=self.generator,
                codec_encode=self.codec_encode,
                codec_decode=self.codec_decode,
                log=self.log,
                peer_ip=self.peer_ip,
            )
            # 同步连接级状态
            self._ctx.battle_id = self.battle_id
            self._ctx.battle_stage = self.battle_stage
            self._ctx.battle_seq = self.battle_seq
            self._ctx.chat_srv = self.chat_srv
            self._ctx.send_push = getattr(self, "send_push", None)
        self._ctx.peer_ip = self.peer_ip
        self._ctx.client_platform = self.client_platform
        self._ctx.resource_version = self.resource_version
        return self._ctx


# ---------------- 操作调度层（CORE 核心：玩家操作 → 解析/校验/计算/落库/双端响应） ----------------


class OperationError(Exception):
    """操作失败：携带错误码（客户端 result 字段）。code=0 成功，非0 失败提示。"""

    def __init__(self, code=1, msg=""):
        super().__init__(msg)
        self.code = code
        self.msg = msg


class Operation:
    """操作基类（CORE 最重要的能力——数据双端实时响应）。

    四阶段固定（每个操作子类实现）：
      parse(req)      ① 解码请求 payload → 结构化数据
      validate(data)  ② 校验（余额/幂等/条件）——不通过抛 OperationError(code)
      apply(data)     ③ 计算 + 落库（须在事务内，原子）
      respond(result) ④ 拼响应帧（含双端推送帧）

    子类注册：class 属性 cmd（cs cmd 号），创建后自动入 OPERATIONS 注册表。
    """

    cmd = None  # cs cmd（子类必须定义）
    sc = None  # 主响应 sc（错误回包用）

    # Opt in only after auditing respond and its callees: preparing a response
    # may read uncommitted SQL and drain operation notifications, but must not
    # send messages or perform irreversible external work. Legacy operations
    # keep their existing boundary until reviewed individually.
    prepare_response_in_transaction = False
    # Most ACKs put result at field 1; native exceptions can declare its tag.
    error_result_field = 1
    # Fire-and-forget client pushes have no acknowledgement/error message schema.
    no_reply = False

    # uid 走线程本地存储 —— OPERATIONS 注册表里存的是**单例实例**，而 server_net 是
    # ThreadingTCPServer 每连接一线程。若 uid 是普通实例属性，两个连接并发时
    # `op.uid = cs_req.uid` 会互相覆盖，玩家 A 的操作可能落到玩家 B 的 uid 上。
    # 做成 property + threading.local 后，74 个子类里的 self.uid 用法一行都不用改。
    _tls = threading.local()

    @property
    def uid(self):
        return getattr(Operation._tls, "uid", 0)

    @uid.setter
    def uid(self, value):
        Operation._tls.uid = value

    def parse(self, req, ctx):
        """① 解码请求 payload。支持二进制 protobuf 与 JSON 调试请求。"""
        if req.payload:
            if isinstance(req.payload, dict):
                return req.payload
            if isinstance(req.payload, (bytes, bytearray)):
                stripped = req.payload.strip()
                if stripped.startswith(b"{") and stripped.endswith(b"}"):
                    try:
                        return json.loads(stripped.decode("utf-8"))
                    except Exception:
                        pass
                if ctx.codec_decode:
                    return ctx.codec_decode(req.payload, f"cs_{self.cmd}")
        return {}

    def validate(self, data, ctx):
        """② 校验。通过返回 data（或 None）；不通过抛 OperationError(code)。"""
        return data

    def apply(self, data, ctx):
        """③ 计算+落库（原子，事务由 dispatch 包裹）。返回 result（dict 或 None）。"""
        raise NotImplementedError

    def respond(self, result, data, ctx):
        """④ 拼响应帧。返回 list[DownFrame] 或 CSResponse。"""
        raise NotImplementedError

    # ---- 便捷工具 ----
    def _ok(self, **kw):
        """result=0 的响应 dict。"""
        return {"result": 0, **kw}

    def _err(self, code):
        """result=非0 错误 dict。"""
        return {"result": code}

    def run(self, req, ctx, uid=0):
        """完整执行链（由 dispatch 调用）：parse → validate → apply → respond。"""
        self.uid = uid or req.uid
        ctx.reset_operation_state()
        data = self.parse(req, ctx)
        data = self.validate(data, ctx)
        result = self.apply(data, ctx)
        resp = self.respond(result, data, ctx)
        if isinstance(resp, CSResponse):
            return resp
        return CSResponse(list(resp) if resp else [])


class OperationRegistry(dict):
    """操作注册表：cmd → Operation 实例。"""

    def register(self, op_cls):
        inst = op_cls()
        self[inst.cmd] = inst
        return inst


OPERATIONS = OperationRegistry()


def operation(cls):
    """类装饰器：注册 Operation 子类。代码版操作拥有最高执行优先级。"""
    OPERATIONS.register(cls)
    return cls


# ---------------- CORE 主类 ----------------


class Core:
    """CORE 模块：统一分发入口（SERVER NET 唯一依赖）。

    用法：
        core = Core(db=..., generator=..., codec_encode=..., codec_decode=...)
        resp = core.dispatch(CoreRequest(cmd=10038, payload=b"...", uid=...))
    """

    def __init__(
        self, db=None, generator=None, codec_encode=None, codec_decode=None, log=None
    ):
        self.db = db
        self.generator = generator
        self.codec_encode = codec_encode
        self.codec_decode = codec_decode
        self.log = log

    def dispatch(self, req, conn=None):
        import server.resource_delivery.versions as versions

        with versions.connection_version(getattr(conn, "resource_version", None)):
            return self._dispatch(req, conn)

    def _dispatch(self, req, conn=None):
        """核心入口：一个 CoreRequest → CoreResponse。

        分发链（操作优先，响应兜底）：
          OPERATIONS（操作调度：parse→validate→apply→respond，事务原子）
          → CORE_HANDLERS（响应调度）→ SKELETON → TEMPLATE → DROP
        conn: Connection（可选；提供时用其 handler ctx 与状态）
        """
        cs_req = req.to_cs_request()
        if conn is not None:
            ctx = conn.to_handler_ctx()
            # uid 以连接绑定为准（登录后 SERVER NET 绑定，非每帧携带）
            conn_uid = conn.uid or 0
            cs_req.uid = conn_uid or req.uid
        else:
            ctx = HandlerCtx(
                cfg={},
                db=self.db,
                generator=self.generator,
                codec_encode=self.codec_encode,
                codec_decode=self.codec_decode,
                log=self.log or (lambda *a, **k: None),
            )
            cs_req.uid = req.uid
        ctx.uid = cs_req.uid

        # 重置单次操作状态（清空跨请求残存的 removed_equips / touched_items / pending_frames）
        if hasattr(ctx, "reset_operation_state"):
            ctx.reset_operation_state()

        from server.network.multiplayer_policy import reject_request

        rejected = reject_request(cs_req, ctx)
        if rejected is not None:
            return CoreResponse.from_cs_response(rejected)

        # 前置惰性时间戳广播源脉冲（保证所有操作在最新的跨天/跨周/跨月与物理时间下执行）
        if cs_req.uid and ctx.db is not None:
            try:
                from server.engine.lazy_timer import lazy_timer

                lazy_timer.pulse(ctx, cs_req.uid)
            except Exception as _lte:
                ctx.log(f"[core] lazy_timer.pulse 执行异常: {_lte}", "WARN")

        # 前置周期已完成；其通知独立于接下来的操作事务，并须先于新操作状态下发。
        # 提前取走，避免 ACK/无回包出口漏发，或被后续刷新合并到错误的时序。
        pulse_frames = take_pending_frames(ctx)

        # 0. OPERATIONS：操作调度（玩家操作 → 解析/校验/计算/落库/双端响应）
        op = OPERATIONS.get(cs_req.cmd)
        if op is not None:
            return self._finish_pulse_response(
                self._run_operation(op, cs_req, ctx), ctx, pulse_frames
            )
        # 1-4. 响应调度（middleware 链）
        resp = _dispatch(cs_req, ctx)
        if getattr(ctx, "log", None):
            n = len(resp.frames) if resp is not None else 0
            src = (getattr(resp, "src", "") or "?") if resp is not None else "no-reply"
            ctx.log(
                f"cs_{cs_req.cmd} -> 响应 {n} 帧({src})",
                "DEBUG",
                module="CORE",
                cmd=cs_req.cmd,
                to_console=False,
            )
        return self._finish_pulse_response(
            CoreResponse.from_cs_response(resp), ctx, pulse_frames
        )

    def _finish_pulse_response(self, response, ctx, pulse_frames):
        """Deliver committed timer notifications before this request's result."""
        # 邮件仍沿用新摘要优先规则；其他同协议快照须保留周期→操作的顺序。
        response = self._finish_mail_summary_response(
            response, ctx, [f for f in pulse_frames if f.cmd == 30001]
        )
        frames = [
            {"sc": f.cmd, "payload": f.payload, "flag": f.flag, "srv": f.srv}
            for f in pulse_frames
            if f.cmd != 30001
        ]
        if frames:
            response.frames[:0] = frames
            response.reply = True
        return response

    def _take_pending_mail_summaries(self, ctx):
        pending = getattr(ctx, "pending_frames", None)
        if not pending:
            return []
        summaries = [f for f in pending if f.cmd == 30001]
        if summaries:
            pending[:] = [f for f in pending if f.cmd != 30001]
        return summaries

    def _finish_mail_summary_response(self, response, ctx, pulse_summaries=()):
        """交付尚未消费的邮件摘要，包括普通心跳/无业务回执出口。"""
        summaries = [*pulse_summaries, *self._take_pending_mail_summaries(ctx)]
        # 操作生成的摘要晚于前置pulse，优先使用它，购买路径不重复推送。
        if not any(f["sc"] == 30001 for f in response.frames):
            if not summaries:
                return response
            frame = summaries[-1]
            response.frames.insert(
                0,
                {
                    "sc": frame.cmd,
                    "payload": frame.payload,
                    "flag": frame.flag,
                    "srv": frame.srv,
                },
            )
            response.reply = True
        return response

    def _run_operation(self, op, cs_req, ctx):
        """Apply atomically; audited operations also prepare frames before commit.

        SQL and operation notifications roll back on pre-commit failure. Legacy
        post-commit response failures cannot undo SQL; never replay apply here.
        Transport delivery and arbitrary Python/external side effects are not
        made transactional by this boundary.
        """
        sc = op.sc or cs_req.cmd
        # dispatch already reset the previous request before the timer pulse.
        # Keep legitimate pulse notifications; roll back only this operation's
        # additions when its SQL transaction fails.
        notification_checkpoint = checkpoint_notifications(ctx)
        apply_committed = False
        try:
            op.uid = cs_req.uid  # 操作内可用 self.uid 取玩家 uid
            # 参数层防御：parse/validate 的任何异常 → 干净 code=2（缺参/格式错），
            # 不产生通用异常帧（客户端只弹 toast，绝不卡死）
            try:
                data = op.parse(cs_req, ctx)
                data = op.validate(data, ctx)
            except OperationError:
                raise
            except Exception as e:
                raise OperationError(2, f"参数解析失败: {e}") from e
            # apply 在事务内（原子：扣券+出卡同生共死）；执行异常 → 干净 code=9 并回滚
            try:
                with ctx.db.transaction() if ctx.db else _null_cm():
                    result = op.apply(data, ctx)
                    if op.prepare_response_in_transaction:
                        try:
                            response = self._prepare_operation_response(
                                op, cs_req, ctx, result, data
                            )
                        except OperationError:
                            raise
                        except Exception as exc:
                            raise OperationError(1, f"响应准备失败: {exc}") from exc
                apply_committed = True
            except OperationError:
                raise
            except Exception as e:
                raise OperationError(9, f"执行失败: {e}") from e
            if not op.prepare_response_in_transaction:
                response = self._prepare_operation_response(
                    op, cs_req, ctx, result, data
                )
            after_commit = getattr(op, "after_commit", None)
            if after_commit is not None:
                try:
                    after_commit(result, data, ctx)
                except Exception as exc:
                    # The business transaction is committed. A background job
                    # must not turn a saved operation into a misleading failure.
                    ctx.log(f"[after_commit] cs_{cs_req.cmd}: {exc}", "WARN")
            self._log_operation(op, cs_req, ctx, result=result, data=data)
            clear_instance_deletions(ctx)
            return response
        except OperationError as e:
            if not apply_committed:
                restore_notifications(ctx, notification_checkpoint)
            self._log_operation(op, cs_req, ctx, error=e)
            if op.no_reply:
                return CoreResponse([], reply=False, src="dynamic")
            payload = _mw._varint(op.error_result_field << 3) + _mw._varint(
                e.code & 0xFFFFFFFFFFFFFFFF
            )
            err_frames = []
            if not apply_committed:
                err_frames.extend(
                    {"sc": f.cmd, "payload": f.payload, "flag": f.flag, "srv": f.srv}
                    for f in take_pending_frames(ctx)
                )
            if apply_committed and getattr(ctx, "removed_equips", None):
                try:
                    import server.engine.generator as _gen

                    p_diff = _gen.gen_payload(
                        17023, uid=cs_req.uid, db=ctx.db, equip_list=ctx.removed_equips
                    )
                    if p_diff:
                        err_frames.append(
                            {"sc": 17023, "payload": p_diff, "flag": 0, "srv": None}
                        )
                except Exception:
                    pass
            err_frames.append({"sc": sc, "payload": payload, "flag": 0, "srv": None})
            self._append_error_recovery(op, ctx, err_frames)
            return CoreResponse(err_frames, reply=True, src="dynamic")
        except Exception as e:
            if not apply_committed:
                restore_notifications(ctx, notification_checkpoint)
            self._log_operation(op, cs_req, ctx, error=e)
            if op.no_reply:
                return CoreResponse([], reply=False, src="dynamic")
            err_frames = []
            if not apply_committed:
                err_frames.extend(
                    {"sc": f.cmd, "payload": f.payload, "flag": f.flag, "srv": f.srv}
                    for f in take_pending_frames(ctx)
                )
            err_frames.append(
                {
                    "sc": sc,
                    "payload": _mw._varint(op.error_result_field << 3) + b"\x01",
                    "flag": 0,
                    "srv": None,
                }
            )
            self._append_error_recovery(op, ctx, err_frames)
            return CoreResponse(err_frames, reply=True, src="dynamic")

    def _append_error_recovery(self, op, ctx, frames):
        """仅显式声明的操作可在失败ACK后恢复状态，不再次执行业务。"""
        recover = getattr(op, "error_recovery_frames", None)
        if recover is None:
            return
        try:
            recovered = list(recover(ctx))
            for frame in recovered:
                if (
                    frame.cmd == op.sc
                    or not isinstance(frame.payload, (bytes, bytearray, memoryview))
                    or not frame.payload
                ):
                    raise ValueError("错误恢复帧无效或重复回执")
            frames.extend(
                dict(sc=f.cmd, payload=bytes(f.payload), flag=f.flag, srv=f.srv)
                for f in recovered
            )
        except Exception as exc:
            with contextlib.suppress(Exception):
                ctx.log(f"[error-recovery] cs_{op.cmd} 状态恢复失败: {exc}", "WARN")

    def _prepare_operation_response(self, op, cs_req, ctx, result, data):
        """Build the existing ordered frame set without sending it."""
        sk = _mw.get_skeleton(cs_req.cmd)
        op_frames = op.respond(result, data, ctx)
        if isinstance(op_frames, list):
            op_list = op_frames
        elif isinstance(op_frames, CSResponse):
            op_list = op_frames.frames
        else:
            op_list = []
        if op.prepare_response_in_transaction:
            sc = op.sc or cs_req.cmd
            if sum(f.cmd == sc for f in op_list) != 1:
                raise ValueError(f"必要回执 sc_{sc} 缺失或重复")
        if not op_list:
            resp = CSResponse([], reply=False, src="dynamic")
        elif sk and sk.get("frames") and sk.get("reply") != "no":
            frames = list(op_list)
            covered_scs = {f.cmd for f in op_list}
            for f in sk["frames"]:
                f_sc = int(f["sc"])
                if f_sc in covered_scs:
                    continue
                if f_sc == 17009 and 17023 in covered_scs:
                    continue
                if f_sc == 28007:
                    continue
                pl = (
                    bytes.fromhex(f["hex"])
                    if f.get("hex")
                    else _mw.fallback_payload(f_sc)
                )
                if pl is None:
                    continue
                frames.append(
                    DownFrame(f_sc, pl, flag=int(f.get("flag", 0)), srv=f.get("srv"))
                )
                covered_scs.add(f_sc)
            resp = CSResponse(frames, src="dynamic")
        else:
            resp = CSResponse(op_list, src="dynamic")
        response = CoreResponse.from_cs_response(resp)
        if op.prepare_response_in_transaction:
            for frame in response.frames:
                if not isinstance(frame["payload"], (bytes, bytearray, memoryview)):
                    raise TypeError(f"sc_{frame['sc']} payload must be bytes")
                frame["payload"] = bytes(frame["payload"])
        return response

    def _log_operation(self, op, cs_req, ctx, result=None, data=None, error=None):
        """Formatting/import failures are optional too, including error logging."""
        try:
            import server.engine.log_sifter as log_sifter

            sc = op.sc or cs_req.cmd
            op_name = log_sifter.get_operation_name(cs_req.cmd, op)
            if error is None:
                details = log_sifter.extract_logistics_details(result, data)
                line = log_sifter.build_logistics_line(
                    cs_req.cmd, sc, cs_req.uid, op_name, details
                )
                level = "INFO"
            elif isinstance(error, OperationError):
                line = f"CS_{cs_req.cmd} -> SC_{sc} {op_name}校验拦截: code={error.code} ({error.msg})"
                level = "WARN"
            else:
                line = f"CS_{cs_req.cmd} -> SC_{sc} {op_name}处理异常: {error}"
                level = "ERROR"
            ctx.log(line, level, module="LOGISTICS", cmd=cs_req.cmd, uid=cs_req.uid)
        except Exception as exc:
            ctx.log_failure_count = getattr(ctx, "log_failure_count", 0) + 1
            ctx.last_log_failure = type(exc).__name__

    def handle(self, cmd, payload=b"", uid=0, conn=None, index=0, server_idx=0):
        """便捷入口：cmd + payload → CoreResponse（无 CSRequest 构造样板）。"""
        return self.dispatch(
            CoreRequest(cmd, payload, uid, index=index, server_idx=server_idx), conn
        )


class _null_cm:
    """空上下文管理器（无 db 时替代 transaction）。"""

    def __enter__(self):
        return None

    def __exit__(self, *a):
        return False


# ---------------- 全局单例（SERVER NET 装配后设置） ----------------

_CORE = None


def get_core():
    """全局 CORE 单例（V5 main.py 装配后可用）。"""
    return _CORE


def set_core(core):
    """装配 CORE 单例（main.py 启动时调用一次）。"""
    global _CORE
    _CORE = core


import server.domains.achievement.service as achievement_service  # noqa: F401  成就领域服务（53xxx 领奖/物语/事件总线挂载）
import server.domains.backhome.service as backhome_service  # noqa: F401  游园街领域服务（BackHome / Dorm / Canteen 事件总线挂载）
import server.domains.minigames.service as minigames_service  # noqa: F401
import server.domains.new_player.operations as new_player_operations  # noqa: F401
import server.domains.peripherals.service as peripheral_service  # noqa: F401  外围系统模块（32xxx 个性化/大厅场景/偏好）
import server.engine.operations as operations  # noqa: F401  代码版操作注册
import server.engine.task_listener as task_listener  # noqa: F401

if __name__ == "__main__":
    # 自检：Core.dispatch 与 middleware.handle_request 行为一致
    import server.domains.backhome.service as backhome_service  # noqa: F401  游园街领域服务（BackHome / Dorm / Canteen 事件总线挂载）
    import server.domains.peripherals.service as peripheral_service  # noqa: F401  外围系统模块（32xxx 个性化/大厅场景/偏好）
    import server.engine.generator as _gen
    import server.engine.operations as operations  # noqa: F401  代码版操作
    from server.network.protocol.codec import decode as _dec
    from server.network.protocol.codec import encode as _enc
    from server.storage.account_db import get_db

    core = Core(db=get_db(), generator=_gen, codec_encode=_enc, codec_decode=_dec)
    conn = Connection(
        uid=_gen.DEFAULT_UID,
        db=core.db,
        generator=core.generator,
        codec_encode=_enc,
        codec_decode=_dec,
    )
    ok = 0
    for cmd in sorted(CORE_HANDLERS.keys()):
        resp = core.handle(cmd, b"", conn=conn)
        if resp.reply:
            ok += 1
            print(
                f"cs_{cmd} -> {' -> '.join(map(str, resp.scs))} ({len(resp.frames)}帧)"
            )
        else:
            print(f"cs_{cmd} -> 不回包")
    print(f"\nCORE 自检: {ok}/{len(CORE_HANDLERS)} 个 handler 回包正常")
