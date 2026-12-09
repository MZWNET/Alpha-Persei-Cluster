"""Main early-access and subplot settlement persistence and sc_24009 sync tests."""

import unittest
from unittest.mock import patch

import server.engine.middleware as mw
import server.network.protocol.codec as codec
from server.domains.chapters.stage import StageService
from server.tests.support.memory import NOW, UID, MemoryTests


class PlotStageSettlementTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)
        self.db.get_or_create_newbie_activity(UID)
        self.db.execute(
            "UPDATE newbie_activity SET trigger_time=?,completed_time=? WHERE uid=?",
            (NOW - 60, NOW + 86400, UID),
        )
        self.db.execute("INSERT OR REPLACE INTO item_catalog(id,type) VALUES(1,1)")
        self.db.execute(
            "INSERT INTO hero(uid,id,level,star,unlock) VALUES(?,?,1,3,1)",
            (UID, 1084),
        )
        self.db.execute(
            "INSERT OR REPLACE INTO currency(uid,id,num,update_ts) VALUES(?,?,?,?)",
            (UID, 4, 240, NOW),
        )
        # Level 40 (88/385 toward 41) matches the early-access chapter 10110 trigger case
        self.db.execute("UPDATE users SET level=?,exp=? WHERE uid=?", (40, 4560, UID))
        sessions = patch.dict(mw._BATTLE_SESSIONS, {}, clear=True)
        srv = patch.object(mw, "_BATTLE_SRV", [None])
        sessions.start()
        srv.start()
        self.addCleanup(sessions.stop)
        self.addCleanup(srv.stop)

    def _enter_combat(self, stage_type: int, stage_id: int):
        return self.call(
            54030,
            {
                "common_info": {
                    "type": stage_type,
                    "dest": stage_id,
                    "hero_list": [{"hero_id": 1084, "hero_type": 1}],
                }
            },
            54031,
        )

    def _settle_combat_win(self, bid: int | None):
        assert bid is not None
        session = mw.get_battle_session(bid)
        assert session is not None
        session["result_data"] = {"result": 1, "info": {}}
        return self.call(54032, {"battle_id": bid}, 54033)

    def _chapter_rows(self, stage_id: int, table: str = "chapter"):
        return self.db.query(
            f"SELECT clear_times, star_list FROM {table} WHERE uid=? AND id=?",
            (UID, stage_id),
        )

    def _sc24009_map(self, response) -> dict[int, int]:
        packets = [
            codec.decode(frame["payload"], "sc_24009")
            for frame in response.frames
            if frame["sc"] == 24009
        ]
        self.assertEqual(len(packets), 1, response.scs)
        return {
            int(row["id"]): int(row["clear_times"])
            for row in packets[0]["user_chapter_list"]
        }

    def test_early_access_main_story_clears_and_unlocks_next_stage_at_level_40(self):
        enter_1011002, _ = self._enter_combat(1, 1011002)
        self.assertNotEqual(enter_1011002["result"], 0)

        entry_pkt, _ = self.call(54034, {"stage_id": 1011001}, 54035)
        self.assertEqual(entry_pkt["result"], 0)

        settle_pkt, settle_resp = self.call(
            54032, {"battle_id": entry_pkt["battle_id"]}, 54033
        )
        self.assertEqual(settle_pkt["result"], 0)
        self.assertEqual(
            self._chapter_rows(1011001), [{"clear_times": 1, "star_list": "[1, 0, 0]"}]
        )
        self.assertTrue(
            self.db.query(
                "SELECT 1 FROM story_unlock WHERE uid=? AND story_id=1011001 AND unlock_flag=1",
                (UID,),
            )
        )
        stage_map = self._sc24009_map(settle_resp)
        self.assertEqual(stage_map.get(1011001), 1)
        self.assertEqual(stage_map.get(1011002), 0)

        next_entry, _ = self._enter_combat(1, 1011002)
        self.assertEqual(next_entry["result"], 0)
        next_settle, next_resp = self._settle_combat_win(self.conn.battle_id[0])
        self.assertEqual(next_settle["result"], 0)
        self.assertEqual(self._chapter_rows(1011002)[0]["clear_times"], 1)
        next_map = self._sc24009_map(next_resp)
        self.assertEqual(next_map.get(1011002), 1)
        self.assertEqual(next_map.get(1011003), 0)

    def test_non_early_access_and_multipart_prerequisites_still_enforced(self):
        stages = StageService.get_instance(db=self.db)
        self.assertEqual(stages.is_chapter_unlocked(UID, 10110), (True, 0))
        self.assertEqual(stages.is_chapter_unlocked(UID, 10109), (False, 10108))
        self.assertNotEqual(
            self.call(54034, {"stage_id": 1010901}, 54035)[0]["result"], 0
        )

        self.assertEqual(stages.is_chapter_unlocked(UID, 10112), (True, 0))
        self.assertEqual(stages.is_chapter_unlocked(UID, 11112), (False, 10112))
        self.assertNotEqual(
            self.call(54034, {"stage_id": 1011216}, 54035)[0]["result"], 0
        )

        mw.register_battle_session(
            9001, UID, dest=1010901, heroes=[1084], is_story=True
        )
        before_gems = self.balance(1)
        fail_pkt, fail_resp = self.call(54032, {"battle_id": 9001}, 54033)
        self.assertNotEqual(fail_pkt["result"], 0)
        self.assertNotIn(24009, fail_resp.scs)
        self.assertEqual(self.balance(1), before_gems)
        self.assertEqual(self._chapter_rows(1010901), [])

    def test_subplot_settlement_pushes_sc24009_immediately(self):
        entry_pkt, _ = self.call(54034, {"stage_id": 5010101}, 54035)
        self.assertEqual(entry_pkt["result"], 0)

        settle_pkt, settle_resp = self.call(
            54032, {"battle_id": entry_pkt["battle_id"]}, 54033
        )
        self.assertEqual(settle_pkt["result"], 0)
        self.assertEqual(
            self._chapter_rows(5010101, table="stage_sub"),
            [{"clear_times": 1, "star_list": "[1, 1, 1]"}],
        )
        stage_map = self._sc24009_map(settle_resp)
        self.assertEqual(stage_map.get(5010101), 1)
        self.assertEqual(stage_map.get(5010102), 0)

        combat_entry, _ = self._enter_combat(601, 5010102)
        self.assertEqual(combat_entry["result"], 0)
        combat_settle, combat_resp = self._settle_combat_win(self.conn.battle_id[0])
        self.assertEqual(combat_settle["result"], 0)
        self.assertEqual(
            self._chapter_rows(5010102, table="stage_sub")[0]["clear_times"], 1
        )
        combat_map = self._sc24009_map(combat_resp)
        self.assertEqual(combat_map.get(5010102), 1)
        self.assertEqual(combat_map.get(5010103), 0)


if __name__ == "__main__":
    unittest.main()
