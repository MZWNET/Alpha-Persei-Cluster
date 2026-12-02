from unittest.mock import patch

from server.domains.challenges.equip_explore import service
from server.tests.support.memory import NOW, UID, MemoryTests


class EquipExploreTests(MemoryTests):
    def setUp(self):
        super().setUp()
        clock = patch("time.time", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.ctx = self.conn.to_handler_ctx()
        self.db.execute("INSERT OR REPLACE INTO item_catalog(id,type) VALUES(40504,4)")
        self.db.execute("INSERT OR REPLACE INTO item_catalog(id,type) VALUES(2,1)")

    def battle(self, node):
        state = service.build_35003_payload(self.db, UID)
        dest = next(
            item["stage"] for item in state["choice_stage_list"] if item["id"] == node
        )
        session = dict(dest=dest, node_id=node, heroes=[1084])
        service.validate(self.db, UID, session)
        service.settle(self.ctx, UID, session, 1, {})
        service.validate(self.db, UID, session, after=True)

    def test_traversal_rewards_and_reset(self):
        self.assertEqual(self.call(35100, {"difficulty": 1}, 35101)[0]["result"], 0)
        self.battle(10104)
        self.assertEqual(
            self.call(35104, {"id": 10305, "buff_id": 101}, 35105)[0]["result"], 2
        )
        self.battle(10205)
        saved = service.read(self.db, UID)
        saved["hero_status"][0]["health_rate"] = 50
        service.save(self.db, UID, saved)
        state = service.build_35003_payload(self.db, UID)
        buff = next(
            item["buff_id"][0]
            for item in state["choice_buff_list"]
            if item["id"] == 10305
        )
        self.assertEqual(
            self.call(35104, {"id": 10305, "buff_id": buff}, 35105)[0]["result"], 0
        )
        self.assertEqual(
            service.build_35003_payload(self.db, UID)["hero_status"][0]["health_rate"],
            60,
        )
        self.battle(10407)
        self.battle(10506)
        self.assertEqual(self.call(35106, {"id": 10605}, 35107)[0]["result"], 0)
        state = service.build_35003_payload(self.db, UID)
        self.assertEqual(
            state["progress_id_list"], [10104, 10205, 10305, 10407, 10506, 10605]
        )
        self.assertEqual(state["hero_status"], [dict(hero_id=1084, health_rate=90)])
        self.assertEqual(state["total_points"], 75)
        reward, _ = self.call(35108, {"id_list": [1, 4]}, 35109)
        self.assertEqual(reward["result"], 0)
        self.assertEqual(self.balance(40504), 4)
        self.assertEqual(self.call(35108, {"id_list": [1]}, 35109)[0]["result"], 2)
        self.assertEqual(self.call(35110, {"id": 123}, 35111)[0]["result"], 0)
        self.assertEqual(self.call(35102, {}, 35103)[0]["result"], 0)
        state = service.build_35003_payload(self.db, UID)
        self.assertEqual(state["progress_id_list"], [])
        self.assertEqual(state["buff_list"], [])
        self.assertEqual(state["hero_status"], [])
        self.assertEqual(state["total_points"], 75)
        self.assertEqual(state["cooperate_unique_skill"], 123)
        self.assertEqual(
            service.build_35001_payload(self.db, UID)["receive_list"], [1, 4]
        )

    def test_weekly_reset_and_stale_battle(self):
        self.call(35100, {"difficulty": 2}, 35101)
        state = service.build_35003_payload(self.db, UID)
        node = next(
            n for n in service.MAPS.values() if n["map_id"] == 2 and n["col"] == 1
        )
        dest = next(
            s["stage"] for s in state["choice_stage_list"] if s["id"] == node["id"]
        )
        session = dict(dest=dest, node_id=node["id"], heroes=[])
        service.settle(self.ctx, UID, session, 2, {})
        self.call(35102, {}, 35103)
        with self.assertRaises(service.OperationError):
            service.validate(self.db, UID, session, after=True)
        expiry = service.build_35001_payload(self.db, UID)["refresh_timestamp"]
        with patch("time.time", return_value=expiry):
            reset = service.build_35001_payload(self.db, UID)
            self.assertEqual(reset["difficulty"], 0)
            self.assertEqual(reset["receive_list"], [])
            self.assertEqual(reset["refresh_timestamp"], expiry + 7 * 86400)
