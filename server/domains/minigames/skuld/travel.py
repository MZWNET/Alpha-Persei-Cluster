"""Chapter 12 Skuld travel state, operations, and daily reset recovery"""

import json
import time
from pathlib import Path

from server.domains.minigames.hodur.service import require
from server.engine.core import Operation, operation
from server.engine.event_bus import Events, bus

CFG = json.loads(
    (Path(__file__).resolve().parent / "data" / "skuld_travel_contract.json").read_text(
        "utf-8"
    )
)
SKULD_TRAVEL_KEY = ("skuld_travel", "state")
# 1=回忆, 2=好奇, 3=心情, 4=认知; client maps trust->心情 and mood->认知
ATTRIB_KEYS = ("memory", "favorite", "trust", "mood")
ATTRIB_MAX = tuple(int(v) for v in CFG["attrib_max"])
UNLOCK_STAGE = int(CFG["unlock_stage"])
NEW_ENDING_UNLOCK_STAGE = int(CFG["new_ending_unlock_stage"])
STORIES = {int(k): v for k, v in CFG["stories"].items()}
ENDINGS = {int(k): v for k, v in CFG["endings"].items()}
TASKS = {int(k): v for k, v in CFG["tasks"].items()}
TASK_LEDGER_KIND = "skuld_travel_task"


def _valid_ids(values, valid):
    if not isinstance(values, list):
        return []
    return sorted({v for v in values if type(v) is int and v in valid})


def empty_state():
    return {
        "memory": 0,
        "favorite": 0,
        "trust": 0,
        "mood": 0,
        "travel_state": 0,
        "plot_id": 0,
        "plot_list": [],
        "complete_ending": [],
        "complete_task": [],
    }


def apply_story_reward(state, plot_id):
    for idx, delta in STORIES[plot_id]["attrib_reward"]:
        pos = idx - 1
        key = ATTRIB_KEYS[pos]
        state[key] = min(ATTRIB_MAX[pos], state[key] + int(delta))
    if plot_id not in state["plot_list"]:
        state["plot_list"] = sorted(set(state["plot_list"]) | {plot_id})


def sanitize_state(raw, *, settle_active=False):
    state = empty_state()
    if not isinstance(raw, dict):
        return state
    for pos, key in enumerate(ATTRIB_KEYS):
        val = raw.get(key)
        if type(val) is int and val >= 0:
            state[key] = min(ATTRIB_MAX[pos], val)
    state["plot_list"] = _valid_ids(raw.get("plot_list"), STORIES)
    state["complete_ending"] = _valid_ids(raw.get("complete_ending"), ENDINGS)
    state["complete_task"] = _valid_ids(raw.get("complete_task"), TASKS)
    travel_state = raw.get("travel_state")
    plot_id = raw.get("plot_id")
    if travel_state in (1, 2) and type(plot_id) is int and plot_id in STORIES:
        state["travel_state"] = travel_state
        state["plot_id"] = plot_id
    if settle_active and state["travel_state"] == 1:
        apply_story_reward(state, state["plot_id"])
        state["travel_state"] = 2
    return state


def _load_row(db, uid):
    row = db.get("ops_common", uid, "AND kind=? AND item_id=?", SKULD_TRAVEL_KEY)
    if not row:
        return None
    try:
        value = json.loads(row.get("value_json") or "")
    except (ValueError, TypeError):
        return None
    return value if isinstance(value, dict) else None


def save(db, uid, state):
    db.upsert(
        "ops_common",
        uid,
        {
            "kind": SKULD_TRAVEL_KEY[0],
            "item_id": SKULD_TRAVEL_KEY[1],
            "value_json": json.dumps(state),
        },
        keys=("uid", "kind", "item_id"),
    )


def settle(db, uid):
    raw = _load_row(db, uid)
    if raw is None:
        return None, False
    state = sanitize_state(raw, settle_active=False)
    if state["travel_state"] != 1:
        return state, False
    settled = sanitize_state(state, settle_active=True)
    save(db, uid, settled)
    return settled, True


def read(db, uid):
    state, _ = settle(db, uid)
    return state if state is not None else empty_state()


def seed_all_clear(db, uid):
    existing = read(db, uid)
    state = empty_state()
    for pos, key in enumerate(ATTRIB_KEYS):
        state[key] = ATTRIB_MAX[pos]
    state["plot_list"] = sorted(STORIES)
    state["complete_ending"] = sorted(ENDINGS)
    state["complete_task"] = existing["complete_task"]
    save(db, uid, state)
    return state


def reset_progress(db, uid):
    db.execute(
        "DELETE FROM ops_common WHERE uid=? AND kind=? AND item_id=?",
        (uid, *SKULD_TRAVEL_KEY),
    )


@bus.subscribe(Events.DAILY_RESET_5AM)
def on_daily_reset_5am(ctx, uid, cycle_start_ts=0, now_ts=None, **kwargs):
    if not uid or getattr(ctx, "db", None) is None:
        return
    state, settled = settle(ctx.db, uid)
    if settled and hasattr(ctx, "append_frame") and getattr(ctx, "codec_encode", None):
        from server.engine.middleware import DownFrame

        packet = ctx.codec_encode("sc_24019", state)
        require(
            isinstance(packet, (bytes, bytearray, memoryview)) and bool(packet),
            "出游状态同步帧为空",
        )
        ctx.append_frame(DownFrame(24019, bytes(packet)))


def _encode_frame(ctx, cmd, body, error_msg):
    from server.engine.middleware import DownFrame

    packet = ctx.codec_encode(f"sc_{cmd}", body)
    require(
        isinstance(packet, (bytes, bytearray, memoryview)) and bool(packet), error_msg
    )
    return DownFrame(cmd, bytes(packet))


def _require_stage_cleared(db, uid, stage_id=UNLOCK_STAGE, msg="出游日记尚未解锁"):
    from server.domains.chapters.stage import StageService

    require(StageService.get_instance(db=db).is_stage_cleared(uid, stage_id), msg)


def _require_attribs(state, needs, msg):
    for pos, key in enumerate(ATTRIB_KEYS):
        require(state[key] >= int(needs[pos]), msg)


class SkuldTravelOperation(Operation):
    prepare_response_in_transaction = True

    def respond(self, result, data, ctx):
        return [_encode_frame(ctx, self.sc, result, "出游回执为空")]


@operation
class SkuldGotoTravelOp(SkuldTravelOperation):
    """24020 出发游玩并按服务端规则即时返回结算"""

    cmd, sc = 24020, 24021

    def apply(self, data, ctx):
        plot_id = data.get("plot_id")
        require(type(plot_id) is int and plot_id in STORIES, "未知斯库尔德出游日记")
        _require_stage_cleared(ctx.db, self.uid)
        state = read(ctx.db, self.uid)
        require(state["travel_state"] == 0, "当前出游尚未完成结算")
        _require_attribs(
            state, STORIES[plot_id]["unlock"], "当前属性不足，无法解锁该出游道具"
        )
        state["plot_id"] = plot_id
        state["travel_state"] = 2
        apply_story_reward(state, plot_id)
        save(ctx.db, self.uid, state)
        return {"result": 0, "state": state}

    def respond(self, result, data, ctx):
        # 24021 须先于 24019：OnGotoTravel 会写 statu_=1，随后 24019 将其更新为 2 并驱动结果弹窗
        return [
            _encode_frame(ctx, 24021, {"result": result["result"]}, "出游出发回执为空"),
            _encode_frame(ctx, 24019, result["state"], "出游状态推送为空"),
        ]


@operation
class SkuldOpenEndingOp(SkuldTravelOperation):
    """24022 开启出游结局"""

    cmd, sc = 24022, 24023

    def apply(self, data, ctx):
        ending_id = data.get("ending_id")
        require(type(ending_id) is int and ending_id in ENDINGS, "未知出游结局")
        _require_stage_cleared(ctx.db, self.uid)
        state = read(ctx.db, self.uid)
        ending = ENDINGS[ending_id]
        if ending["hide"]:
            _require_stage_cleared(
                ctx.db,
                self.uid,
                NEW_ENDING_UNLOCK_STAGE,
                "隐藏结局前置剧情尚未完成",
            )
        else:
            _require_attribs(state, ending["unlock_attrib"], "结局解锁属性尚未达成")
            require(
                all(
                    sid in state["plot_list"] for sid in ending["unlock_story_collect"]
                ),
                "结局解锁行程尚未收集",
            )
        if ending_id not in state["complete_ending"]:
            state["complete_ending"] = sorted(
                set(state["complete_ending"]) | {ending_id}
            )
            save(ctx.db, self.uid, state)
        return {"result": 0}


@operation
class SkuldGetTravelRewardOp(SkuldTravelOperation):
    """24024 领取出游收集任务奖励"""

    cmd, sc = 24024, 24025

    def apply(self, data, ctx):
        task_id = data.get("task_id")
        require(type(task_id) is int and task_id in TASKS, "未知出游任务")
        _require_stage_cleared(ctx.db, self.uid)
        state = read(ctx.db, self.uid)
        require(task_id not in state["complete_task"], "该出游任务奖励已领取")
        cond_type, cond_count = TASKS[task_id]["condition"]
        progress = {
            1: len(state["plot_list"]),
            2: len(state["complete_ending"]),
        }[cond_type]
        require(progress >= cond_count, "出游任务进度未达标")
        receipt = ctx.db.query(
            "SELECT 1 FROM claim_ledger WHERE uid=? AND kind=? AND key_id=?",
            (self.uid, TASK_LEDGER_KIND, task_id),
        )
        rewards = []
        if not receipt:
            from server.domains.inventory.service import InventoryService

            raw_rewards = TASKS[task_id]["reward_item_list"]
            summary = InventoryService.grant_items(
                ctx, self.uid, raw_rewards, source=TASK_LEDGER_KIND
            )
            rewards = InventoryService.rewards_after_overflow(raw_rewards, summary)
            ctx.db.execute(
                "INSERT INTO claim_ledger(uid,kind,key_id,claim_ts) VALUES(?,?,?,?)",
                (self.uid, TASK_LEDGER_KIND, task_id, int(time.time())),
            )
        state["complete_task"] = sorted(set(state["complete_task"]) | {task_id})
        save(ctx.db, self.uid, state)
        return {
            "result": 0,
            "reward_list": [{"id": i, "num": n} for i, n in rewards],
        }

    def respond(self, result, data, ctx):
        from server.engine.operations import _refresh_frames

        return _refresh_frames(ctx, self.uid, strict=True) + [
            _encode_frame(ctx, self.sc, result, "出游任务领奖回执为空")
        ]


@operation
class SkuldReadTravelResultOp(SkuldTravelOperation):
    """24026 确认读取出游结果并重置待领状态"""

    cmd, sc = 24026, 24027

    def apply(self, data, ctx):
        _require_stage_cleared(ctx.db, self.uid)
        state = read(ctx.db, self.uid)
        require(state["travel_state"] == 2, "当前没有待领取的出游结果")
        state["travel_state"] = 0
        state["plot_id"] = 0
        save(ctx.db, self.uid, state)
        return {"result": 0}
