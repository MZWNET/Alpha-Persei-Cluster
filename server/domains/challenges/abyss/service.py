import json
import time
from pathlib import Path

from server.domains.inventory.service import InventoryService
from server.engine.core import Operation, OperationError, operation
from server.engine.lazy_timer import get_weekly_mon_5am_ts
from server.engine.middleware import DownFrame
from server.network.protocol.codec import encode

CFG = json.loads(
    (Path(__file__).resolve().parent / "data" / "abyss_cfg.json").read_text("utf-8")
)
STAGES_CFG = CFG["stages"]
EDITIONS = {}
for layer in CFG["abyss"].values():
    EDITIONS.setdefault(layer["activity_id"], []).append(layer)
for layers in EDITIONS.values():
    layers.sort(key=lambda layer: layer["level"])


def ensure_tables(db):
    db.execute("""CREATE TABLE IF NOT EXISTS abyss_stage_state (
        uid INTEGER NOT NULL, layer_id INTEGER NOT NULL, stage_id INTEGER NOT NULL,
        stage_kind INTEGER NOT NULL DEFAULT 1, is_completed INTEGER NOT NULL DEFAULT 0,
        score INTEGER NOT NULL DEFAULT 0, phase INTEGER NOT NULL DEFAULT 1,
        boss_hp_rate INTEGER NOT NULL DEFAULT 1000, hero_list_json TEXT NOT NULL DEFAULT '[]',
        update_ts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, layer_id, stage_id))""")


def _state(db, uid, now_ts=None):
    ensure_tables(db)
    now = int(time.time() if now_ts is None else now_ts)
    rows = db.query("SELECT * FROM abyss WHERE uid=? ORDER BY activity_id", (uid,))
    row = next((r for r in rows if r["activity_id"] in EDITIONS), None)
    if row is None:
        db.execute(
            "INSERT OR REPLACE INTO abyss (uid,activity_id,is_back,history_max_layer,layer_reset_time,stage_reset_time,last_version_max_unlock_layer,refresh_timestamp,update_ts) VALUES (?,230102,0,0,3,3,0,?,?)",
            (uid, get_weekly_mon_5am_ts(now) + 604800, now),
        )
        row = db.query(
            "SELECT * FROM abyss WHERE uid=? AND activity_id=230102", (uid,)
        )[0]
    if row["refresh_timestamp"] and now >= row["refresh_timestamp"]:
        db.execute(
            "UPDATE abyss SET layer_reset_time=3,stage_reset_time=3,refresh_timestamp=?,update_ts=? WHERE uid=? AND activity_id=?",
            (get_weekly_mon_5am_ts(now) + 604800, now, uid, row["activity_id"]),
        )
        row = dict(
            row,
            layer_reset_time=3,
            stage_reset_time=3,
            refresh_timestamp=get_weekly_mon_5am_ts(now) + 604800,
        )
    layers = EDITIONS[row["activity_id"]]
    if not db.query("SELECT 1 FROM abyss_stage_state WHERE uid=? LIMIT 1", (uid,)):
        legacy = db.query("SELECT * FROM abyss_layer_stage WHERE uid=?", (uid,))
        kinds = {
            (layer["level"], stage): kind
            for layer in layers
            for kind, stage, _ in layer["stage_list"]
        }
        for old in legacy:
            key = (old["layer_id"], old["stage_id"])
            if key in kinds:
                kind = kinds[key]
                boss_cleared = kind == 3 and old["is_completed"]
                phase = (
                    len(CFG["boss_hp"][str(old["stage_id"])]["boss_hp"])
                    if boss_cleared
                    else 1
                )
                db.execute(
                    "INSERT INTO abyss_stage_state (uid,layer_id,stage_id,stage_kind,is_completed,phase,boss_hp_rate,update_ts) VALUES (?,?,?,?,?,?,?,?)",
                    (
                        uid,
                        *key,
                        kind,
                        old["is_completed"],
                        phase,
                        0 if boss_cleared else 1000,
                        old["update_ts"] or 0,
                    ),
                )
    stages = {
        (r["layer_id"], r["stage_id"]): r
        for r in db.query("SELECT * FROM abyss_stage_state WHERE uid=?", (uid,))
    }
    return row, layers, stages


def _unlocked(layers, stages):
    cleared = 0
    for layer in layers:
        if not all(
            stages.get((layer["level"], stage), {}).get("is_completed")
            for _, stage, _ in layer["stage_list"]
        ):
            break
        cleared += 1
    return min(len(layers), cleared + 1)


def _find_stage(layers, stage_id):
    for layer in layers:
        for kind, stage, score in layer["stage_list"]:
            if stage == stage_id:
                return layer, kind, score
    raise OperationError(2, "invalid abyss stage")


def _packet_id(data, key):
    value = data.get(key)
    if type(value) is not int or value < 0:
        raise OperationError(2, "invalid abyss parameter")
    return value


def build_55001_payload(db, uid, now_ts=None):
    row, layers, stages = _state(db, uid, now_ts)
    result = []
    for layer in layers[: _unlocked(layers, stages)]:
        normal, bosses = [], []
        for kind, stage, _ in layer["stage_list"]:
            state = stages.get((layer["level"], stage), {})
            record = dict(
                stage_id=stage, is_completed=bool(state.get("is_completed", 0))
            )
            if kind == 3:
                record.update(
                    score=state.get("score", 0),
                    phase=state.get("phase", 1),
                    boss_hp_rate=state.get("boss_hp_rate", 1000),
                )
                bosses.append(record)
            else:
                normal.append(record)
        result.append(
            dict(
                layer_id=layer["level"],
                stage_info_list=normal,
                boss_stage_info_list=bosses,
            )
        )
    return dict(
        is_back=bool(row["is_back"]),
        history_max_layer=row["history_max_layer"],
        got_layer_reward_list=[
            r["reward_id"]
            for r in db.query(
                "SELECT reward_id FROM abyss_reward WHERE uid=? ORDER BY reward_id",
                (uid,),
            )
        ],
        layer_reset_time=row["layer_reset_time"],
        stage_reset_time=row["stage_reset_time"],
        layer_info_list=result,
        last_version_max_unlock_layer=row["last_version_max_unlock_layer"],
        refresh_timestamp=row["refresh_timestamp"],
        activity_id=row["activity_id"],
    )


def reserved(stage_type, dest):
    return int(stage_type) == 1003 or str(int(dest)) in STAGES_CFG


def validate(db, uid, session, after=False):
    if after:
        return
    _, layers, stages = _state(db, uid)
    try:
        layer, _, _ = _find_stage(layers, int(session["dest"]))
    except OperationError as exc:
        raise ValueError("invalid abyss stage") from exc
    if layer["level"] > _unlocked(layers, stages):
        raise ValueError("abyss layer locked")


def settle(ctx, uid, session, result, battle_info):
    row, layers, _ = _state(ctx.db, uid)
    layer, kind, base_score = _find_stage(layers, int(session["dest"]))
    if int(result) == 1:
        seconds = max(0, int((battle_info or {}).get("battle_time") or 0)) // 1000
        score = base_score + max(0, 12000 - seconds * 20) if kind == 3 else base_score
        phase = len(CFG["boss_hp"][str(session["dest"])]["boss_hp"]) if kind == 3 else 1
        now = int(time.time())
        ctx.db.execute(
            "INSERT OR REPLACE INTO abyss_stage_state (uid,layer_id,stage_id,stage_kind,is_completed,score,phase,boss_hp_rate,hero_list_json,update_ts) VALUES (?,?,?,?,1,?,?,?,?,?)",
            (
                uid,
                layer["level"],
                session["dest"],
                kind,
                score,
                phase,
                0 if kind == 3 else 1000,
                json.dumps(session.get("heroes", [])),
                now,
            ),
        )
        ctx.db.execute(
            "INSERT OR REPLACE INTO abyss_layer_stage (uid,layer_id,stage_id,is_completed,update_ts) VALUES (?,?,?,1,?)",
            (uid, layer["level"], session["dest"], now),
        )
        _, _, stages = _state(ctx.db, uid)
        if all(
            stages.get((layer["level"], stage), {}).get("is_completed")
            for _, stage, _ in layer["stage_list"]
        ):
            ctx.db.execute(
                "UPDATE abyss SET history_max_layer=MAX(history_max_layer,?),update_ts=? WHERE uid=? AND activity_id=?",
                (layer["level"], now, uid, row["activity_id"]),
            )
    return [DownFrame(55001, encode("sc_55001", build_55001_payload(ctx.db, uid)))]


class AbyssOperation(Operation):
    prepare_response_in_transaction = True

    def respond(self, result, data, ctx):
        frames = [DownFrame(self.sc, encode("sc_" + str(self.sc), {"result": 0}))]
        if self.cmd != 55020:
            payload = build_55001_payload(ctx.db, self.uid)
        if self.cmd in (55002, 55004):
            frames.append(
                DownFrame(
                    55009,
                    encode(
                        "sc_55009",
                        {
                            key: payload[key]
                            for key in ("layer_reset_time", "stage_reset_time")
                        },
                    ),
                )
            )
        if self.cmd != 55020:
            frames.append(DownFrame(55001, encode("sc_55001", payload)))
        if self.cmd == 55006:
            from server.engine.operations import _refresh_frames

            frames.extend(_refresh_frames(ctx, self.uid, strict=True))
        return frames


@operation
class AbyssResetLayerOp(AbyssOperation):
    cmd, sc = 55002, 55003

    def apply(self, data, ctx):
        row, layers, _ = _state(ctx.db, self.uid)
        layer = _packet_id(data, "layer")
        if not 1 <= layer <= len(layers) or row["layer_reset_time"] <= 0:
            raise OperationError(2, "invalid layer reset")
        ctx.db.execute(
            "UPDATE abyss SET layer_reset_time=layer_reset_time-1 WHERE uid=? AND activity_id=?",
            (self.uid, row["activity_id"]),
        )
        for table in ("abyss_stage_state", "abyss_layer_stage"):
            ctx.db.execute(
                f"DELETE FROM {table} WHERE uid=? AND layer_id>=?", (self.uid, layer)
            )


@operation
class AbyssResetStageOp(AbyssOperation):
    cmd, sc = 55004, 55005

    def apply(self, data, ctx):
        row, layers, stages = _state(ctx.db, self.uid)
        stage = _packet_id(data, "stage_id")
        layer, _, _ = _find_stage(layers, stage)
        state = stages.get((layer["level"], stage))
        if (
            row["stage_reset_time"] <= 0
            or not state
            or not (
                state["is_completed"]
                or state["score"]
                or state["phase"] != 1
                or state["boss_hp_rate"] != 1000
                or json.loads(state["hero_list_json"])
            )
        ):
            raise OperationError(2, "invalid stage reset")
        ctx.db.execute(
            "UPDATE abyss SET stage_reset_time=stage_reset_time-1 WHERE uid=? AND activity_id=?",
            (self.uid, row["activity_id"]),
        )
        ctx.db.execute(
            "UPDATE abyss_stage_state SET is_completed=0,score=0,phase=1,boss_hp_rate=1000,hero_list_json='[]' WHERE uid=? AND layer_id=? AND stage_id=?",
            (self.uid, layer["level"], stage),
        )
        ctx.db.execute(
            "DELETE FROM abyss_layer_stage WHERE uid=? AND layer_id=? AND stage_id=?",
            (self.uid, layer["level"], stage),
        )


@operation
class AbyssClaimLayerRewardOp(AbyssOperation):
    cmd, sc = 55006, 55007

    def apply(self, data, ctx):
        row, layers, _ = _state(ctx.db, self.uid)
        selected = data.get("layer_list") or []
        claimed = {
            r["reward_id"]
            for r in ctx.db.query(
                "SELECT reward_id FROM abyss_reward WHERE uid=?", (self.uid,)
            )
        }
        if (
            not selected
            or len(set(selected)) != len(selected)
            or any(
                not isinstance(layer, int)
                or not 1 <= layer <= min(row["history_max_layer"], len(layers))
                or layer in claimed
                for layer in selected
            )
        ):
            raise OperationError(2, "invalid abyss rewards")
        for layer in selected:
            ctx.db.execute(
                "INSERT INTO abyss_reward (uid,reward_id,update_ts) VALUES (?,?,?)",
                (self.uid, layer, int(time.time())),
            )
        InventoryService.grant_items(
            ctx,
            self.uid,
            [item for layer in selected for item in layers[layer - 1]["reward_list"]],
            source="abyss",
        )


@operation
class AbyssSaveStageProgressOp(AbyssOperation):
    cmd, sc = 55012, 55013

    def apply(self, data, ctx):
        _, layers, _ = _state(ctx.db, self.uid)
        stage = _packet_id(data, "stage_id")
        layer, kind, _ = _find_stage(layers, stage)
        if kind not in (1, 2):
            raise OperationError(2, "invalid abyss stage kind")
        if not data.get("is_save"):
            ctx.db.execute(
                "UPDATE abyss_stage_state SET is_completed=0,hero_list_json='[]' WHERE uid=? AND layer_id=? AND stage_id=?",
                (self.uid, layer["level"], stage),
            )
            ctx.db.execute(
                "DELETE FROM abyss_layer_stage WHERE uid=? AND layer_id=? AND stage_id=?",
                (self.uid, layer["level"], stage),
            )


@operation
class AbyssReadBackFlagOp(AbyssOperation):
    cmd, sc = 55020, 55021

    def apply(self, data, ctx):
        row, _, _ = _state(ctx.db, self.uid)
        ctx.db.execute(
            "UPDATE abyss SET is_back=0 WHERE uid=? AND activity_id=?",
            (self.uid, row["activity_id"]),
        )
