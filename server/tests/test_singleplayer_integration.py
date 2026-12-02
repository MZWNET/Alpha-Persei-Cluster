from unittest.mock import patch

import server.engine.generator as generator
import server.engine.middleware as middleware
from server.domains.challenges.equip_explore import service as equip_explore
from server.domains.challenges.heart_demon import service as heart_demon
from server.network.protocol import codec
from server.resource_delivery import versions
from server.tests.support.memory import NOW, UID, MemoryTests


class SinglePlayerIntegrationTests(MemoryTests):
    def setUp(self):
        super().setUp()
        clock = patch("time.time", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.ctx = self.conn.to_handler_ctx()

    def payload(self, cmd):
        return codec.decode(
            generator.gen_payload(cmd, uid=UID, db=self.db), f"sc_{cmd}"
        )

    def settle(self, bid, stage_type, dest, **kwargs):
        middleware.register_battle_session(
            bid, UID, dest=dest, stage_type=stage_type, **kwargs
        )
        self.addCleanup(middleware._BATTLE_SESSIONS.pop, bid, None)
        middleware.get_battle_session(bid)["result_data"] = {"result": 1, "info": {}}
        request = middleware.CSRequest(
            54032, codec.encode("cs_54032", {"battle_id": bid}), uid=UID
        )
        return middleware.h_54032(request, self.ctx)

    def assert_settlement(self, response, result):
        frame = next(frame for frame in response.frames if frame.cmd == 54033)
        self.assertEqual(codec.decode(frame.payload, "sc_54033")["result"], result)

    def test_abyss_dispatch_snapshot_and_locked_battle(self):
        self.assertEqual(self.call(55020, {}, 55021)[0]["result"], 0)
        self.assertEqual(self.payload(55001)["layer_info_list"][0]["layer_id"], 1)
        self.assert_settlement(self.settle(101, 1003, 3060005), 1)
        response = self.settle(102, 1003, 3060004, heroes=[1084])
        self.assert_settlement(response, 0)
        self.assertIn(55001, [frame.cmd for frame in response.frames])
        self.assertEqual(self.payload(55001)["history_max_layer"], 1)

    def test_equip_dispatch_snapshot_and_stale_battle(self):
        self.assertEqual(self.call(35100, {"difficulty": 1}, 35101)[0]["result"], 0)
        self.assertEqual(self.payload(35001)["difficulty"], 1)
        state = self.payload(35003)
        node = 10104
        dest = next(
            item["stage"] for item in state["choice_stage_list"] if item["id"] == node
        )
        response = self.settle(103, 40, dest, node_id=node, heroes=[1084])
        self.assert_settlement(response, 0)
        self.assertIn(node, self.payload(35003)["progress_id_list"])
        self.assert_settlement(self.settle(104, 40, dest, node_id=node), 1)

    def test_heart_demon_dispatch_snapshot_and_invalid_stage(self):
        activity = int(versions.get_version_config(None)["heart_demon_activity_id"])
        demon = heart_demon.EDITIONS[activity]
        difficulty, stages = demon["stage_id"][0]
        hero = demon["trial_hero"][0]
        packet, _ = self.call(
            75020,
            {
                "activity_id": activity,
                "difficulty": difficulty,
                "hero_id_list": [hero],
                "hero_max_hp": [{"hero_id": hero, "hero_max_hp": 12000}],
            },
            75021,
        )
        self.assertEqual(packet["result"], 0)
        self.assert_settlement(self.settle(105, 82, 1), 1)
        response = self.settle(106, 82, stages[0], activity_id=activity)
        self.assert_settlement(response, 0)
        self.assertIn(75025, [frame.cmd for frame in response.frames])
        self.assertGreater(self.payload(75017)["max_score_list"][0]["max_score"], 0)

    def test_direct_session_preserves_exploration_update(self):
        self.call(35100, {"difficulty": 1}, 35101)
        state = equip_explore.read(self.db, UID)
        dest = next(
            item["stage"] for item in state["choice_stage"] if item["id"] == 10104
        )
        session = {
            "dest": dest,
            "stage_type": 40,
            "node_id": 10104,
            "result_data": {"result": 1, "info": {}},
        }
        response = middleware._settle_battle_session(
            middleware.CSRequest(54032, uid=UID), self.ctx, 107, session
        )
        self.assert_settlement(response, 0)
        self.assertIn("equip_explore_update_ts", session)

    def test_fresh_abyss_progress_survives_snapshot(self):
        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)
        self.assertEqual(self.payload(55001).get("layer_info_list", []), [])
        self.assert_settlement(self.settle(108, 1003, 3060004), 0)
        self.assertEqual(self.payload(55001)["history_max_layer"], 1)

    def test_unmapped_rank_and_version(self):
        self.db.execute(
            "INSERT INTO mult_heart_demon_state(uid,activity_id,difficulty,max_score) VALUES(?,?,?,?)",
            (UID, 4335001, 1, 500),
        )
        rank, _ = self.call(69000, {"rank_id": 999999, "version": 1}, 69001)
        self.assertEqual(rank["version"], 2)
        self.assertEqual(rank.get("rank_list", []), [])
