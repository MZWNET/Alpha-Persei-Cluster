import json
import time
from pathlib import Path

from server.domains.inventory.service import InventoryService
from server.engine.core import Operation, OperationError, operation
from server.engine.lazy_timer import get_weekly_mon_5am_ts
from server.engine.middleware import DownFrame
from server.network.protocol.codec import encode

CFG = json.loads(
    (Path(__file__).resolve().parent / "data" / "equip_explore_cfg.json").read_text(
        "utf-8"
    )
)
MAPS = CFG["maps"]
STAGES_CFG = CFG["stages"]
BUFFS = sorted(int(k) for k, v in CFG["items"].items() if v["item_type"] == 1)
BATTLE_STAGES = sorted(int(k) for k in STAGES_CFG if int(k) not in (2051001, 2051002))
JSON_FIELDS = (
    "progress",
    "choice_buff",
    "choice_stage",
    "buff_list",
    "receive_list",
    "ai_chip_list",
    "hero_status",
)


def ensure_tables(db):
    db.execute("""CREATE TABLE IF NOT EXISTS equip_breakthrough_state (
        uid INTEGER PRIMARY KEY,
        difficulty INTEGER NOT NULL DEFAULT 0,
        map_id INTEGER NOT NULL DEFAULT 1,
        progress_json TEXT NOT NULL DEFAULT '[]',
        choice_buff_json TEXT NOT NULL DEFAULT '[]',
        choice_stage_json TEXT NOT NULL DEFAULT '[]',
        total_points INTEGER NOT NULL DEFAULT 0,
        buff_list_json TEXT NOT NULL DEFAULT '[]',
        receive_list_json TEXT NOT NULL DEFAULT '[]',
        ai_chip_list_json TEXT NOT NULL DEFAULT '[]',
        hero_status_json TEXT NOT NULL DEFAULT '[]',
        cooperate_unique_skill INTEGER NOT NULL DEFAULT 0,
        refresh_ts INTEGER NOT NULL DEFAULT 0,
        update_ts INTEGER NOT NULL DEFAULT 0
    )""")


def save(db, uid, state):
    state["update_ts"] = max(int(time.time()), state["update_ts"] + 1)
    columns = (
        "difficulty",
        "map_id",
        *[f"{k}_json" for k in JSON_FIELDS],
        "total_points",
        "cooperate_unique_skill",
        "refresh_ts",
        "update_ts",
    )
    values = [
        json.dumps(state[k[:-5]], separators=(",", ":"))
        if k.endswith("_json")
        else state[k]
        for k in columns
    ]
    db.execute(
        f"UPDATE equip_breakthrough_state SET {','.join(k + '=?' for k in columns)} WHERE uid=?",
        (*values, uid),
    )


def has_progress(db, uid) -> bool:
    ensure_tables(db)
    return bool(
        db.query(
            "SELECT 1 FROM equip_breakthrough_state WHERE uid=? AND (difficulty > 0 OR total_points > 0 OR receive_list_json != '[]') LIMIT 1",
            (uid,),
        )
    )


def read(db, uid, now_ts=None):
    ensure_tables(db)
    db.execute("INSERT OR IGNORE INTO equip_breakthrough_state(uid) VALUES(?)", (uid,))
    state = dict(
        db.query("SELECT * FROM equip_breakthrough_state WHERE uid=?", (uid,))[0]
    )
    for key in JSON_FIELDS:
        state[key] = json.loads(state.pop(f"{key}_json"))
    now = int(time.time()) if now_ts is None else int(now_ts)
    if not state["refresh_ts"] or now >= state["refresh_ts"]:
        if state["refresh_ts"]:
            state.update(
                difficulty=0,
                progress=[],
                choice_buff=[],
                choice_stage=[],
                total_points=0,
                buff_list=[],
                receive_list=[],
                hero_status=[],
            )
        state["refresh_ts"] = get_weekly_mon_5am_ts(now) + 7 * 86400
        save(db, uid, state)
    return state


def initialize(state):
    state.update(
        progress=[], buff_list=[], hero_status=[], choice_buff=[], choice_stage=[]
    )
    if not state["difficulty"]:
        return
    for node in MAPS.values():
        if node["map_id"] != state["map_id"]:
            continue
        seed = node["map_id"] * 100000 + node["id"]
        kind = node["stage_type"]
        stage = (
            BATTLE_STAGES[seed % len(BATTLE_STAGES)]
            if kind in (1, 2, 3)
            else {4: 2051001, 5: 2051002}[kind]
        )
        state["choice_stage"].append(dict(id=node["id"], stage=stage))
        if kind == 4:
            state["choice_buff"].append(
                dict(
                    id=node["id"],
                    buff_id=[BUFFS[(seed + i) % len(BUFFS)] for i in range(3)],
                )
            )


def assignments(state):
    col = max((MAPS[str(i)]["col"] for i in state["progress"]), default=0)
    return [
        dict(
            id=t["id"],
            now_progress=col if t["condition"] == 1 else state["total_points"],
            total_progress=t["need"],
        )
        for t in CFG["tasks"].values()
    ]


def build_35001_payload(db, uid, now_ts=None):
    state = read(db, uid, now_ts)
    return dict(
        unlock_difficulty=[1, 2],
        difficulty=state["difficulty"],
        global_affix=[],
        receive_list=state["receive_list"],
        refresh_timestamp=state["refresh_ts"],
        ai_chip_list=state["ai_chip_list"],
    )


def build_35003_payload(db, uid, now_ts=None):
    state = read(db, uid, now_ts)
    return dict(
        map_id=state["map_id"],
        progress_id_list=state["progress"],
        choice_buff_list=state["choice_buff"],
        choice_stage_list=state["choice_stage"],
        total_points=state["total_points"],
        buff_list=state["buff_list"],
        assignment_list=assignments(state),
        hero_status=state["hero_status"],
        cooperate_unique_skill=state["cooperate_unique_skill"],
    )


def frame(cmd, payload):
    return DownFrame(cmd, bytes(encode(f"sc_{cmd}", payload)))


def require(condition, message):
    if not condition:
        raise OperationError(2, message)


def reachable(state):
    if state["progress"]:
        return MAPS[str(state["progress"][-1])]["next_id_list"]
    return [
        v["id"]
        for v in MAPS.values()
        if v["map_id"] == state["map_id"] and v["col"] == 1
    ]


def complete_node(state, node):
    state["progress"].append(node["id"])
    points = CFG["points"][str(node["stage_type"])]["stage_point"]
    if points:
        state["total_points"] += points[node["col"] - 1]


def heal(state, amount):
    for hero in state["hero_status"]:
        if hero["health_rate"] > 0:
            hero["health_rate"] = min(100, hero["health_rate"] + amount)


class ExploreOperation(Operation):
    prepare_response_in_transaction = True

    def apply(self, data, ctx):
        state = read(ctx.db, self.uid)
        result = {"result": 0}
        if self.cmd == 35100:
            difficulty = data.get("difficulty")
            require(
                type(difficulty) is int and difficulty in (1, 2), "Invalid difficulty"
            )
            state.update(difficulty=difficulty, map_id=difficulty)
            initialize(state)
        elif self.cmd == 35102:
            initialize(state)
        elif self.cmd in (35104, 35106):
            node_id = data.get("id")
            require(
                state["difficulty"] > 0
                and type(node_id) is int
                and node_id in reachable(state),
                "Node is not reachable",
            )
            node = MAPS[str(node_id)]
            require(
                node["stage_type"] == (4 if self.cmd == 35104 else 5),
                "Invalid node type",
            )
            if self.cmd == 35104:
                buff = data.get("buff_id")
                choices = next(
                    v["buff_id"] for v in state["choice_buff"] if v["id"] == node_id
                )
                require(type(buff) is int and buff in choices, "Invalid buff")
                state["buff_list"].append(buff)
            complete_node(state, node)
            heal(state, 10 if self.cmd == 35104 else 30)
        elif self.cmd == 35108:
            ids = data.get("id_list")
            require(
                isinstance(ids, list)
                and ids
                and all(type(i) is int and 1 <= i <= 6 for i in ids)
                and len(set(ids)) == len(ids),
                "Invalid task list",
            )
            tasks = {v["id"]: v for v in assignments(state)}
            require(
                all(
                    i not in state["receive_list"]
                    and tasks[i]["now_progress"] >= tasks[i]["total_progress"]
                    for i in ids
                ),
                "Task is not claimable",
            )
            rewards = [
                item
                for i in ids
                for item in CFG["difficulty"][str(state["difficulty"] or 1)][
                    "reward_list"
                ][i - 1]
            ]
            InventoryService.grant_items(ctx, self.uid, rewards, source="equip_explore")
            state["receive_list"].extend(ids)
            result["reward_list"] = [dict(id=i, num=n) for i, n in rewards]
        else:
            skill = data.get("id")
            require(type(skill) is int and 0 <= skill <= 2147483647, "Invalid skill")
            state["cooperate_unique_skill"] = skill
        save(ctx.db, self.uid, state)
        return result

    def respond(self, result, data, ctx):
        frames = [frame(self.sc, result)]
        if self.cmd in (35100, 35102, 35108):
            frames.append(frame(35001, build_35001_payload(ctx.db, self.uid)))
        if self.cmd != 35108:
            frames.append(frame(35003, build_35003_payload(ctx.db, self.uid)))
        else:
            from server.engine.operations import _refresh_frames

            frames.extend(_refresh_frames(ctx, self.uid, strict=True))
        return frames


@operation
class EquipExploreSelectDifficultyOp(ExploreOperation):
    cmd, sc = 35100, 35101


@operation
class EquipExploreResetMapOp(ExploreOperation):
    cmd, sc = 35102, 35103


@operation
class EquipExploreChooseBuffOp(ExploreOperation):
    cmd, sc = 35104, 35105


@operation
class EquipExploreChooseHealOp(ExploreOperation):
    cmd, sc = 35106, 35107


@operation
class EquipExploreClaimRewardOp(ExploreOperation):
    cmd, sc = 35108, 35109


@operation
class EquipExploreSaveComboSkillOp(ExploreOperation):
    cmd, sc = 35110, 35111


def reserved(stage_type, dest):
    return int(stage_type) == 40 or str(int(dest)) in STAGES_CFG


def validate(db, uid, session, after=False):
    state = read(db, uid)
    require(state["difficulty"] > 0, "No active exploration")
    if after:
        require(
            session.get("equip_explore_update_ts") == state["update_ts"],
            "Exploration run changed",
        )
        return state
    dest = session.get("dest")
    choices = {v["id"]: v["stage"] for v in state["choice_stage"]}
    matches = [
        i
        for i in reachable(state)
        if MAPS[str(i)]["stage_type"] in (1, 2, 3) and choices[i] == dest
    ]
    require(bool(matches), "Battle node is not reachable")
    node_id = session.get("node_id") or None
    if node_id is not None:
        require(node_id in matches, "Battle node does not match")
    return state


def settle(ctx, uid, session, result, battle_info):
    state = validate(ctx.db, uid, session)
    if int(result) == 1:
        choices = {v["id"]: v["stage"] for v in state["choice_stage"]}
        matches = [
            i
            for i in reachable(state)
            if MAPS[str(i)]["stage_type"] in (1, 2, 3) and choices[i] == session["dest"]
        ]
        node = MAPS[str(session.get("node_id") or matches[0])]
        complete_node(state, node)
        known = {hero["hero_id"] for hero in state["hero_status"]}
        for hero in session.get("heroes", []):
            hero_id = hero["hero_id"] if isinstance(hero, dict) else hero
            if hero_id not in known:
                state["hero_status"].append(dict(hero_id=hero_id, health_rate=100))
                known.add(hero_id)
        save(ctx.db, uid, state)
    session["equip_explore_update_ts"] = state["update_ts"]
    frames = [frame(35003, build_35003_payload(ctx.db, uid))]
    if int(result) == 1:
        frames.insert(0, frame(35001, build_35001_payload(ctx.db, uid)))
    return frames
