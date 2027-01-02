"""联防协议的战斗、扫荡、奖励与兑换使用隔离存档。"""

import unittest
from unittest.mock import patch

import server.engine.middleware as middleware
from server.tests.support.memory import UID, MemoryTests

ALPHA = 4324301
BETA = 4224301
HERO = 1039


class PtScrollTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.execute(
            "INSERT INTO hero(uid,id,unlock,level,star) VALUES(?,?,1,70,600)",
            (UID, HERO),
        )
        self.db.execute("UPDATE users SET level=70 WHERE uid=?", (UID,))
        for aid, theme in ((ALPHA, 43), (BETA, 42)):
            self.db.execute(
                "INSERT INTO activity(uid,activity_id,state,theme,template) VALUES(?,?,1,?,243)",
                (UID, aid, theme),
            )
        for item in (1, 4, 53221, 53214, 54129, 54128):
            self.db.execute(
                "INSERT INTO item_catalog(id,type,category) VALUES(?,1,'currency')",
                (item,),
            )
        self.db.set_currency(UID, 4, 120)
        self.db.set_currency(UID, 54129, 4)
        sessions = patch.dict(middleware._BATTLE_SESSIONS, {}, clear=True)
        sessions.start()
        self.addCleanup(sessions.stop)

    def battle(self, dest=502101, activity=ALPHA, stage_type=61, times=1, cmd=54030):
        common = dict(
            type=stage_type,
            dest=dest,
            activity_id=activity,
            battle_times=times,
            hero_list=[dict(hero_id=HERO, hero_type=1)],
        )
        return self.call(
            cmd, dict(common_info=common), 54031 if cmd == 54030 else 54039
        )

    def finish(self, result=1):
        bid = self.conn.battle_id[0]
        middleware.get_battle_session(bid)["result_data"] = dict(
            result=result, info={"battle_time": 18000}
        )
        return self.call(54032, dict(battle_id=bid), 54033)

    def test_wrong_activity_stage_type_and_failed_run_do_not_grant(self):
        self.assertNotEqual(self.battle(activity=BETA)[0]["result"], 0)
        self.assertNotEqual(self.battle(stage_type=1)[0]["result"], 0)
        self.assertEqual(self.battle(dest=501101, activity=BETA)[0]["result"], 0)
        self.assertEqual(self.finish(result=2)[0]["result"], 0)
        self.assertEqual(self.balance(4), 120)
        self.assertEqual(self.balance(53214), 0)
        self.assertEqual(self.battle(dest=501101, activity=BETA)[0]["result"], 0)
        self.assertEqual(self.finish()[0]["result"], 0)
        self.assertEqual(self.balance(53214), 600)


if __name__ == "__main__":
    unittest.main()
