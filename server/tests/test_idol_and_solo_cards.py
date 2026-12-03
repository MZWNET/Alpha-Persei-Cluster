from unittest.mock import patch

import server.domains.autochess.service as autochess
import server.engine.core as core
import server.engine.generator as generator
import server.network.multiplayer_policy as policy
import server.network.protocol.codec as codec
from server.domains.backhome.service import BackHomeService
from server.tests.support.memory import UID, MemoryTests


class IdolAndSoloCardTests(MemoryTests):
    def setUp(self):
        super().setUp()
        bindings = patch.dict(
            core.OPERATIONS,
            {
                90064: autochess.AutoChessOpenCardOp(),
                90066: autochess.AutoChessCardHistoryOp(),
                90068: autochess.AutoChessMixCardOp(),
            },
        )
        bindings.start()
        self.addCleanup(bindings.stop)
        self.addCleanup(
            BackHomeService.get_instance()._pending_cricket_battles.pop, UID, None
        )

    def test_dance_view_and_pvp_stage_survive_login_projection(self):
        self.db.execute(
            "INSERT INTO idol_pvp_stage(uid,stage_id,refresh_timestamp) VALUES(?,?,?)",
            (UID, 10015, 12345),
        )
        for action_id in (42, 42, 43):
            response = self.core.dispatch(
                core.CoreRequest(
                    58196,
                    codec.encode("cs_58196", {"type": 2, "id": action_id}),
                    uid=UID,
                ),
                self.conn,
            )
            self.assertFalse(response.reply)
        collection = codec.decode(
            generator.gen_payload(58203, uid=UID, db=self.db), "sc_58203"
        )
        self.assertEqual(
            next(
                item["viewed_id_list"]
                for item in collection["collection_list"]
                if item["type"] == 2
            ),
            [42, 43],
        )
        stage = codec.decode(
            generator.gen_payload(58173, uid=UID, db=self.db), "sc_58173"
        )
        overview = codec.decode(
            generator.gen_payload(58169, uid=UID, db=self.db), "sc_58169"
        )
        self.assertEqual(
            stage["pvp_stage_info"], {"stage_id": 10015, "refresh_timestamp": 12345}
        )
        self.assertEqual(overview["pvp_stage_info"], stage["pvp_stage_info"])

    def test_dorm_notices_restore_saved_parameters(self):
        self.db.execute(
            "INSERT INTO dorm_information(uid,info_id,param_idx,param) VALUES(?,?,?,?)",
            (UID, 2001, 2, 123),
        )
        payload = codec.decode(
            generator.gen_payload(58063, uid=UID, db=self.db), "sc_58063"
        )
        notices = {
            item["id"]: item["content_params"] for item in payload["content_list"]
        }
        self.assertEqual(notices[2001], [-1, 123, -1, -1, -1])
        self.assertEqual(notices[1001], [-1] * 7)

    def test_idol_selection_and_stage_103_result(self):
        self.assertFalse(policy.blocks_command(58176))
        self.assertFalse(policy.blocks_command(58178))
        self.assertFalse(policy.blocks_command(58058))
        for cmd, field, sc in (
            (58176, "attack_hero_id_list", 58177),
            (58178, "defend_hero_id_list", 58179),
        ):
            packet, _ = self.call(cmd, {field: [1234]}, sc)
            self.assertEqual(packet["result"], 2)
        self.db.execute("INSERT INTO hero (uid, id) VALUES (?, ?)", (UID, 1234))
        for cmd, field, sc in (
            (58176, "attack_hero_id_list", 58177),
            (58178, "defend_hero_id_list", 58179),
        ):
            packet, response = self.call(cmd, {field: [1234]}, sc)
            self.assertEqual(packet["result"], 0)
            self.assertIn(58169, response.scs)
        row = self.db.query(
            "SELECT attack_hero_id, defend_hero_id FROM idol_trainee WHERE uid=?",
            (UID,),
        )[0]
        self.assertEqual((row["attack_hero_id"], row["defend_hero_id"]), (1234, 1234))
        self.db.execute(
            "UPDATE idol_trainee_hero SET attr1=100, attr2=200, attr3=300, attr4=400, attr5=500 WHERE uid=? AND hero_id=1234",
            (UID,),
        )
        battle, _ = self.call(58186, {"stage_id": 103}, 58187)
        self.assertEqual(battle["attacker_skin_id"], 1234)
        self.assertEqual(battle["defender_skin_id"], 914801)
        self.assertEqual(
            [r["attack_user_score"]["sum_score"] for r in battle["round_list"]],
            [400, 650, 900, 1150, 1400],
        )
        settle = {
            "battle_type": 1,
            "acc_event": {
                "give_flower_times": 0,
                "light_fireworks_times": 0,
                "reinforce_times": 0,
            },
        }
        result, _ = self.call(58164, settle, 58165)
        self.assertEqual(result["battle_result"], 1)
        row = self.db.query(
            "SELECT score, is_clear FROM idol_trainee_pve WHERE uid=? AND stage_id=103",
            (UID,),
        )[0]
        self.assertEqual((row["score"], row["is_clear"]), (4500, 1))
        self.db.execute(
            "UPDATE idol_trainee_hero SET attr1=1, attr2=1, attr3=1, attr4=1, attr5=1 WHERE uid=?",
            (UID,),
        )
        self.call(58186, {"stage_id": 103}, 58187)
        result, _ = self.call(58164, settle, 58165)
        self.assertEqual(result["battle_result"], 2)
        self.assertEqual(
            self.db.query(
                "SELECT score FROM idol_trainee_pve WHERE uid=? AND stage_id=103",
                (UID,),
            )[0]["score"],
            4500,
        )
        self.assertEqual(self.call(58186, {"stage_id": 999}, 58187)[0]["result"], 2)

    def test_card_pack_history_mix_and_insufficient_balances(self):
        self.db.execute("INSERT INTO material (uid, id, num) VALUES (?, 82, 2)", (UID,))
        self.db.execute(
            "INSERT INTO item_catalog (id, type, category) VALUES (82, 6, 'material')"
        )
        with patch.object(autochess.random, "choices", return_value=[10021, 10021]):
            packet, response = self.call(90064, {"times": 2}, 90065)
        self.assertEqual(packet["card_ids"], [10021, 10021])
        self.assertIn(90053, response.scs)
        self.assertEqual(
            self.db.query("SELECT num FROM material WHERE uid=? AND id=82", (UID,))[0][
                "num"
            ],
            0,
        )
        history, _ = self.call(90066, {}, 90067)
        self.assertEqual(
            history["card_his"], [{"id": 10021, "num": 1}, {"id": 10021, "num": 1}]
        )
        packet, _ = self.call(90064, {"times": 1}, 90065)
        self.assertEqual(packet["result"], 2)
        packet, response = self.call(
            90068,
            {
                "target_id": 10022,
                "cost_cards": [{"id": 10021, "num": 1}, {"id": 10021, "num": 1}],
            },
            90069,
        )
        self.assertEqual(packet["result"], 0)
        self.assertIn(90053, response.scs)
        before = self.db.query(
            "SELECT card_id, num FROM autochess_card WHERE uid=?", (UID,)
        )
        self.assertEqual(before, [{"card_id": 10022, "num": 1}])
        packet, _ = self.call(
            90068, {"target_id": 10021, "cost_cards": [{"id": 10022, "num": 2}]}, 90069
        )
        self.assertEqual(packet["result"], 2)
        self.assertEqual(
            self.db.query(
                "SELECT card_id, num FROM autochess_card WHERE uid=?", (UID,)
            ),
            before,
        )
