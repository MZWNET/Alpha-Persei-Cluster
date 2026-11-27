import json
from pathlib import Path
from unittest.mock import patch

import server.domains.heroes.codec as hero_codec
import server.domains.minigames.hodur.service as hodur
import server.engine.generator as generator
import server.engine.middleware as mw
from server.tests.support.memory import NOW, UID, MemoryTests

ROOT = Path(__file__).resolve().parents[3]
TASKS = json.loads(
    (ROOT / "server/domains/activities/data/activity_content_cfg.json").read_text(
        "utf-8"
    )
)["versions"]["229"]["tasks"]
ITEM_CATALOG = ROOT / "server/web/src/data/items_catalog.json"
ITEM_TYPES = {
    item["id"]: item["type"] for item in json.loads(ITEM_CATALOG.read_text("utf-8"))
}


class HodurFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        clock = patch("time.time", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        sessions = patch.dict(mw._BATTLE_SESSIONS, {}, clear=True)
        sessions.start()
        self.addCleanup(sessions.stop)
        self.activities = [
            dict(activity_id=i, state=1, start_time=1, stop_time=NOW + 86400)
            for i in [3910001, 3941101, 3900401, 3900402, 3900403, 3900404]
        ]
        visible = patch.object(
            generator,
            "get_activity_list",
            side_effect=lambda *a, **k: hodur.activity_policy(
                [dict(r) for r in self.activities]
            ),
        )
        visible.start()
        self.addCleanup(visible.stop)
        self.activity_patch = visible
        self.native_tasks = [
            t
            for t in TASKS.values()
            if 400001 <= t["condition"] <= 400005 or t["id"] in hodur.LIMITED_TASKS
        ]
        for t in self.native_tasks:
            self.add_task(t)
        for iid in {i for t in self.native_tasks for i, n in t["reward"]}:
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,?)",
                (iid, 1 if iid in (1, 2, 14) else ITEM_TYPES[iid]),
            )
        self.db.execute("UPDATE users SET level=70 WHERE uid=?", (UID,))
        self.db.upsert(
            "hero", UID, hero_codec.initial_hero_row(1084, 100), keys=("uid", "id")
        )
        self.conn.resource_version = "229"

    def add_task(self, t):
        self.db.execute(
            "INSERT OR REPLACE INTO task_cfg(task_id,task_type,condition,need,activity_id,additional_parameter,reward_json) VALUES(?,?,?,?,?,?,?)",
            (
                t["id"],
                t.get("type", 3002),
                t["condition"],
                t["need"],
                t.get("activity_id", 3941101),
                json.dumps(t.get("additional_parameter", [])),
                json.dumps(t.get("reward", [])),
            ),
        )
        self.db.execute(
            "INSERT OR IGNORE INTO task(uid,task_id,task_type) VALUES(?,?,?)",
            (UID, t["id"], t.get("type", 3002)),
        )

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "hodur_progress",
                "task",
                "claim_ledger",
                "users",
                "hero",
                "currency",
                "material",
                "chapter",
                "stage_sub",
                "server_global_config",
            )
        }

    def value(self, tid):
        return self.db.query(
            "SELECT progress FROM task WHERE uid=? AND task_id=?", (UID, tid)
        )[0]["progress"]

    def select(self, chapter=1, option=1011, activity=3941101):
        return self.call(
            89426,
            dict(activity_id=activity, chapter_id=chapter, option_id=option),
            89427,
        )

    def reset(self, chapter=1, activity=3941101):
        return self.call(89422, dict(activity_id=activity, chapter_id=chapter), 89423)

    def enter(self, stage=5310220, activity=3941101, kind=92):
        packet, response = self.call(
            54030,
            dict(
                common_info=dict(
                    type=kind,
                    dest=stage,
                    activity_id=activity,
                    hero_list=[dict(hero_id=1084, hero_type=1)],
                )
            ),
            54031,
        )
        if packet["result"] == 0:
            self.bid = self.conn.battle_id[0]
        return packet, response

    def result(self, result=1):
        mw.get_battle_session(self.bid)["result_data"] = dict(
            result=result, info=dict(battle_time=43000)
        )
        return self.call(54032, dict(battle_id=self.bid), 54033)

    def clear(self, stage):
        self.assertEqual(self.enter(stage)[0]["result"], 0)
        packet, response = self.result()
        self.assertEqual(packet["result"], 0)
        return response

    def chapter(self, chapter):
        for stage in hodur.CHAPTERS[chapter]["stages"]:
            event = hodur.STAGES[stage]["event_lock"]
            if event:
                self.assertEqual(
                    self.select(chapter, hodur.EVENTS[event]["options"][0])[0][
                        "result"
                    ],
                    0,
                )
            self.clear(stage)
