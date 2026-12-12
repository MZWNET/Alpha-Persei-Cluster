"""Experimental login omission, scoped to the owner of a new_player_v1 save."""

import json
from pathlib import Path

from server.domains.new_player.service import enabled
from server.engine.event_bus import Events, bus

# These packets establish the login barrier and the basic account caches.
PROTECTED = frozenset(
    (
        10201,
        10043,
        10503,
        10600,
        12001,
        12009,
        12011,
        12111,
        13009,
        14009,
        15009,
        17009,
        24009,
        24029,
        24061,
        28001,
        32009,
        46011,
        47001,
        47003,
        59011,
        11001,
        20007,
        20009,
        52001,
        19029,
    )
)
CONFIG_PATH = Path(__file__).resolve().parent / "data" / "new_player_login_policy.json"


class LoginPolicy:
    def __init__(self, db, uid, *, settings=None):
        self.omitted = {}
        self.empty_omissions = {}
        self.mode = "legacy"
        self._groups = {}
        self._included = set()
        if not enabled(db, uid):
            return
        # Read once per login, so an A/B switch needs no save reset or restart.
        data = (
            settings
            if settings is not None
            else json.loads(CONFIG_PATH.read_text("utf-8"))
        )
        self.mode = data["mode"]
        if self.mode not in ("unlocked", "full_initial"):
            raise ValueError(
                "new_player_login_policy.mode must be unlocked or full_initial"
            )
        groups = data["groups"]
        included = set(data.get("include_groups", []))
        if included - groups.keys():
            raise ValueError(
                "Unknown login include_groups: " + str(sorted(included - groups.keys()))
            )
        assigned = set()
        for name, group in groups.items():
            commands = group["commands"]
            if not commands or any(
                type(cmd) is not int or cmd <= 0 for cmd in commands
            ):
                raise ValueError("Invalid login commands: " + name)
            if assigned.intersection(commands) or PROTECTED.intersection(commands):
                raise ValueError("Duplicate or protected login commands: " + name)
            assigned.update(commands)
        self._groups = groups
        self._included = included
        # Boss data is scoped to membership, not the existence of an unscoped
        # guild_boss catalogue row inherited from the source database.
        # A successful empty 33001 makes GuildAction index ClubBossCfg[0].
        if not db.query("SELECT 1 FROM club WHERE uid=? AND club_id>0 LIMIT 1", (uid,)):
            self.omitted[33001] = ("guild_boss", "not_in_club")
        if self.mode == "full_initial":
            return
        level = int(db.get("users", uid)["level"])
        cleared = _cleared_stages(db, uid)
        for name, group in groups.items():
            if name in included:
                continue
            reason = self.lock_reason(group, level, cleared)
            if reason:
                for cmd in group["commands"]:
                    self.omitted[cmd] = (name, reason)

    @staticmethod
    def lock_reason(group, level, cleared):
        if group.get("system_hide") == 1:
            return "client_system_hide"
        # Matches JumpTools.IsConditionLocked: conditions are AND; battle
        # alternatives within one condition are OR. Unknown conditions keep
        # the packet, rather than guessing that a system is locked.
        for condition in group["open_condition"]:
            kind = condition[0]
            if kind == 0:
                return "client_lock"
            if kind == 1 and level < condition[1]:
                return "level<" + str(condition[1])
            if kind == 2 and not cleared.intersection(condition[1:]):
                return "stage=" + ("/".join(map(str, condition[1:])))
        return None

    def allows(self, cmd):
        return cmd not in self.omitted

    def manages_unlock(self, group_name):
        return (
            self.mode == "unlocked"
            and group_name in self._groups
            and group_name not in self._included
        )

    def newly_unlocked_groups(
        self, *, old_level, new_level, cleared_before, cleared_after
    ):
        if self.mode != "unlocked":
            return []
        return [
            name
            for name, group in self._groups.items()
            if name not in self._included
            and self.lock_reason(group, old_level, cleared_before) is not None
            and self.lock_reason(group, new_level, cleared_after) is None
        ]

    def allows_empty_default(self, cmd, data):
        """Only called when no account-state generator exists for a packet.

        A synthetic zero activity/template is not an empty activity snapshot:
        client consumers use those identifiers directly as configuration keys.
        """
        if self.mode != "unlocked":
            return True
        zero_keys = [
            key
            for key in ("activity_id", "template_id")
            if key in data and data[key] == 0
        ]
        if not zero_keys:
            return True
        if cmd in PROTECTED:
            raise RuntimeError(f"sc_{cmd} required login state has no valid identity")
        self.empty_omissions[cmd] = zero_keys
        return False

    def report(self, log):
        if self.mode == "legacy":
            return
        groups = {}
        for cmd, (name, reason) in self.omitted.items():
            groups.setdefault((name, reason), []).append(cmd)
        log(f"[login-policy] mode={self.mode}; omitted_groups={len(groups)}", "INFO")
        for (name, reason), commands in groups.items():
            log(
                f"[login-policy] omit {name} ({reason}): "
                + ",".join(map(str, commands)),
                "INFO",
            )


_OPTIONAL_SPECIAL_CMDS = frozenset((89013, 89025, 89431, 89801))


def _cleared_stages(db, uid):
    return {
        int(row["id"])
        for row in db.query(
            "SELECT id FROM chapter WHERE uid=? AND clear_times>0", (uid,)
        )
    }


def _make_frame(cmd, payload, action):
    from server.engine.middleware import DownFrame

    if not isinstance(payload, (bytes, bytearray, memoryview)):
        raise ValueError(f"sc_{cmd} {action}失败")
    return DownFrame(cmd, bytes(payload))


def build_unlock_frames(ctx, uid, group_names, *, policy=None, now_ts=None):
    if not group_names:
        return []
    import time
    from types import SimpleNamespace

    import server.domains.challenges.weekly as weekly
    import server.domains.new_player.service as new_player_service
    import server.engine.generator as generator
    import server.network.protocol.codec as codec
    import server.resource_delivery.versions as versions
    from server.domains.gacha.skin_draw import login_packets as skin_login_packets
    from server.domains.polyhedron.flow import cold_settlement

    db = ctx.db
    now = int(time.time() if now_ts is None else now_ts)
    version = getattr(ctx, "resource_version", None) or getattr(
        ctx, "res_version", None
    )
    encoder = getattr(ctx, "codec_encode", None) or codec.encode
    gen = getattr(ctx, "generator", None) or generator
    suppressed = set(versions.get_version_config(version).get("suppressed_cmds", ()))
    if policy is None:
        policy = LoginPolicy(db, uid)

    frames = []
    for name in group_names:
        if name == "boss":
            overview, normal, advance = weekly.get_boss_challenge_data(
                uid, db, strict=True, now_ts=now
            )
            # 45001 refreshes both client lists, so overview and advance go first
            for cmd, body in ((45201, overview), (45101, advance), (45001, normal)):
                frames.append(_make_frame(cmd, encoder(f"sc_{cmd}", body), "编码"))
        elif name == "polyhedron":
            # 11003 must precede 18001 so ActivityData has the open window before InitPolyhedronGameData runs
            frames.append(
                _make_frame(
                    11003,
                    encoder(
                        "sc_11003",
                        {
                            "activity": weekly.get_polyhedron_activity(
                                version, now_ts=now
                            )
                        },
                    ),
                    "编码",
                )
            )
            frames.append(
                _make_frame(
                    18001,
                    encoder(
                        "sc_18001",
                        weekly.get_polyhedron_data(
                            uid, db, res_version=version, now_ts=now
                        ),
                    ),
                    "编码",
                )
            )
            frames.extend(
                cold_settlement(SimpleNamespace(db=db, codec_encode=encoder), uid)
            )
        elif name == "skin_draw":
            for cmd, body in skin_login_packets(db, uid, version):
                frames.append(_make_frame(cmd, encoder(f"sc_{cmd}", body), "编码"))
        elif name == "hero_trial":
            root = new_player_service.config()["hero_trial_initial"]["activity_id"]
            activities = gen.get_activity_list(db, uid, version, now_ts=now)
            if any(
                row["activity_id"] == root
                and row.get("state") == 1
                and row.get("start_time", 0) <= now < row.get("stop_time", 0)
                for row in activities
            ):
                frames.append(
                    _make_frame(
                        11035,
                        encoder(
                            "sc_11035",
                            new_player_service.hero_trial_progress(db, uid),
                        ),
                        "编码",
                    )
                )
        else:
            for cmd in policy._groups[name]["commands"]:
                if cmd in suppressed:
                    continue
                payload = gen.gen_payload(
                    cmd,
                    uid=uid,
                    db=db,
                    res_version=version,
                    now_ts=now,
                    special_now=now,
                )
                if payload is None and cmd in _OPTIONAL_SPECIAL_CMDS:
                    continue
                frames.append(_make_frame(cmd, payload, "生成"))
    return frames


def _can_push_frames(ctx, uid):
    return bool(
        uid
        and getattr(ctx, "db", None) is not None
        and not getattr(ctx, "is_login_settlement", False)
        and (
            callable(getattr(ctx, "append_frame", None))
            or isinstance(getattr(ctx, "pending_frames", None), list)
        )
    )


def _append_frame(ctx, frame):
    append = getattr(ctx, "append_frame", None)
    if callable(append):
        append(frame)
    else:
        ctx.pending_frames.append(frame)


def _push_unlocked_groups(ctx, uid, policy, group_names):
    if not group_names:
        return
    from server.engine.operation_notifications import (
        checkpoint_notifications,
        restore_notifications,
    )
    from server.storage.account_db import savepoint_transaction

    checkpoint = checkpoint_notifications(ctx)
    try:
        with savepoint_transaction(ctx.db):
            frames = build_unlock_frames(ctx, uid, group_names, policy=policy)
            for frame in frames:
                _append_frame(ctx, frame)
    except BaseException:
        restore_notifications(ctx, checkpoint)
        raise


@bus.subscribe(Events.PLAYER_LEVEL_UP)
def on_player_level_up(ctx, uid, old_lv=1, new_lv=1, **kwargs):
    old_level = int(old_lv or 0)
    new_level = int(new_lv or 0)
    if new_level <= old_level or not _can_push_frames(ctx, uid):
        return
    policy = LoginPolicy(ctx.db, uid)
    if policy.mode != "unlocked":
        return
    cleared = _cleared_stages(ctx.db, uid)
    groups = policy.newly_unlocked_groups(
        old_level=old_level,
        new_level=new_level,
        cleared_before=cleared,
        cleared_after=cleared,
    )
    _push_unlocked_groups(ctx, uid, policy, groups)


@bus.subscribe(Events.STAGE_FIRST_CLEAR)
def on_stage_first_clear(ctx, uid, stage_id=0, **kwargs):
    sid = int(stage_id or 0)
    if sid <= 0 or not _can_push_frames(ctx, uid):
        return
    policy = LoginPolicy(ctx.db, uid)
    if policy.mode != "unlocked":
        return
    user = ctx.db.get("users", uid)
    if not user:
        return
    level = int(user["level"])
    cleared = _cleared_stages(ctx.db, uid)
    groups = policy.newly_unlocked_groups(
        old_level=level,
        new_level=level,
        cleared_before=cleared - {sid},
        cleared_after=cleared | {sid},
    )
    _push_unlocked_groups(ctx, uid, policy, groups)
