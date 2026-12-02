import datetime
from unittest.mock import patch

import server.domains.challenges.abyss.service as abyss
import server.network.protocol.codec as codec
import server.network.protocol.reserve_codec as reserve
from server.engine.game_clock import ZONE
from server.tests.support.memory import UID, MemoryTests


class AbyssAndReserveTests(MemoryTests):
    def setUp(self):
        super().setUp()
        for item_id, item_type in ((2, 1), (40803, 4), (40504, 4)):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id, type) VALUES (?, ?)",
                (item_id, item_type),
            )
        clock = patch("time.time", return_value=1792771200)
        clock.start()
        self.addCleanup(clock.stop)

    def win(self, stage, battle_time=0):
        session = dict(dest=stage, stage_type=1003, heroes=[1084])
        abyss.validate(self.db, UID, session)
        frames = abyss.settle(
            self.conn.to_handler_ctx(), UID, session, 1, {"battle_time": battle_time}
        )
        return codec.decode(frames[0].payload, "sc_55001")

    def test_abyss_progress_rewards_and_resets(self):
        initial = abyss.build_55001_payload(self.db, UID)
        self.assertEqual([r["layer_id"] for r in initial["layer_info_list"]], [1])
        with self.assertRaises(ValueError):
            abyss.validate(self.db, UID, dict(dest=3060005))
        abyss.settle(
            self.conn.to_handler_ctx(), UID, dict(dest=3060004, heroes=[1084]), 2, {}
        )
        self.assertEqual(
            abyss.build_55001_payload(self.db, UID)["history_max_layer"], 0
        )
        self.assertEqual(
            [r["layer_id"] for r in self.win(3060004)["layer_info_list"]], [1, 2]
        )
        self.win(3060005)
        self.win(3060006)
        self.win(3060001)
        self.win(3060002)
        snapshot = self.win(3060003, 30000)
        boss = snapshot["layer_info_list"][2]["boss_stage_info_list"][0]
        self.assertEqual(
            (boss["score"], boss["phase"], boss["boss_hp_rate"]), (61400, 1, 0)
        )
        self.assertEqual(snapshot["history_max_layer"], 3)
        before = self.balance(2)
        packet, response = self.call(55006, {"layer_list": [1]}, 55007)
        self.assertEqual(packet["result"], 0)
        self.assertIn(17023, response.scs)
        self.assertEqual(self.balance(2), before + 2000)
        self.assertNotEqual(
            self.call(55006, {"layer_list": [1]}, 55007)[0]["result"], 0
        )
        self.assertEqual(self.balance(2), before + 2000)
        self.assertEqual(
            self.call(55012, {"stage_id": 3060005, "is_save": True}, 55013)[0][
                "result"
            ],
            0,
        )
        self.assertTrue(
            abyss.build_55001_payload(self.db, UID)["layer_info_list"][1][
                "stage_info_list"
            ][0]["is_completed"]
        )
        self.assertEqual(
            self.call(55012, {"stage_id": 3060005, "is_save": False}, 55013)[0][
                "result"
            ],
            0,
        )
        self.assertEqual(abyss.build_55001_payload(self.db, UID)["stage_reset_time"], 3)
        self.win(3060005)
        self.assertEqual(self.call(55004, {"stage_id": 3060003}, 55005)[0]["result"], 0)
        self.assertEqual(abyss.build_55001_payload(self.db, UID)["stage_reset_time"], 2)
        self.assertEqual(self.call(55002, {"layer": 2}, 55003)[0]["result"], 0)
        state = abyss.build_55001_payload(self.db, UID)
        self.assertEqual(state["layer_reset_time"], 2)
        self.assertEqual([r["layer_id"] for r in state["layer_info_list"]], [1, 2])
        self.db.execute("UPDATE abyss SET is_back=1 WHERE uid=?", (UID,))
        self.assertEqual(self.call(55020, {}, 55021)[0]["result"], 0)
        self.assertFalse(abyss.build_55001_payload(self.db, UID)["is_back"])

    def test_weekly_reset_and_legacy_progress(self):
        monday = int(datetime.datetime(2026, 11, 2, 5, tzinfo=ZONE).timestamp())
        self.db.execute(
            "INSERT INTO abyss (uid,activity_id,layer_reset_time,stage_reset_time,refresh_timestamp) VALUES (?,142021,1,0,?)",
            (UID, monday),
        )
        self.db.execute(
            "INSERT INTO abyss_layer_stage (uid,layer_id,stage_id,is_completed) VALUES (?,1,3060004,1)",
            (UID,),
        )
        state = abyss.build_55001_payload(self.db, UID, monday)
        self.assertEqual(
            (
                state["activity_id"],
                state["layer_reset_time"],
                state["stage_reset_time"],
            ),
            (142021, 3, 3),
        )
        self.assertEqual(state["refresh_timestamp"], monday + 604800)
        self.assertEqual(
            [layer["layer_id"] for layer in state["layer_info_list"]], [1, 2]
        )

    def test_solo_team_roundtrip_and_reset(self):
        team = dict(
            team_type=104,
            cont_team=dict(
                cont_id=21,
                teams=[
                    dict(
                        team_index=1,
                        hero_list=[dict(hero_id=1084, owner_id=0, hero_type=1)],
                        cooperate_unique_skill_id=7,
                        mimir_info=dict(
                            mimir_id=2, chip_list=[4], hero_id=0, hero_chip_list=[5]
                        ),
                    )
                ],
            ),
            data=[dict(cont_id=21, team_index=1, artifact=[100, 101])],
        )
        self.assertEqual(self.call(63008, team, 63009)[0]["result"], 0)
        packet = codec.decode(reserve.build_sc_63005(self.db, UID), "sc_63005")
        saved = packet["solo_challenge_teams_info_list"][0]
        self.assertEqual(saved["team_type"], 104)
        self.assertEqual(saved["data"][0]["artifact"], [100, 101])
        self.assertEqual(
            saved["cont_teams"][0]["teams"][0]["hero_list"][0]["hero_id"], 1084
        )
        self.assertEqual(
            self.call(63002, dict(team_type=104, cont_id=21), 63003)[0]["result"], 0
        )
        packet = codec.decode(reserve.build_sc_63005(self.db, UID), "sc_63005")
        self.assertFalse(packet.get("solo_challenge_teams_info_list"))
        for table in ("reserve_team", "reserve_team_hero", "solo_challenge_team_extra"):
            self.assertFalse(
                self.db.query(
                    f"SELECT 1 FROM {table} WHERE uid=? AND team_type=104 AND cont_id=21",
                    (UID,),
                )
            )
