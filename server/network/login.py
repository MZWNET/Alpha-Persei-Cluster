"""
login.py — V5 登录洪流模块（DB 驱动，2026-08-16 大项目阶段2）

职责（替代 replay 的登录洪流角色，重放系统从功能链路退役）：
- 登录洪流帧序列存 DB（login_push 表：seq/cmd/header/payload/dynamic）
- **header = 原素材 11B 帧头整体入库**（size/三字节标志域/cmd/idx/srv 原样零解释）：
  实测教训——标志域第 3 字节(byte2)=压缩标志，只存 byte4 会毁掉全部压缩帧
  （12097/20007/20009/28001/46011/52001/11001），客户端无重同步，一帧坏全流废。
- 发送时 dynamic=1 的帧用 generator.gen_payload 实时生成（payload>1024 压缩，
  size 重算），失败回库内 blob 兜底；其余帧 header+payload 直拼（逐字节=素材）。
"""

import contextlib
import json
import os
import struct
import time
import zlib

from server.network.protocol.codec import decode
from server.network.protocol.codec import encode as _codec_encode
from server.storage.save_generator import CAPTURE_IMPORT_PROFILE


class _LoginPerformance:
    """Collect timings for one login without logging inside the frame loop"""

    def __init__(self):
        self.started_ns = self._phase_started_ns = time.perf_counter_ns()
        self.version = None
        self.phases = {}
        self.preparation_phase_ns = 0
        self.details = {}
        self.commands = {28001: (0, 0), 16015: (0, 0)}
        self.has_reported = False

    def phase(self, name, *, in_preparation=True):
        now = time.perf_counter_ns()
        elapsed = now - self._phase_started_ns
        self.phases[name] = self.phases.get(name, 0) + elapsed
        if in_preparation:
            self.preparation_phase_ns += elapsed
        self._phase_started_ns = now

    @staticmethod
    def _measure(timings, key, operation, /, *args, **kwargs):
        started = time.perf_counter_ns()
        try:
            return operation(*args, **kwargs)
        finally:
            elapsed = time.perf_counter_ns() - started
            count, total = timings.get(key, (0, 0))
            timings[key] = (count + 1, total + elapsed)

    def measure(self, name, operation, /, *args, **kwargs):
        return self._measure(self.details, name, operation, *args, **kwargs)

    def generate(self, generator, cmd, /, **kwargs):
        return self._measure(self.commands, cmd, generator.gen_payload, cmd, **kwargs)

    def report(
        self,
        log,
        uid,
        status,
        prepared_ns,
        *,
        received_ns=None,
        heartbeat_ns=None,
        sent=0,
        planned=0,
        sent_bytes=0,
        send_ns=None,
    ):
        self.has_reported = True

        def ms(ns):
            return "-" if ns is None else f"{ns / 1_000_000:.2f}"

        def top(timings, limit, label=str):
            ranked = sorted(timings.items(), key=lambda item: item[1][1], reverse=True)
            return (
                ",".join(
                    f"{label(key)}={ms(total)}({count}次)"
                    for key, (count, total) in ranked[:limit]
                    if count
                )
                or "-"
            )

        preparation_ns = prepared_ns - self.started_ns
        phases = [f"{name}={ms(duration)}" for name, duration in self.phases.items()]
        unsegmented_ns = preparation_ns - self.preparation_phase_ns
        phases.append(f"未分段={ms(unsegmented_ns)}")
        ingress_ns = None if received_ns is None else self.started_ns - received_ns
        log(
            f"[login] 登录性能(ms) uid={uid} Build={self.version or '-'} 状态={status} "
            f"收包到组帧={ms(ingress_ns)} 收包心跳={ms(heartbeat_ns)} "
            f"准备={ms(preparation_ns)} 发送={ms(send_ns)} 帧={sent}/{planned} 字节={sent_bytes} "
            f"阶段=[{','.join(phases)}] 明细=[{top(self.details, 6)}] "
            f"动态生成合计={ms(sum(total for _, total in self.commands.values()))} "
            f"最慢动态帧=[{top(self.commands, 8, lambda cmd: f'sc_{cmd}')}]"
        )


def load_login_push(db):
    """读 login_push 表：[(seq, cmd, header, payload, dynamic, payload_json), ...] 按 seq 序（登录流截止于 10201，seq<=192）。"""
    rows = db.query(
        "SELECT seq, cmd, header, payload, dynamic, payload_json FROM login_push WHERE seq <= 192 ORDER BY seq"
    )
    out = []
    for r in rows:
        h, p, pj = r["header"], r["payload"], r.get("payload_json")
        if isinstance(h, str):
            h = h.encode("latin1", errors="ignore")
        if isinstance(p, str):
            p = p.encode("latin1", errors="ignore")
        out.append((r["seq"], r["cmd"], bytes(h), bytes(p), r["dynamic"] or 0, pj))
    return out


def recorded_body(row):
    _, cmd, header, payload, _, payload_json = row
    if payload_json:
        return json.loads(payload_json)
    return decode(zlib.decompress(payload) if header[2] == 1 else payload, f"sc_{cmd}")


def recorded_login_bodies(db, cmd):
    bodies = []
    for row in load_login_push(db):
        if row[1] == 10201:
            break
        if row[1] == cmd:
            bodies.append(recorded_body(row))
    return bodies


def rebuild(header, payload):
    """原帧头 + payload 重组，size 重算（动态帧换 payload 用）。"""
    body = header[2:] + payload  # 保留 flag域/cmd/idx/srv（9B）
    return struct.pack(">H", len(body)) + body


def _pack_login_frame(cmd, header, payload):
    orig_is_comp = len(header) > 2 and header[2] == 1
    is_compressed = False
    if orig_is_comp or (len(payload) > 10240 and cmd not in (30017, 91001, 25465)):
        if payload[:2] != b"\x78\x9c":
            payload = zlib.compress(payload)
        is_compressed = True
    elif payload[:2] == b"\x78\x9c":
        is_compressed = True

    packed_header = bytearray(header)
    packed_header[2] = 1 if is_compressed else 0
    packed_header[3] = 0
    packed_header[4] = 1 if cmd > 65535 else 0
    return rebuild(bytes(packed_header), payload)


def single_plot_progress_frame(frames):
    """One authoritative plot snapshot per login, at the full frame's position."""
    matches = [index for index, row in enumerate(frames) if row[1] == 24009]
    if not matches:
        return frames
    dynamic = [index for index in matches if frames[index][4]]
    selected = dynamic[-1] if dynamic else matches[-1]
    result = []
    for index, row in enumerate(frames):
        if row[1] != 24009:
            result.append(row)
        elif index == selected:
            # Static first-stage stubs must never replace account progress.
            seq, cmd, header, blob, _, payload_json = row
            result.append((seq, cmd, header, blob, 1, payload_json))
    return result


def resident_point_frames(frames, generator, allowed):
    from server.domains.minigames.ash.service import ACTIVITY as ash_activity
    from server.domains.minigames.osiris.service import ACTIVITY as osiris_activity

    owned = {osiris_activity: 68171, ash_activity: 68181}
    result = []
    for row in frames:
        if row[1] == 60201:
            data = recorded_body(row)
            if data.get("activity_id", 0) in (0, *owned):
                continue
        result.append(row)
    for activity, prerequisite in owned.items():
        if not allowed(prerequisite):
            continue
        marker = next(
            (i + 1 for i, row in enumerate(result) if row[1] == prerequisite), None
        )
        if marker is None:
            marker = next(
                (i for i, row in enumerate(result) if row[1] == 10201), len(result)
            )
        result.insert(
            marker,
            (
                0,
                60201,
                generator.build_frame(60201, b"")[:11],
                b"",
                1,
                json.dumps(dict(activity_id=activity)),
            ),
        )
    return result


def reconcile_oath_rights_before_login(db, uid, log):
    """Backfill existing eligible marriages atomically before profile snapshots."""
    if not uid or db is None:
        return False
    try:
        from server.domains.commerce.oath_rights import grant_eligible_rights

        with db.transaction():
            result = grant_eligible_rights(db, uid, silent=True)
        return result["has_rights"]
    except Exception as exc:
        log(f"[oath] 登录权益补齐失败: {exc}", "WARN")
        return False


def prepare_skin_draw_login(db, uid, version, generator, allowed=None):
    from server.domains.gacha.skin_draw import login_packets
    from server.network.protocol.codec import encode

    result = []
    for cmd, data in login_packets(db, uid, version, allowed=allowed):
        payload = encode(f"sc_{cmd}", data)
        if not payload:
            raise RuntimeError(f"sc_{cmd} 抽取活动进度编码为空")
        result.append((0, cmd, generator.build_frame(cmd, b"")[:11], payload, 0, None))
    has_draws = bool(
        db.query(
            "SELECT 1 FROM user_skin_draw_pool WHERE uid=? AND drawn_num>0 LIMIT 1",
            (uid,),
        )
    )
    return result, has_draws


def send_login_flood(
    sock,
    db,
    uid,
    generator,
    frame_delay=0.0,
    log=None,
    prewarm=None,
    handler_ctx=None,
    shuffle_frames=False,
    *,
    received_ns=None,
    heartbeat_ns=None,
):
    """发送登录洪流：
    - dynamic=1 帧优先调用 generator 业务生成器动态生成；
    - dynamic=0 帧从 payload_json 读取字典并通过 codec.encode 现场编码；
    - 若动态编码失败则回退至库内 blob 兜底；
    - 自动适配 zlib 压缩（>10KB 或原压缩标记）与 cmd>65535 高位协议标志。"""
    log = log or (lambda *a, **k: None)
    performance = _LoginPerformance()
    try:
        return _send_login_flood(
            sock,
            db,
            uid,
            generator,
            frame_delay=frame_delay,
            log=log,
            prewarm=prewarm,
            handler_ctx=handler_ctx,
            shuffle_frames=shuffle_frames,
            performance=performance,
            received_ns=received_ns,
            heartbeat_ns=heartbeat_ns,
        )
    except Exception:
        if not performance.has_reported:
            performance.report(
                log,
                uid,
                "组帧失败",
                time.perf_counter_ns(),
                received_ns=received_ns,
                heartbeat_ns=heartbeat_ns,
            )
        raise


def _send_login_flood(
    sock,
    db,
    uid,
    generator,
    frame_delay=0.0,
    log=None,
    prewarm=None,
    handler_ctx=None,
    shuffle_frames=False,
    *,
    performance,
    received_ns,
    heartbeat_ns,
):
    log = log or (lambda *a, **k: None)
    started_ns = performance.started_ns
    measure = performance.measure
    frames = load_login_push(db)
    original_plot_count = sum(row[1] == 24009 for row in frames)
    frames = single_plot_progress_frame(frames)
    if original_plot_count > 1:
        log(f"[login] sc_24009 合并 {original_plot_count} 帧为一次全量进度", "INFO")
    performance.phase("登录模板")
    from server.domains.new_player.service import (
        enabled as _fresh_enabled,
    )
    from server.domains.new_player.service import (
        mark_first_login_completed as _mark_first_login_completed,
    )
    from server.network.multiplayer_policy import blocks_command

    fresh_save = _fresh_enabled(db, uid)
    from server.domains.new_player.login_policy import LoginPolicy

    login_policy = LoginPolicy(db, uid)
    login_policy.report(log)
    performance.phase("登录策略")
    if not frames:
        log("[login] login_push 表为空，无洪流", "WARN")
        performance.report(
            log,
            uid,
            "缺少登录帧",
            time.perf_counter_ns(),
            received_ns=received_ns,
            heartbeat_ns=heartbeat_ns,
        )
        return 0, 0
    try:
        from server.domains.activities.birthday import ensure_official_mail

        if measure("生日邮件", ensure_official_mail, db, uid):
            log("[birthday] 官方生日邮件已投递", "INFO")
    except Exception as exc:
        log(f"[birthday] 官方生日邮件未完成，下次登录再检查: {exc}", "WARN")
    try:
        from server.domains.peripherals.cosmetics import ensure_support_cosmetic_mails

        extra_mail_ids = measure("装饰补给", ensure_support_cosmetic_mails, db, uid)
        if extra_mail_ids:
            log(f"[support] 装饰补给邮件已补齐: {len(extra_mail_ids)}封", "INFO")
    except Exception as exc:
        log(f"[support] 装饰补给暂未完成，下次登录重试: {exc}", "WARN")
    from server.domains.commerce.entitlements import settle as settle_paid_rights

    measure("付费权益", settle_paid_rights, db, uid, notify=False)
    # Recover knowledge before currency/task snapshots, without online deltas.
    if login_policy.allows(28801):
        from server.domains.quanzhou.collection import (
            restore_for_login as restore_quanzhou,
        )

        measure("泉州任务恢复", restore_quanzhou, db, uid)
    performance.phase("账号结算")
    # Progress is account data even when an older login row is static.
    # Supply missing packets before the login-complete marker as well.
    present_cmds = {row[1] for row in frames}
    if fresh_save:
        missing_fresh = [
            cmd for cmd in (12009, 28001, 41001, 59011) if cmd not in present_cmds
        ]
        marker = next(
            (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
        )
        frames[marker:marker] = [
            (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 1, None)
            for cmd in missing_fresh
        ]
    elif (
        59011 not in present_cmds
        and db.get_system_config("save.profile") == CAPTURE_IMPORT_PROFILE
    ):
        marker = next(
            (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
        )
        frames.insert(
            marker, (0, 59011, generator.build_frame(59011, b"")[:11], b"", 1, None)
        )
    missing_account_pushes = [
        cmd
        for cmd in (
            12011,
            12111,
            47001,
            47003,
            24029,
            24061,
            30001,
            19029,
            34031,
            34023,
            34101,
            52021,
            53001,
            68181,
            12119,
            89011,
            68171,
            24051,
            24043,
            85035,
            49001,
            49023,
            51001,
            83016,
            83017,
            83020,
            83021,
            83026,
            79601,
            28801,
            28837,
            86035,
        )
        if cmd not in present_cmds
    ]
    if missing_account_pushes:
        marker = next(
            (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
        )
        additions = [
            (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 1, None)
            for cmd in missing_account_pushes
        ]
        frames[marker:marker] = additions
    # p49 initializes account-wide progress/time tables. Captured duplicate or
    # missing rows must never revive another account's exploration state.
    chess_commands = (49001, 49023)
    frames = [r for r in frames if r[1] not in chess_commands]
    marker = next((i for i, r in enumerate(frames) if r[1] == 10201), len(frames))
    frames[marker:marker] = [
        (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 1, None)
        for cmd in chess_commands
        if login_policy.allows(cmd)
    ]
    frames = resident_point_frames(frames, generator, login_policy.allows)
    # 83017's Lua reader requires the activity initialized by83016 first.
    schedules = [r for r in frames if r[1] == 83017]
    if schedules:
        frames = [r for r in frames if r[1] != 83017]
        at = next(i for i, r in enumerate(frames) if r[1] == 83016) + 1
        frames[at:at] = schedules[:1]
    # These readers initialize whole tables. Replace captured duplicates with
    # exactly one account-owned snapshot after the activity topology.
    quanzhou_commands = (79601, 28801, 28837, 86035, 86037)
    frames = [r for r in frames if r[1] not in quanzhou_commands]
    marker = next((i for i, r in enumerate(frames) if r[1] == 10201), len(frames))
    frames[marker:marker] = [
        (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 1, None)
        for cmd in quanzhou_commands
        if login_policy.allows(cmd)
    ]
    frames = [
        (seq, cmd, h, p, 1 if cmd in (15009, 85101) else dynamic, pj)
        for seq, cmd, h, p, dynamic, pj in frames
    ]
    # 一次登录洪流必须只属于一个资源版本。运行中切换只影响下一次洪流，
    # 避免 192 帧发送途中出现 229/311 活动 ID 混发。
    import server.resource_delivery.versions as _rvm

    login_res_version = _rvm.get_current_version()
    performance.version = login_res_version
    # 311_CORE_VERIFICATION_GUARD:
    # Theme 44+ (Build 311, 321, 322...) 的活动根 111 只开放 template=433 (Mode 4)。旧登录表仍含 sc_89013
    # (Mode 1)；若让它回退到库内 blob，311+ 会在 CoreVerificationChallengeData.InitTaskInfo
    # 中索引 ActivityCfg[nil] 并卡死大厅 Loading。这里必须跳过整帧，不能返回 None 走 blob 兜底。
    login_ver_cfg = _rvm.get_version_config(login_res_version)
    suppressed_cmds = set(login_ver_cfg.get("suppressed_cmds", set()))
    performance.phase("登录策略")
    sent = dyn_hit = 0
    sent_bytes = 0
    status = "组帧失败"
    first_frame_ns = login_marker_ns = last_frame_ns = None
    send_started_ns = send_finished_ns = None
    generation_timings = performance.commands
    if handler_ctx is not None:
        handler_ctx.regression_activity_loaded = False

    def send_frame(cmd, frame):
        nonlocal sent, sent_bytes, first_frame_ns, login_marker_ns, last_frame_ns
        nonlocal send_started_ns, send_finished_ns
        if send_started_ns is None:
            send_started_ns = time.perf_counter_ns()
        sock.sendall(frame)
        if cmd == 62011 and handler_ctx is not None:
            handler_ctx.regression_activity_loaded = True
        last_frame_ns = time.perf_counter_ns()
        send_finished_ns = last_frame_ns
        sent += 1
        sent_bytes += len(frame)
        if first_frame_ns is None:
            first_frame_ns = last_frame_ns
        if cmd == 10201 and login_marker_ns is None:
            login_marker_ns = last_frame_ns

    def elapsed_ms(end_ns):
        return "-" if end_ns is None else f"{(end_ns - started_ns) / 1_000_000:.2f}"

    sock.settimeout(5)

    # 登录前置强制触发 lazy_timer 脉冲（保证登录洪流下发的所有数据处于最新周期状态）
    if uid and db is not None:
        try:
            from server.engine.lazy_timer import lazy_timer

            class _LoginCtx:
                is_login_settlement = True

                def __init__(self, d, logger_):
                    self.db = d
                    self.log = logger_

            measure("登录定时器", lazy_timer.pulse, _LoginCtx(db, log), uid, force=True)
        except Exception as _lte:
            log(f"[login] 登录前置 lazy_timer 脉冲异常: {_lte}", "WARN")

    login_now = int(time.time())
    oath_rights_profile = measure(
        "誓约权益", reconcile_oath_rights_before_login, db, uid, log
    )
    performance.phase("账号结算")
    # Replace every historical draw row, including static rows and missing pools.
    # Insert the whole catalogue after activity topology and before login complete.
    from server.domains.gacha.skin_draw import DRAW_STATE_COMMANDS

    if any(login_policy.allows(cmd) for cmd in DRAW_STATE_COMMANDS):
        skin_frames, skin_draw_profile = measure(
            "装束抽取初始化",
            prepare_skin_draw_login,
            db,
            uid,
            login_res_version,
            generator,
            login_policy.allows,
        )
        skin_frames = [row for row in skin_frames if login_policy.allows(row[1])]
    else:
        # Skip before pool initialization as well as before transmission.
        skin_frames, skin_draw_profile = [], False
    frames = [row for row in frames if row[1] not in DRAW_STATE_COMMANDS]
    # 限期委培与联防协议状态由当前活动列表和存档生成。
    activity_state_commands = (64077, 64081, 64083, 76151)
    frames = [row for row in frames if row[1] not in activity_state_commands]
    marker = next((i for i, row in enumerate(frames) if row[1] == 10201), len(frames))
    if skin_frames:
        for cmd in (20007, 20009, 11001):
            if cmd not in present_cmds:
                frames.insert(
                    marker, (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 1, None)
                )
                marker += 1
    frames[marker:marker] = skin_frames
    dynamic_profile = oath_rights_profile or skin_draw_profile
    if dynamic_profile and 32009 not in present_cmds:
        marker = next(
            (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
        )
        frames.insert(
            marker, (0, 32009, generator.build_frame(32009, b"")[:11], b"", 1, None)
        )
    performance.phase("资源与装束")

    # Replace captured PVE snapshots as one coherent account-owned sequence.
    # Replay actions are request-only: 89113 would launch battle during login.
    from server.domains.autochess.login import (
        prepare_login_frames as prepare_autochess_login,
    )

    frames, autochess_payloads = measure(
        "自走棋初始化",
        prepare_autochess_login,
        frames,
        db,
        uid,
        generator,
        login_policy,
        log,
    )
    from server.domains.rogueteam.login import (
        prepare_login_frames as prepare_rogueteam_login,
    )
    from server.domains.rogueteam.service import RogueTeamService

    rogue_outside_data = (
        measure(
            "虚构推演初始化",
            RogueTeamService.get(db=db).get_outside_data,
            uid,
            now_ts=login_now,
        )
        if any(login_policy.allows(cmd) for cmd in (88305, 88309, 88315))
        else None
    )
    frames, rogue_payloads = measure(
        "虚构推演初始化",
        prepare_rogueteam_login,
        frames,
        db,
        uid,
        generator,
        login_policy,
        outside_data=rogue_outside_data,
        now_ts=login_now,
    )
    from server.domains.polyhedron.login import (
        prepare_login_frames as prepare_polyhedron_login,
    )

    frames, polyhedron_payloads = measure(
        "多维变量初始化",
        prepare_polyhedron_login,
        frames,
        db,
        uid,
        generator,
        login_policy,
        res_version=login_res_version,
        now_ts=login_now,
    )
    owned_payloads = {**autochess_payloads, **rogue_payloads, **polyhedron_payloads}

    from server.domains.challenges.core.special import COMMANDS as special_commands
    from server.domains.challenges.core.special import active_groups

    special_now = login_now
    from server.engine.generator import seven_day_sign_end_ts, uses_recorded_login

    sign_end = seven_day_sign_end_ts(
        db, uid, int(login_ver_cfg["sign_activity_id"]), login_res_version
    )
    if sign_end is not None and sign_end <= special_now:
        frames = [row for row in frames if row[1] != 11015]
    topology_index = next((i for i, row in enumerate(frames) if row[1] == 11001), -1)
    marker_index = next(
        (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
    )
    special_slot = next(
        (
            i
            for i in range(topology_index + 1, marker_index)
            if frames[i][1] in special_commands.values()
        ),
        marker_index,
    )
    special_insert_at = sum(
        row[1] not in special_commands.values() for row in frames[:special_slot]
    )
    frames = [row for row in frames if row[1] not in special_commands.values()]
    if generator is not None:
        special_rows = []
        for group in active_groups(login_res_version, special_now):
            cmd = special_commands[group.mode]
            if login_policy.allows(cmd) and cmd not in suppressed_cmds:
                payload = performance.generate(
                    generator,
                    cmd,
                    uid=uid,
                    db=db,
                    res_version=login_res_version,
                    special_now=special_now,
                )
                if not payload:
                    raise RuntimeError(f"特殊挑战状态 sc_{cmd} 生成失败")
                owned_payloads[cmd] = payload
                special_rows.append(
                    (0, cmd, generator.build_frame(cmd, b"")[:11], payload, 0, None)
                )
        frames[special_insert_at:special_insert_at] = special_rows
    performance.phase("玩法初始化")

    from server.network.login_account_snapshots import (
        ACCOUNT_COMMANDS,
        RECORDED_COMMANDS,
        account_snapshot,
        stored_skuld_travel,
    )
    from server.network.login_frame_settings import FRAME_NAMES, build_payloads

    def place_snapshot(cmd, payload, before=10201):
        positions = [index for index, row in enumerate(frames) if row[1] == cmd]
        index = (
            positions[0]
            if positions
            else next(
                (i for i, row in enumerate(frames) if row[1] in (before, 10201)),
                len(frames),
            )
        )
        frames[:] = [row for row in frames if row[1] != cmd]
        frames.insert(
            index, (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 0, None)
        )
        owned_payloads[cmd] = payload

    def allowed(cmd):
        return (
            cmd not in suppressed_cmds
            and login_policy.allows(cmd)
            and not blocks_command(cmd)
        )

    settings_commands = [cmd for cmd in FRAME_NAMES if allowed(cmd)]
    settings_payloads = measure(
        "登录设置生成",
        build_payloads,
        db,
        settings_commands,
        present={row[1] for row in frames},
        uid=uid,
    )
    for cmd, payload in settings_payloads.items():
        place_snapshot(cmd, payload)

    recorded_states = {}
    legacy_capture = uses_recorded_login(db, uid)
    if legacy_capture:
        for row in frames:
            cmd = row[1]
            if cmd not in RECORDED_COMMANDS or cmd in recorded_states:
                continue
            try:
                recorded_states[cmd] = recorded_body(row)
            except (ValueError, TypeError, zlib.error):
                continue
    present = {row[1] for row in frames}
    for cmd in ACCOUNT_COMMANDS:
        if not allowed(cmd):
            continue
        if cmd in present:
            body = measure(
                "账号快照", account_snapshot, db, uid, cmd, recorded_states.get(cmd)
            )
        elif cmd == 24019:
            body = measure("账号快照", stored_skuld_travel, db, uid)
            if body is None:
                continue
        else:
            continue
        place_snapshot(
            cmd,
            _codec_encode(f"sc_{cmd}", body),
            before=25009 if cmd == 24019 else 10201,
        )

    for cmd in (58063, 58173, 58203):
        if cmd in present and allowed(cmd):
            payload = performance.generate(
                generator, cmd, uid=uid, db=db, res_version=login_res_version
            )
            if payload is None:
                raise RuntimeError(f"sc_{cmd} 家园状态生成失败")
            place_snapshot(cmd, payload)
    performance.phase("设置与账号快照")

    from server.network.activity_login_metadata import (
        COMMANDS as metadata_commands,
    )
    from server.network.activity_login_metadata import (
        snapshots as activity_metadata,
    )

    frames = [row for row in frames if row[1] not in metadata_commands]

    from server.domains.commerce.shop import ShopService
    from server.domains.regression.service import (
        INACTIVE_FLAGS,
        LOGIN_DEPENDENCIES,
        RECORDED_LOGIN_COMMANDS,
        has_return_shop,
    )
    from server.domains.regression.service import snapshots as regression_snapshots

    has_flags_slot = 62019 in present
    regression = measure(
        "回归活动初始化",
        regression_snapshots,
        db,
        uid,
        special_now,
        include_inactive_flags=has_flags_slot,
    )
    # 客户端 62011 回调会立即索引回归商店，依赖帧缺失时只能整组隐藏
    if 62011 in regression and not (
        allowed(62011)
        and all(cmd in present and allowed(cmd) for cmd in LOGIN_DEPENDENCIES)
        and has_return_shop(
            ShopService.get_instance(db=db).get_shop_data_payload(
                uid, login_res_version
            )
        )
    ):
        log("[回归] 登录缺少回归商店或基础状态，本次隐藏活动", "WARN")
        regression = {62019: dict(INACTIVE_FLAGS)} if has_flags_slot else {}
    regression_slot = next(
        (i for i, row in enumerate(frames) if row[1] in RECORDED_LOGIN_COMMANDS), None
    )
    frames = [row for row in frames if row[1] not in RECORDED_LOGIN_COMMANDS]
    if regression_slot is None:
        regression_slot = next(
            (i for i, row in enumerate(frames) if row[1] == 10201), len(frames)
        )
    anchors = LOGIN_DEPENDENCIES | {16015}
    after = max((i for i, row in enumerate(frames) if row[1] in anchors), default=-1)
    regression_slot = max(regression_slot, after + 1)
    for cmd, body in regression.items():
        if allowed(cmd):
            payload = _codec_encode(f"sc_{cmd}", body)
            if not payload:
                raise RuntimeError(f"sc_{cmd} 回归活动状态编码失败")
            frames.insert(
                regression_slot,
                (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 0, None),
            )
            owned_payloads[cmd] = payload
            regression_slot += 1

    def materialize_matrix_frames():
        current = frames
        if {48001, 48003} & present:
            matrix_index = next(
                i for i, row in enumerate(current) if row[1] in (48001, 48003)
            )
            current = [row for row in current if row[1] not in (48001, 48003)]
            for cmd in (48001, 48003):
                if allowed(cmd):
                    payload = performance.generate(
                        generator, cmd, uid=uid, db=db, now_ts=special_now
                    )
                    if payload is None:
                        raise RuntimeError(f"sc_{cmd} 多维状态生成失败")
                    current.insert(
                        matrix_index,
                        (0, cmd, generator.build_frame(cmd, b"")[:11], b"", 0, None),
                    )
                    owned_payloads[cmd] = payload
                    matrix_index += 1
        return current

    frames = measure("矩阵初始化", materialize_matrix_frames)
    performance.phase("玩法初始化")

    from server.domains.minigames.skuld.service import archive_login_state

    archive_state = archive_login_state(db, uid)
    frames = [row for row in frames if row[1] != 24045]
    if archive_state[1] and allowed(24045):
        place_snapshot(
            24045, _codec_encode("sc_24045", {"plot_list": sorted(archive_state[1])})
        )

    from server.domains.summer.board.service import hint_payload

    recorded_hints = []
    if legacy_capture:
        for row in frames:
            if row[1] == 85105:
                try:
                    recorded_hints.append(recorded_body(row))
                except (ValueError, TypeError, zlib.error):
                    continue
    hints = hint_payload(db, uid, recorded=recorded_hints)
    if allowed(85105) and (85105 in present or hints["opt_list"]):
        place_snapshot(85105, _codec_encode("sc_85105", hints))

    if allowed(11003):
        from server.domains.challenges.weekly import get_polyhedron_activity

        payload = _codec_encode(
            "sc_11003",
            {"activity": get_polyhedron_activity(login_res_version, now_ts=login_now)},
        )
        frames = [row for row in frames if row[1] != 11003]
        index = next(
            (i for i, row in enumerate(frames) if row[1] in (18001, 10201)), len(frames)
        )
        frames.insert(
            index, (0, 11003, generator.build_frame(11003, b"")[:11], b"", 0, None)
        )
        owned_payloads[11003] = payload

    if login_policy.allows(73007) and 73007 not in suppressed_cmds:
        try:
            claimed_rows = (
                db.query(
                    "SELECT key_id FROM claim_ledger WHERE uid=? AND kind='relation_story' ORDER BY key_id",
                    (uid,),
                )
                if uid
                else ()
            )
            story_payload = (
                _codec_encode(
                    "sc_73007",
                    {
                        "got_reward_id_list": [
                            int(row["key_id"]) for row in claimed_rows
                        ],
                    },
                )
                if _codec_encode is not None
                else None
            )
            if not isinstance(story_payload, bytes):
                raise ValueError("羁绊领奖状态编码失败")
        except Exception as exc:
            frames = [row for row in frames if row[1] != 73007]
            log(f"[login] 羁绊领奖状态不可用，跳过 sc_73007: {exc}", "WARN")
        else:
            # An empty payload is a valid snapshot. Preserve the first capture's
            # position and header, or insert a missing snapshot before login completion.
            owned_payloads[73007] = story_payload
            story_index = next(
                (i for i, row in enumerate(frames) if row[1] in (73007, 10201)),
                len(frames),
            )
            if story_index == len(frames) or frames[story_index][1] == 10201:
                header = generator.build_frame(73007, b"")[:11]
                frames.insert(story_index, (0, 73007, header, b"", 0, None))
            frames[story_index + 1 :] = [
                row for row in frames[story_index + 1 :] if row[1] != 73007
            ]

    performance.phase("设置与账号快照")
    prewarmed_hero = getattr(prewarm, "hero_payload", None)
    prepared_ns = time.perf_counter_ns()
    if shuffle_frames:
        import random

        random.shuffle(frames)
        log(
            f"[login-shuffle] 乱序计划 {len(frames)} 帧，发送顺序 {','.join(str(row[1]) for row in frames)}",
            "INFO",
        )
    try:
        for _seq, cmd, header, blob, dynamic, payload_json in frames:
            if cmd == 10201:
                continue
            if blocks_command(cmd):
                log(f"[offline] omit sc_{cmd}: multiplayer disabled", "INFO")
                continue
            if not login_policy.allows(cmd):
                continue
            if fresh_save and cmd == 10039:
                # GatewayHandler already supplies the actual endpoint/session.
                # Never replay or zero this authentication response on game TCP.
                continue
            if cmd in suppressed_cmds:
                log(
                    f"[login] version={login_res_version} 跳过不兼容推送 sc_{cmd} "
                    "(THEME44_CORE_VERIFICATION_GUARD)",
                    "INFO",
                )
                continue
            gen = owned_payloads.get(cmd)
            if cmd == 20007 and prewarm is not None:
                gen = measure(
                    "商店预热校验", prewarm.shop_payload, db, login_res_version
                )
                if gen is not None:
                    log("[login] sc_20007 命中启动预热", "INFO")
            if cmd == 14009 and gen is None and prewarmed_hero is not None:
                gen = measure("角色预热校验", prewarmed_hero, db, uid)
                if gen is not None:
                    log("[login] sc_14009 命中启动预热", "INFO")
            point_activity = (
                json.loads(payload_json).get("activity_id")
                if cmd == 60201 and payload_json
                else None
            )
            resident_point_push = point_activity in (323801, 3639701)
            if resident_point_push:
                if point_activity == 323801:
                    from server.domains.minigames.osiris.service import point_payload
                else:
                    from server.domains.minigames.ash.service import point_payload

                gen = (
                    _codec_encode("sc_60201", point_payload(db, uid))
                    if _codec_encode is not None
                    else None
                )
                if not gen:
                    raise RuntimeError("常驻活动积分帧生成失败")

            # 1. dynamic == 1 时优先使用 generator 业务生成器
            if (
                gen is None
                and cmd not in owned_payloads
                and not resident_point_push
                and (
                    fresh_save
                    or dynamic
                    or cmd
                    in (
                        12011,
                        12111,
                        47001,
                        47003,
                        24029,
                        24061,
                        30001,
                        21001,
                        32009,
                        32011,
                        40023,
                        11001,
                        18001,
                        20007,
                        20009,
                        52001,
                        52021,
                        53001,
                        19029,
                        34031,
                        34023,
                        34025,
                        34101,
                        68181,
                        12119,
                        89011,
                        68171,
                        24051,
                        24043,
                        85035,
                        49001,
                        49023,
                        51001,
                        83016,
                        83017,
                        83020,
                        83021,
                        83026,
                        79601,
                        28801,
                        28837,
                        86035,
                        55001,
                    )
                    or (cmd == 32009 and dynamic_profile)
                )
                and generator is not None
            ):
                try:
                    version_args = {
                        "res_version": login_res_version,
                        "now_ts": login_now,
                        "rogue_outside_data": rogue_outside_data,
                    }
                    if cmd == 11001:
                        version_args["special_now"] = special_now
                    if cmd == 24043:
                        version_args["archive_state"] = archive_state
                    gen = performance.generate(
                        generator, cmd, uid=uid, db=db, **version_args
                    )
                except Exception as e:
                    log(f"[login] sc_{cmd} 业务动态生成异常: {e}", "WARN")
                    if (
                        fresh_save
                        or cmd
                        in (
                            12011,
                            12111,
                            13009,
                            14009,
                            46011,
                            47001,
                            47003,
                            24009,
                            24029,
                            24061,
                            30001,
                            11001,
                            18001,
                            20007,
                            20009,
                            52001,
                            52021,
                            53001,
                            19029,
                            34031,
                            34023,
                            34025,
                            34101,
                            68181,
                            12119,
                            89011,
                            68171,
                            24051,
                            24043,
                            85035,
                            49001,
                            49023,
                            51001,
                            83016,
                            83017,
                            83020,
                            83021,
                            83026,
                            79601,
                            28801,
                            28837,
                            86035,
                            86037,
                            85101,
                            55001,
                        )
                        or (cmd == 32009 and dynamic_profile)
                    ):
                        raise RuntimeError(
                            f"sc_{cmd} 当前资产读取失败，拒绝回退旧录制资产"
                        ) from e
            if (
                cmd
                in (
                    68181,
                    12119,
                    89011,
                    68171,
                    24051,
                    24043,
                    85035,
                    49001,
                    49023,
                    51001,
                    83016,
                    83017,
                    83020,
                    83021,
                    83026,
                    79601,
                    28801,
                    28837,
                    86035,
                    86037,
                    85101,
                    55001,
                )
                and gen is None
            ):
                raise RuntimeError(f"Ash account push {cmd} missing dynamic payload")
            if cmd in (12011, 12111) and gen is None:
                raise RuntimeError(f"sc_{cmd} 引导进度生成失败")
            if cmd in (47001, 47003) and gen is None:
                raise RuntimeError(f"sc_{cmd} 教学进度生成失败")
            if cmd == 15009 and gen is None:
                raise RuntimeError("sc_15009 当前货币状态生成失败")
            if cmd in (34031, 34023, 34025, 34101) and gen is None:
                raise RuntimeError(f"sc_{cmd} 权益状态生成失败，拒绝回退录制状态")
            if cmd in (24029, 24061) and gen is None:
                raise RuntimeError(f"sc_{cmd} 主线地图进度生成失败")
            if cmd == 24009 and gen is None:
                raise RuntimeError("sc_24009 主支线进度生成失败，拒绝回退旧录制进度")
            if cmd == 52001 and gen is None:
                raise RuntimeError("sc_52001 图鉴进度生成失败")
            if cmd == 52021 and gen is None:
                raise RuntimeError("sc_52021 过场图设置生成失败")
            if cmd == 53001 and gen is None:
                raise RuntimeError("sc_53001 成就状态恢复失败")
            if cmd == 30001 and gen is None:
                raise RuntimeError("sc_30001 邮件摘要生成失败")
            if cmd == 18001 and gen is None:
                raise RuntimeError("sc_18001 多维历程生成失败")
            if cmd == 19029 and gen is None:
                raise RuntimeError(
                    "sc_19029 本地角色聊天初始化失败，拒绝回退旧好友记录"
                )
            if cmd == 32009 and dynamic_profile and gen is None:
                raise RuntimeError("sc_32009 装扮状态生成失败")
            if cmd == 63005 and gen is None and generator is not None:
                gen = performance.generate(
                    generator, cmd, uid=uid, db=db, res_version=login_res_version
                )
                if not gen:
                    raise RuntimeError("sc_63005 编队状态生成失败")
            if cmd in (11001, 20007, 20009) and gen is None:
                raise RuntimeError(f"sc_{cmd} 抽取活动/票券配置生成失败")

            if fresh_save and gen is None:
                import server.engine.schema_default as schema_default

                initial = schema_default.default_obj(f"sc_{cmd}")
                if not login_policy.allows_empty_default(cmd, initial):
                    keys = ",".join(login_policy.empty_omissions[cmd])
                    log(
                        f"[login-policy] omit sc_{cmd}: no state generator; {keys}=0",
                        "INFO",
                    )
                    continue
                gen = schema_default.build(f"sc_{cmd}")
                if gen is None:
                    raise RuntimeError(f"新档 sc_{cmd} 没有可用初始响应")
                log(f"[new-save] sc_{cmd} 使用字段完整的空初始响应", "INFO")

            # 2. 非 dynamic 帧（或 generator 未实现该 cmd），走 payload_json 现场 Protobuf 编码
            if gen is None and payload_json and _codec_encode is not None:
                try:
                    json_data = (
                        json.loads(payload_json)
                        if isinstance(payload_json, str)
                        else payload_json
                    )
                    if isinstance(json_data, dict):
                        gen = _codec_encode(f"sc_{cmd}", json_data)
                except Exception as e:
                    log(f"[login] sc_{cmd} JSON 动态编码异常，降级至 blob: {e}", "WARN")

            # 3. 动态组包与压缩适配
            if gen is not None and isinstance(gen, dict) and _codec_encode is not None:
                # 若业务生成器直接返回了 dict 数据对象，在此统一进行 Protobuf 序列化
                try:
                    gen = _codec_encode(f"sc_{cmd}", gen)
                except Exception as e:
                    log(
                        f"[login] sc_{cmd} 动态生成 dict 转 Protobuf 异常: {e}",
                        "WARN",
                    )
                    gen = None

            if gen is not None and isinstance(gen, (bytes, bytearray)):
                frame = measure("动态帧封包", _pack_login_frame, cmd, header, gen)
                dyn_hit += 1
            else:
                if fresh_save:
                    raise RuntimeError(f"新档 sc_{cmd} 禁止回退录制玩家数据")
                # 4. 终极兜底：使用原始 blob 组帧
                if len(header) > 2 and header[2] == 1:
                    if blob and blob[:2] not in (
                        b"\x78\x9c",
                        b"\x78\x01",
                        b"\x78\xda",
                        b"\x78\x5e",
                    ):
                        blob = zlib.compress(blob)
                elif (
                    len(header) > 2
                    and header[2] == 0
                    and blob
                    and blob[:2]
                    in (
                        b"\x78\x9c",
                        b"\x78\x01",
                        b"\x78\xda",
                        b"\x78\x5e",
                    )
                ):
                    with contextlib.suppress(Exception):
                        blob = zlib.decompress(blob)
                frame = rebuild(header, blob)

            send_frame(cmd, frame)

            if cmd == 35011 and generator is not None:
                from server.domains.challenges.equip_explore import (
                    service as equip_explore_service,
                )

                if not fresh_save or equip_explore_service.has_progress(db, uid):
                    for extra_cmd in (35001, 35003):
                        if login_policy.allows(extra_cmd):
                            ext_gen = performance.generate(
                                generator,
                                extra_cmd,
                                uid=uid,
                                db=db,
                                res_version=login_res_version,
                            )
                            send_frame(
                                extra_cmd,
                                measure(
                                    "额外帧封包",
                                    generator.build_frame,
                                    extra_cmd,
                                    ext_gen,
                                ),
                            )
                            dyn_hit += 1

            if cmd == 11001 and gen:
                from server.domains.activities.pt_scroll import (
                    login_frames as pt_scroll_login_frames,
                )
                from server.domains.heroes.cultivation import (
                    login_frames as cultivate_login_frames,
                )
                from server.network.protocol.codec import decode

                activities = measure("活动目录解码", decode, gen, "sc_11001").get(
                    "activity_list", []
                )
                for command, prepare in (
                    (64077, cultivate_login_frames),
                    (76151, pt_scroll_login_frames),
                ):
                    if login_policy.allows(command):
                        for packet in prepare(
                            db, uid, activities, _codec_encode, now_ts=login_now
                        ):
                            send_frame(
                                packet.cmd,
                                generator.build_frame(packet.cmd, packet.payload),
                            )
                            dyn_hit += 1

                def send_activity_metadata(activity_rows):
                    nonlocal dyn_hit
                    for extra_cmd, _identity, body in activity_metadata(
                        db,
                        uid,
                        activity_rows,
                        now_ts=special_now,
                        allowed=allowed,
                        recorded_monster=recorded_states.get(83401),
                    ):
                        extra_payload = _codec_encode(f"sc_{extra_cmd}", body)
                        extra_frame = measure(
                            "额外帧封包",
                            generator.build_frame,
                            extra_cmd,
                            extra_payload,
                        )
                        send_frame(extra_cmd, extra_frame)
                        dyn_hit += 1

                measure("活动元数据生成", send_activity_metadata, activities)

            # 梦境再构联动补发 45001（普通首领列表）与 45101（进阶首领列表）
            if cmd == 45201 and generator is not None:
                for extra_cmd in (45001, 45101):
                    if not login_policy.allows(extra_cmd):
                        continue
                    try:
                        ext_gen = performance.generate(
                            generator,
                            extra_cmd,
                            uid=uid,
                            db=db,
                            res_version=login_res_version,
                        )
                        if ext_gen:
                            ext_frame = measure(
                                "额外帧封包", generator.build_frame, extra_cmd, ext_gen
                            )
                            send_frame(extra_cmd, ext_frame)
                            dyn_hit += 1
                            if frame_delay:
                                time.sleep(frame_delay)
                    except Exception as e:
                        log(f"[login] 联动下发 sc_{extra_cmd} 异常: {e}", "WARN")

            if frame_delay:
                time.sleep(frame_delay)

        # 好感与人际关系网登录联动推送：sc_73005 (礼物置换限额) + sc_73001 (连携技能网)
        try:
            from server.domains.heroes.trust import TrustService

            _trust_svc = TrustService.get_instance()
            p73005 = _codec_encode(
                "sc_73005",
                _trust_svc.get_displace_limit_payload(db, uid)
                if (db and uid)
                else {"limit_list": []},
            )
            if p73005 and generator is not None:
                send_frame(73005, generator.build_frame(73005, p73005))
                dyn_hit += 1

            # sc_73001 连携技能（协作技能网）全量等级与进度：客户端 ComboSkillData:InitLevelData 初始化
            p73001 = _codec_encode(
                "sc_73001",
                _trust_svc.get_combo_skill_payload(db, uid)
                if (db and uid)
                else {"info": {"skill_list": []}},
            )
            if p73001 and generator is not None:
                send_frame(73001, generator.build_frame(73001, p73001))
                dyn_hit += 1
        except Exception as _te:
            log(f"[login] 礼物置换与连携技能登录态推送异常: {_te}", "WARN")

        # AI 转译器：静默检测并派发今日节日/节气/生日问候信件
        try:
            from server.domains.ai.translator import AITranslator

            AITranslator.get_instance(db=db).trigger_login_greeting(uid, db=db)
        except Exception as _aie:
            log(f"[login] AI 节日问候联动异常: {_aie}", "WARN")

        completion = performance.generate(
            generator, 10201, uid=uid, db=db, res_version=login_res_version
        )
        if completion is None:
            raise RuntimeError("sc_10201 登录完成帧生成失败")
        send_frame(
            10201,
            measure("额外帧封包", generator.build_frame, 10201, completion),
        )
        _mark_first_login_completed(db, uid)
        status = "完成"

    except OSError as e:
        status = "发送中断"
        send_finished_ns = time.perf_counter_ns()
        log(f"[login] 洪流中断: {e} after {sent} frames", "WARN")
    finally:
        sock.settimeout(None)
        finished_ns = time.perf_counter_ns()
        task_calls, task_ns = generation_timings[28001]
        draw_calls, draw_ns = generation_timings[16015]
        log(
            f"[login] 登录耗时(ms): 准备={elapsed_ms(prepared_ns)} 首帧={elapsed_ms(first_frame_ns)} "
            f"10201={elapsed_ms(login_marker_ns)} 末帧={elapsed_ms(last_frame_ns)} 总计={elapsed_ms(finished_ns)} "
            f"28001生成={task_ns / 1_000_000:.2f}({task_calls}次) "
            f"16015生成={draw_ns / 1_000_000:.2f}({draw_calls}次)"
        )
        if send_started_ns is not None and send_finished_ns is None:
            send_finished_ns = time.perf_counter_ns()
        performance.phase("逐帧生成与封包", in_preparation=False)
        performance.report(
            log,
            uid,
            status,
            prepared_ns,
            received_ns=received_ns,
            heartbeat_ns=heartbeat_ns,
            sent=sent,
            planned=len(frames),
            sent_bytes=sent_bytes,
            send_ns=(
                send_finished_ns - send_started_ns
                if send_started_ns is not None and send_finished_ns is not None
                else None
            ),
        )
    log(f"[login] 登录洪流完成: {sent}/{len(frames)} 帧（动态 {dyn_hit}）")
    return sent, dyn_hit


if __name__ == "__main__":
    _cur = os.path.dirname(os.path.abspath(__file__))
    import server.engine.generator as generator
    from server.storage.account_db import get_db

    db = get_db()
    frames = load_login_push(db)
    print(
        f"login_push: {len(frames)} 帧；generator动态帧:",
        sorted({c for _, c, _, _, d, _ in frames if d}),
    )
    json_count = sum(1 for _, _, _, _, _, pj in frames if pj)
    print(f"payload_json 明文帧覆盖: {json_count}/{len(frames)}")
    ok = 0
    for _, c, _, _, d, _pj in frames:
        if d:
            p = generator.gen_payload(c, uid=generator.DEFAULT_UID, db=db)
            ok += 1 if p else 0
    print(f"generator 动态生成 dry-run: {ok} 成功")
