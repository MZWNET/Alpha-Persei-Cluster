import json
import time
from pathlib import Path

from server.engine.core import Operation, OperationError, operation
from server.engine.middleware import DownFrame
from server.network.protocol.codec import encode
from server.resource_delivery import versions

CFG = json.loads(
    (Path(__file__).resolve().parent / "data" / "mult_heart_demon_cfg.json").read_text()
)
EDITIONS = {
    int(a): demon for demon in CFG["demons"].values() for a in demon["activity_id"]
}
ALL_DEMON_STAGE_IDS = {
    str(stage)
    for demon in EDITIONS.values()
    for _, stages in demon["stage_id"]
    for stage in stages
}


def ensure_tables(db):
    db.execute("""CREATE TABLE IF NOT EXISTS mult_heart_demon_state (
        uid INTEGER NOT NULL, activity_id INTEGER NOT NULL, difficulty INTEGER NOT NULL,
        enter_flag INTEGER NOT NULL DEFAULT 0, hero_id_list_json TEXT NOT NULL DEFAULT '[]',
        hero_max_hp_json TEXT NOT NULL DEFAULT '{}', max_score INTEGER NOT NULL DEFAULT 0,
        update_ts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, activity_id, difficulty))""")
    db.execute("""CREATE TABLE IF NOT EXISTS mult_heart_demon_stage (
        uid INTEGER NOT NULL, activity_id INTEGER NOT NULL, difficulty INTEGER NOT NULL,
        stage_id INTEGER NOT NULL, challenge_state INTEGER NOT NULL DEFAULT 0,
        max_score INTEGER NOT NULL DEFAULT 0, least_injure_num INTEGER NOT NULL DEFAULT 0,
        least_hit_num INTEGER NOT NULL DEFAULT 0, hero_hp INTEGER NOT NULL DEFAULT 0,
        boss_hp INTEGER NOT NULL DEFAULT 1000, hero_id INTEGER NOT NULL DEFAULT 0,
        update_ts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, activity_id, difficulty, stage_id))""")


def stages_for(activity, difficulty):
    demon = EDITIONS.get(activity)
    stages = (
        next((s for d, s in demon["stage_id"] if d == difficulty), None)
        if demon
        else None
    )
    if stages is None or len(stages) != 3:
        raise OperationError(2, "未知心魔活动或难度")
    return stages


def resolve_stage(stage, activity=0):
    if activity:
        demon = EDITIONS.get(activity)
        if demon:
            for difficulty, stages in demon["stage_id"]:
                if stage in stages:
                    return activity, difficulty
        raise OperationError(2, "未知心魔关卡")
    for activity, demon in EDITIONS.items():
        for difficulty, stages in demon["stage_id"]:
            if stage in stages:
                return activity, difficulty
    raise OperationError(2, "未知心魔关卡")


def build_75017_payload(db, uid, res_version=None, edition_override=None):
    ensure_tables(db)
    edition = int(
        edition_override
        if edition_override is not None
        else versions.get_version_config(res_version).get(
            "heart_demon_activity_id", 4335001
        )
    )
    states = db.query(
        "SELECT * FROM mult_heart_demon_state WHERE uid=? AND activity_id=? ORDER BY difficulty",
        (uid, edition),
    )
    infos = []
    for state in states:
        rows = db.query(
            "SELECT * FROM mult_heart_demon_stage WHERE uid=? AND activity_id=? AND difficulty=?",
            (uid, edition, state["difficulty"]),
        )
        order = {
            stage: index
            for index, stage in enumerate(stages_for(edition, state["difficulty"]))
        }
        rows.sort(key=lambda row: order[row["stage_id"]])
        fields = (
            "stage_id",
            "challenge_state",
            "max_score",
            "least_injure_num",
            "least_hit_num",
            "hero_hp",
            "boss_hp",
            "hero_id",
        )
        infos.append(
            dict(
                difficulty=state["difficulty"],
                enter_flag=bool(state["enter_flag"]),
                hero_id_list=json.loads(state["hero_id_list_json"]),
                stage_info_list=[{key: row[key] for key in fields} for row in rows],
            )
        )
    return dict(
        open_edition=edition,
        challenge_stage=1,
        info_list=infos,
        max_score_list=[
            dict(difficulty=s["difficulty"], max_score=s["max_score"]) for s in states
        ],
    )


def snapshot(db, uid, activity):
    return DownFrame(
        75017,
        encode("sc_75017", build_75017_payload(db, uid, edition_override=activity)),
    )


class Mutation(Operation):
    prepare_response_in_transaction = True

    def respond(self, result, data, ctx):
        frames = [DownFrame(self.sc, encode(f"sc_{self.sc}", {"result": 0}))]
        if result:
            frames.append(snapshot(ctx.db, self.uid, result))
        return frames


@operation
class MultHeartDemonSaveTeamOp(Mutation):
    cmd, sc = 75020, 75021

    def apply(self, data, ctx):
        db, uid = ctx.db, self.uid
        activity, difficulty = (
            int(data.get("activity_id", 0)),
            int(data.get("difficulty", 0)),
        )
        stages = stages_for(activity, difficulty)
        heroes = data.get("hero_id_list", [])
        if (
            not isinstance(heroes, list)
            or not 1 <= len(heroes) <= 3
            or any(type(h) is not int or h < 0 for h in heroes)
        ):
            raise OperationError(2, "心魔队伍无效")
        chosen = [h for h in heroes if h]
        if (
            not chosen
            or len(chosen) != len(set(chosen))
            or (0 in heroes and len(heroes) != 3)
        ):
            raise OperationError(2, "心魔队伍无效")
        owned = {r["id"] for r in db.query("SELECT id FROM hero WHERE uid=?", (uid,))}
        if not set(chosen) <= owned | set(EDITIONS[activity].get("trial_hero", [])):
            raise OperationError(2, "心魔角色未拥有")
        hp = {
            int(h["hero_id"]): int(h["hero_max_hp"])
            for h in data.get("hero_max_hp", [])
        }
        if any(k not in chosen or v < 0 for k, v in hp.items()):
            raise OperationError(2, "心魔角色血量无效")
        ensure_tables(db)
        now = int(time.time())
        db.execute(
            "INSERT INTO mult_heart_demon_state(uid,activity_id,difficulty,enter_flag,hero_id_list_json,hero_max_hp_json,update_ts) VALUES(?,?,?,1,?,?,?) ON CONFLICT(uid,activity_id,difficulty) DO UPDATE SET enter_flag=1,hero_id_list_json=excluded.hero_id_list_json,hero_max_hp_json=excluded.hero_max_hp_json,update_ts=excluded.update_ts",
            (uid, activity, difficulty, json.dumps(heroes), json.dumps(hp), now),
        )
        for index, stage in enumerate(stages):
            hero = heroes[index] if index < len(heroes) else 0
            db.execute(
                "INSERT INTO mult_heart_demon_stage(uid,activity_id,difficulty,stage_id,hero_id,hero_hp,update_ts) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid,activity_id,difficulty,stage_id) DO UPDATE SET hero_id=excluded.hero_id,hero_hp=excluded.hero_hp,update_ts=excluded.update_ts",
                (
                    uid,
                    activity,
                    difficulty,
                    stage,
                    hero,
                    hp.get(hero, 10000) if hero else 0,
                    now,
                ),
            )
        return activity


@operation
class MultHeartDemonSaveBattleOp(Mutation):
    cmd, sc = 75022, 75023

    def apply(self, data, ctx):
        activity, stage = int(data.get("activity_id", 0)), int(data.get("stage_id", 0))
        if activity not in EDITIONS:
            raise OperationError(2, "未知心魔活动")
        _, difficulty = resolve_stage(stage, activity)
        ensure_tables(ctx.db)
        ctx.db.execute(
            "INSERT INTO mult_heart_demon_state(uid,activity_id,difficulty,enter_flag,update_ts) VALUES(?,?,?,1,?) ON CONFLICT(uid,activity_id,difficulty) DO UPDATE SET enter_flag=1,update_ts=excluded.update_ts",
            (self.uid, activity, difficulty, int(time.time())),
        )
        ctx.db.execute(
            "INSERT OR IGNORE INTO mult_heart_demon_stage(uid,activity_id,difficulty,stage_id) VALUES(?,?,?,?)",
            (self.uid, activity, difficulty, stage),
        )
        return activity


@operation
class MultHeartDemonResetOp(Mutation):
    cmd, sc = 75026, 75027

    def apply(self, data, ctx):
        activity, difficulty = (
            int(data.get("activity_id", 0)),
            int(data.get("difficulty", 0)),
        )
        stages_for(activity, difficulty)
        ensure_tables(ctx.db)
        args = (self.uid, activity, difficulty)
        ctx.db.execute(
            "UPDATE mult_heart_demon_state SET enter_flag=0,hero_id_list_json='[]',hero_max_hp_json='{}',update_ts=? WHERE uid=? AND activity_id=? AND difficulty=?",
            (int(time.time()), *args),
        )
        ctx.db.execute(
            "UPDATE mult_heart_demon_stage SET challenge_state=0,boss_hp=1000,hero_hp=0,hero_id=0,update_ts=? WHERE uid=? AND activity_id=? AND difficulty=?",
            (int(time.time()), *args),
        )
        return activity


@operation
class MultHeartDemonSyncBossHpOp(Mutation):
    cmd, sc = 75028, 75029

    def apply(self, data, ctx):
        stage = int(data.get("stage_id", 0))
        hp = max(0, int(data.get("boss_hp_rate", 0)))
        ensure_tables(ctx.db)
        rows = ctx.db.query(
            "SELECT s.activity_id,s.difficulty FROM mult_heart_demon_stage s JOIN mult_heart_demon_state r ON r.uid=s.uid AND r.activity_id=s.activity_id AND r.difficulty=s.difficulty WHERE s.uid=? AND s.stage_id=? AND r.enter_flag=1",
            (self.uid, stage),
        )
        if len(rows) != 1:
            raise OperationError(2, "心魔关卡未开始")
        ctx.db.execute(
            "UPDATE mult_heart_demon_stage SET boss_hp=?,update_ts=? WHERE uid=? AND activity_id=? AND difficulty=? AND stage_id=?",
            (
                hp,
                int(time.time()),
                self.uid,
                rows[0]["activity_id"],
                rows[0]["difficulty"],
                stage,
            ),
        )


def reserved(stage_type, dest):
    return int(stage_type) == 82 or str(int(dest)) in ALL_DEMON_STAGE_IDS


def validate(db, uid, session, after=False):
    resolve_stage(int(session["dest"]))


def settle(ctx, uid, session, result, battle_info):
    stage = int(session["dest"])
    activity = int(session.get("activity_id") or 0)
    if activity not in EDITIONS or not any(
        stage in stages for _, stages in EDITIONS[activity]["stage_id"]
    ):
        activity = 0
    activity, difficulty = resolve_stage(stage, activity)
    ensure_tables(ctx.db)
    frames = []
    if int(result) == 1:
        seconds = max(0, int(battle_info.get("battle_time", 0)) // 1000)
        hits = max(0, int(battle_info.get("total_hitted_num", 0)))
        score = max(100000, 2000000 - seconds * 5000 - hits * 10000 + 300000)
        now = int(time.time())
        ctx.db.execute(
            "INSERT INTO mult_heart_demon_state(uid,activity_id,difficulty,update_ts) VALUES(?,?,?,?) ON CONFLICT(uid,activity_id,difficulty) DO NOTHING",
            (uid, activity, difficulty, now),
        )
        ctx.db.execute(
            "INSERT INTO mult_heart_demon_stage(uid,activity_id,difficulty,stage_id,challenge_state,max_score,boss_hp,update_ts) VALUES(?,?,?,?,1,?,0,?) ON CONFLICT(uid,activity_id,difficulty,stage_id) DO UPDATE SET challenge_state=1,max_score=max(max_score,excluded.max_score),boss_hp=0,update_ts=excluded.update_ts",
            (uid, activity, difficulty, stage, score, now),
        )
        ctx.db.execute(
            "UPDATE mult_heart_demon_state SET max_score=max(max_score,(SELECT coalesce(sum(max_score),0) FROM mult_heart_demon_stage WHERE uid=? AND activity_id=? AND difficulty=? AND challenge_state=1)),update_ts=? WHERE uid=? AND activity_id=? AND difficulty=?",
            (uid, activity, difficulty, now, uid, activity, difficulty),
        )
        frames.append(DownFrame(75025, encode("sc_75025", {"score": score})))
    frames.append(snapshot(ctx.db, uid, activity))
    return frames
