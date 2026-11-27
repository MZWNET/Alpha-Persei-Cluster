import datetime
from unittest.mock import patch

import server.domains.heroes.codec as hero_codec
import server.engine.middleware as mw
from server.tests.support.memory import UID, MemoryTests


def stamp(text):
    return int(datetime.datetime.fromisoformat(text + "+08:00").timestamp())


MON = stamp("2026-11-02T05:00:00")
THU = stamp("2026-11-05T05:00:00")


class MythicCycleFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        self.now = THU - 60
        frozen = patch("time.time", side_effect=lambda: self.now)
        frozen.start()
        self.addCleanup(frozen.stop)
        sessions = patch.dict(mw._BATTLE_SESSIONS, {}, clear=True)
        sessions.start()
        self.addCleanup(sessions.stop)
        self.db.execute("UPDATE users SET level=70 WHERE uid=?", (UID,))
        self.db.upsert(
            "hero", UID, hero_codec.initial_hero_row(1084, 100), keys=("uid", "id")
        )
        for iid in (1, 2, 4):
            self.db.set_currency(UID, iid, 1000)
        self.key = "mythic.final_cycle_v1." + str(UID)

    def seed(self, updated=None):
        self.db.upsert(
            "mythic_final_progress",
            UID,
            dict(
                now_difficulty=20,
                can_choose_list="[1,20,21]",
                receive_reward_list="[1]",
                clear_list="[1,2]",
                challenge_info_json='[{"team_id":1,"clear_state":1,"use_time":45}]',
                is_new_difficulty=1,
                update_ts=self.now if updated is None else updated,
            ),
            keys=("uid",),
        )

    def read(self):
        return self.db.get_mythic_final_progress(UID)

    def marker(self):
        return int(
            self.db.query(
                "SELECT value FROM server_global_config WHERE key=?", (self.key,)
            )[0]["value"]
        )

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "users",
                "currency",
                "material",
                "hero",
                "mythic_final_progress",
                "mythic_progress_reward",
                "mythic_progress_partition",
                "server_global_config",
            )
        }

    def enter(self):
        self.db.set_mythic_final_difficulty(UID, 1)
        packet, response = self.call(
            54030,
            dict(
                common_info=dict(
                    type=35,
                    dest=3028001,
                    activity_id=1,
                    hero_list=[dict(hero_id=1084, hero_type=1)],
                )
            ),
            54031,
        )
        self.assertEqual(packet["result"], 0)
        self.bid = self.conn.battle_id[0]
        mw.get_battle_session(self.bid)["result_data"] = dict(
            result=1, info=dict(battle_time=45000)
        )
        return response

    def finish(self):
        return self.call(54032, dict(battle_id=self.bid), 54033)

    def assert_rejected(self, packet, response, restore=True):
        self.assertNotEqual(packet["result"], 0)
        self.assertEqual(packet["battle_result"]["result"], 3)
        self.assertEqual(packet["battle_result"]["battle_id"], self.bid)
        self.assertEqual(response.scs, [44007, 44023, 54033] if restore else [54033])
        self.assertNotIn("br", mw.get_battle_session(self.bid))
        self.assertNotIn(17023, response.scs)
