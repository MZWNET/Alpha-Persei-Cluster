import unittest
from unittest.mock import patch

import server.engine.generator as generator
import server.engine.middleware as mw
import server.network.protocol.codec as codec
from server.tests.support.memory import NOW, UID, MemoryTests


class SpheroActivityTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.now = NOW
        clock = patch("time.time", side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        sessions = patch.dict(mw._BATTLE_SESSIONS, {}, clear=True)
        sessions.start()
        self.addCleanup(sessions.stop)
        open_activities = [
            dict(activity_id=aid, state=1, start_time=1, stop_time=NOW + 7 * 86400)
            for aid in (242841, 242851, 242871)
        ]
        visible = patch.object(
            generator,
            "get_activity_list",
            side_effect=lambda *a, **kw: [dict(row) for row in open_activities],
        )
        visible.start()
        self.addCleanup(visible.stop)
        for iid, kind in (
            (53100, 6),
            (54057, 1),
            *((510056 + i * 10000, 7) for i in range(6)),
        ):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,?)",
                (iid, kind),
            )
        self.bid = 0

    def _decode(self, response, cmd):
        return [
            codec.decode(frame["payload"], f"sc_{cmd}")
            for frame in response.frames
            if frame["sc"] == cmd
        ]

    def _enter(self, stage, activity_id=0):
        packet, response = self.call(
            54030,
            dict(
                common_info=dict(
                    type=66,
                    dest=stage,
                    activity_id=activity_id,
                    battle_times=1,
                    hero_list=[dict(hero_id=610501, hero_type=2)],
                )
            ),
            54031,
        )
        if packet["result"] == 0:
            self.bid = self.conn.battle_id[0]
        return packet, response

    def _settle(self, result=1):
        mw.get_battle_session(self.bid)["result_data"] = dict(
            result=result, info=dict(battle_time=12000)
        )
        return self.call(54032, dict(battle_id=self.bid), 54033)

    def _puzzle(self, stage_id, result=1, auto_completed=0, useseconds=12):
        return self.call(
            83024,
            dict(
                stage_id=stage_id,
                result=result,
                auto_completed=auto_completed,
                useseconds=useseconds,
            ),
            83025,
        )

    def _confirm_schedule(self, *schedule_ids):
        return self.call(
            83003,
            dict(
                activity_id=242841,
                schedule_info_list=[
                    dict(index=idx, schedule_id=sid, is_finish=False)
                    for idx, sid in enumerate(schedule_ids, 1)
                ],
            ),
            83004,
        )

    def _state(self):
        return {
            table: self.db.query(f"SELECT * FROM {table} ORDER BY rowid")
            for table in (
                "ops_common",
                "sp_hero_challenge_stage",
                "sp_hero_puzzle_progress",
                "currency",
                "material",
                "equip",
                "task",
                "claim_ledger",
            )
        }

    def test_story_battle_enters_with_zero_activity_and_no_schedule_then_settles(self):
        packet, enter_resp = self._enter(5170201, activity_id=0)
        self.assertEqual(packet["result"], 0)
        self.assertIn(54003, enter_resp.scs)
        self.assertIn(54007, enter_resp.scs)

        settle_pkt, settle_resp = self._settle(1)
        self.assertEqual(settle_pkt["result"], 0)
        self.assertIn(51001, settle_resp.scs)
        self.assertEqual(self.balance(53100), 200)

        rows = self.db.query(
            "SELECT stage_id, stage_kind FROM sp_hero_challenge_stage WHERE uid=? AND activity_id=242841",
            (UID,),
        )
        self.assertEqual(
            [(r["stage_id"], r["stage_kind"]) for r in rows], [(5170201, "unlock")]
        )
        snapshot = codec.decode(
            generator.gen_payload(83016, uid=UID, db=self.db), "sc_83016"
        )
        self.assertEqual(snapshot["passed_chapter_level_list"], [5170201])

        next_pkt, _ = self._enter(5170202, activity_id=0)
        self.assertEqual(next_pkt["result"], 0)

    def test_validation_errors_return_code_two_without_mutating_state(self):
        before = self._state()

        bad_activity, _ = self._enter(5170201, activity_id=999)
        self.assertEqual(bad_activity["result"], 2)
        self.assertEqual(self._state(), before)
        self.assertEqual(mw._BATTLE_SESSIONS, {})

        locked, _ = self._enter(5170202, activity_id=0)
        self.assertEqual(locked["result"], 2)
        self.assertEqual(self._state(), before)
        self.assertEqual(mw._BATTLE_SESSIONS, {})

    def test_train_and_boss_accept_client_activity_variants_after_story_clear(self):
        import server.domains.minigames.sphero.battle as sphero_battle

        for stage in sorted(sphero_battle.STORY):
            enter_pkt, _ = self._enter(stage, activity_id=0)
            self.assertEqual(enter_pkt["result"], 0)
            settle_pkt, _ = self._settle(1)
            self.assertEqual(settle_pkt["result"], 0)
        self.assertEqual(self.balance(53100), 1200)

        bad_train, _ = self._enter(5170211, activity_id=242851)
        self.assertEqual(bad_train["result"], 2)

        for aid in (0, 242841):
            train_pkt, _ = self._enter(5170211, activity_id=aid)
            self.assertEqual(train_pkt["result"], 0)
        settle_train_pkt, train_resp = self._settle(1)
        self.assertEqual(settle_train_pkt["result"], 0)
        self.assertIn(83016, train_resp.scs)
        self.assertEqual(self.balance(53100), 1280)
        progress = self.db.query(
            "SELECT stage_id, stage_kind, value FROM sp_hero_challenge_stage WHERE uid=? AND stage_id=5170211",
            (UID,),
        )
        self.assertEqual(
            [(r["stage_id"], r["stage_kind"]) for r in progress],
            [(5170211, "progress")],
        )
        self.assertGreater(progress[0]["value"], 0)

        bad_boss, _ = self._enter(5170221, activity_id=999)
        self.assertEqual(bad_boss["result"], 2)

        for aid in (0, 242841, 242851):
            boss_pkt, _ = self._enter(5170221, activity_id=aid)
            self.assertEqual(boss_pkt["result"], 0)
        settle_boss_pkt, boss_resp = self._settle(1)
        self.assertEqual(settle_boss_pkt["result"], 0)
        self.assertIn(83016, boss_resp.scs)
        self.assertIn(83020, boss_resp.scs)
        self.assertEqual(self.balance(53100), 1480)
        self.assertEqual(
            len(self.db.query("SELECT id FROM equip WHERE uid=?", (UID,))), 1
        )

    def test_color_puzzle_settles_without_schedule_and_supports_auto_complete(self):
        self.db.add_material(UID, 53100, 300)

        pkt1, resp1 = self._puzzle(2428701, result=1, auto_completed=0)
        self.assertEqual(pkt1["result"], 0)
        self.assertEqual(pkt1["finished_list"], [2428701])
        self.assertEqual(
            [(r["id"], r["num"]) for r in pkt1["reward_list"]],
            [(53100, 60), (54057, 2)],
        )
        self.assertEqual(self.balance(53100), 360)
        self.assertEqual(self.balance(54057), 2)
        self.assertNotIn(83017, resp1.scs)

        pkt2, resp2 = self._puzzle(2428702, result=1, auto_completed=1)
        self.assertEqual(pkt2["result"], 0)
        self.assertEqual(pkt2["finished_list"], [2428701, 2428702])
        self.assertEqual(self.balance(53100), 120)
        self.assertEqual(self.balance(54057), 4)
        self.assertNotIn(83017, resp2.scs)

    def test_scheduled_story_and_puzzle_emit_schedule_completion(self):
        confirm_day1, _ = self._confirm_schedule(2428401, 2428406)
        self.assertEqual(confirm_day1["result"], 0)

        self.assertEqual(self._enter(5170201, activity_id=0)[0]["result"], 0)
        _, story_resp = self._settle(1)
        story_sched = self._decode(story_resp, 83017)[0]["schedule_list"][0]
        self.assertEqual(
            (story_sched["schedule_id"], story_sched["is_finish"]), (2428401, True)
        )

        _, puzzle_resp = self._puzzle(2428701, result=1, auto_completed=0)
        puzzle_sched = self._decode(puzzle_resp, 83017)[0]["schedule_list"][0]
        self.assertEqual(
            (puzzle_sched["schedule_id"], puzzle_sched["is_finish"]), (2428406, True)
        )

        self.now = NOW + 86400
        confirm_day2, _ = self._confirm_schedule(2428406)
        self.assertEqual(confirm_day2["result"], 0)

        replay_pkt, replay_resp = self._puzzle(2428701, result=1, auto_completed=0)
        self.assertEqual(replay_pkt["result"], 0)
        self.assertEqual(replay_pkt.get("reward_list", []), [])
        replay_sched = self._decode(replay_resp, 83017)[0]["schedule_list"][0]
        self.assertEqual(
            (replay_sched["schedule_id"], replay_sched["is_finish"]), (2428406, True)
        )
        self.assertEqual(self.balance(53100), 260)
        self.assertEqual(self.balance(54057), 2)


if __name__ == "__main__":
    unittest.main()
