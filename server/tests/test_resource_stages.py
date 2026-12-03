import unittest

from server.domains.chapters.stage import StageService
from server.tests.support.memory import UID, MemoryTests


class ResourceStageTests(MemoryTests):
    def test_projection_uses_level_prerequisites_and_preserves_clears(self):
        service = StageService(self.db)
        self.db.execute(
            "INSERT INTO chapter(uid,id,clear_times) VALUES(?,?,?)", (UID, 2010102, 0)
        )
        self.assertNotIn(
            2010102, {row["id"] for row in service.get_resource_downframe_list(UID)}
        )

        self.db.execute("UPDATE users SET exp=? WHERE uid=?", (1000000000, UID))
        stages = {
            row["id"]: row["clear_times"]
            for row in service.get_resource_downframe_list(UID)
        }
        self.assertEqual(stages[2010101], 0)
        self.assertNotIn(2010102, stages)
        self.assertIn(2020011, stages)
        self.assertIn(2030011, stages)

        self.db.execute(
            "INSERT INTO chapter(uid,id,clear_times) VALUES(?,?,?)", (UID, 2010101, 3)
        )
        stages = {
            row["id"]: row["clear_times"]
            for row in service.get_resource_downframe_list(UID)
        }
        self.assertEqual(stages[2010101], 3)
        self.assertEqual(stages[2010102], 0)

        self.db.execute("UPDATE users SET exp=0 WHERE uid=?", (UID,))
        stages = {
            row["id"]: row["clear_times"]
            for row in service.get_resource_downframe_list(UID)
        }
        self.assertEqual(stages[2010101], 3)
        self.assertNotIn(2010102, stages)

    def test_locked_resource_battle_and_sweep_are_rejected(self):
        common = {"type": 2, "dest": 2010102, "battle_times": 1, "hero_list": []}
        for command, reply in ((54030, 54031), (54038, 54039)):
            with self.subTest(command=command):
                packet, _ = self.call(command, {"common_info": common}, reply)
                self.assertNotEqual(packet["result"], 0)
        self.assertFalse(
            self.db.query("SELECT id FROM chapter WHERE uid=? AND id=?", (UID, 2010102))
        )


if __name__ == "__main__":
    unittest.main()
