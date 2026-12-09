import unittest
from unittest.mock import patch

import server.engine.core as core
import server.network.protocol.codec as codec
from server.domains.commerce.shop import ShopService
from server.tests.support.memory import UID, MemoryTests


class RechargeAndroidTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.execute("INSERT INTO game_user(uid) VALUES(?)", (UID,))
        for iid, itype in (
            (1, 1),
            (5, 1),
            (30, 1),
            (31, 1),
            (32, 1),
            (38, 1),
            (40103, 4),
            (40203, 4),
            (41710, 4),
            (41719, 4),
        ):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,?)",
                (iid, itype),
            )
        patcher = patch.object(ShopService, "_instance", None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _pay(self, payload):
        req = core.CoreRequest(34010, codec.encode("cs_34010", payload), uid=UID)
        return self.core.dispatch(req, self.conn)

    def _frames(self, response, cmd):
        return [
            codec.decode(frame["payload"], f"sc_{cmd}")
            for frame in response.frames
            if frame["sc"] == cmd
        ]

    def test_android_and_ios_flower_purchase_credits_platform_currency(self):
        self.conn.client_platform = "android"
        response = self._pay({"id": 1, "number": 1})
        ack = self._frames(response, 34011)[0]
        notify = self._frames(response, 34009)[0]
        self.assertEqual(ack["result"], 50007)
        self.assertEqual((ack["order"]["channel"], ack["order"]["platform"]), (7, 0))
        self.assertEqual(notify["reward"], [{"id": 31, "num": 120}])
        self.assertEqual(self.balance(31), 120)
        self.assertEqual(self.balance(30), 0)
        self.assertEqual(self.balance(5), 120)

        self.conn.client_platform = "ios"
        response_ios = self._pay({"id": 1, "number": 1})
        ack_ios = self._frames(response_ios, 34011)[0]
        notify_ios = self._frames(response_ios, 34009)[0]
        self.assertEqual(ack_ios["result"], 50007)
        self.assertEqual(
            (ack_ios["order"]["channel"], ack_ios["order"]["platform"]), (7, 2)
        )
        self.assertEqual(notify_ios["reward"], [{"id": 30, "num": 60}])
        self.assertEqual(self.balance(30), 60)
        self.assertEqual(self.balance(5), 180)

    def test_month_card_immediate_reward_credits_platform_flowers(self):
        self.conn.client_platform = "android"
        response = self._pay({"id": 101, "number": 1})
        ack = self._frames(response, 34011)[0]
        notify = self._frames(response, 34009)[0]
        self.assertEqual(ack["result"], 50007)
        self.assertEqual(notify["reward"], [{"id": 31, "num": 300}])
        self.assertEqual(self.balance(31), 300)
        self.assertEqual(self.balance(1), 0)
        self.assertEqual(self.balance(5), 300)
        self.assertIn(34023, response.scs)

    def test_discounted_and_collab_return_battlepass_unlock_full_tier(self):
        self.conn.client_platform = "android"
        res_261 = self._pay({"id": 261, "number": 1})
        self.assertEqual(self._frames(res_261, 34011)[0]["result"], 50007)
        bp = self.db.get("battlepass", UID)
        self.assertEqual(bp["pay_level"], 202)
        self.assertEqual(self._frames(res_261, 34031)[0]["pay_level"], 202)
        self.assertEqual(self.db.get_user_recharge(UID)["total_recharge_num"], 115)

        res_232 = self._pay({"id": 232, "number": 1})
        self.assertEqual(self._frames(res_232, 34011)[0]["result"], 50007)
        self.assertEqual(self.db.get_user_recharge(UID)["total_recharge_num"], 189)

    def test_rmb_shop_pack_purchase_delivers_items_and_enforces_limit(self):
        self.conn.client_platform = "android"
        res = self._pay({"id": 4100030, "number": 1, "shop_id": 3, "buy_id": 3000048})
        self.assertEqual(self._frames(res, 34011)[0]["result"], 50007)
        notify = self._frames(res, 34009)[0]
        self.assertEqual(
            notify["reward"],
            [{"id": 38, "num": 3}, {"id": 40103, "num": 10}, {"id": 40203, "num": 10}],
        )
        self.assertEqual(self.balance(38), 3)
        self.assertEqual(self.balance(40103), 10)
        self.assertEqual(self.balance(40203), 10)
        self.assertEqual(self.db.get_user_recharge(UID)["total_recharge_num"], 30)

        rows = self.db.query(
            "SELECT buy_times FROM store_purchase WHERE uid=? AND shop_id=3 AND goods_id=3000048",
            (UID,),
        )
        self.assertEqual(rows[0]["buy_times"], 1)

        shop_update = self._frames(res, 20005)[0]["changed_shop_info"]
        self.assertEqual(shop_update["shop_id"], 3)
        bought_entry = next(
            g for g in shop_update["goods_list"] if g["goods_id"] == 3000048
        )
        self.assertEqual(bought_entry["buy_times"], 1)

        # Second purchase must hit limit_num=1 and roll back cleanly
        failed = self._pay(
            {"id": 4100030, "number": 1, "shop_id": 3, "buy_id": 3000048}
        )
        self.assertNotEqual(self._frames(failed, 34011)[0]["result"], 0)
        self.assertNotIn(34009, failed.scs)
        self.assertEqual(self.balance(40103), 10)
        self.assertEqual(self.db.get_user_recharge(UID)["total_recharge_num"], 30)

    def test_rmb_periodic_season_card_and_oath_ring_with_coupon(self):
        self.conn.client_platform = "android"
        res_card = self._pay(
            {"id": 4100198, "number": 1, "shop_id": 3, "buy_id": 3009002}
        )
        self.assertEqual(self._frames(res_card, 34011)[0]["result"], 50007)
        subs = self.db.query(
            "SELECT goods_id, remain_days, status FROM user_periodic_gift WHERE uid=?",
            (UID,),
        )
        self.assertEqual(len(subs), 1)
        self.assertEqual(
            (subs[0]["goods_id"], subs[0]["remain_days"], subs[0]["status"]),
            (3009002, 89, 1),
        )
        self.assertEqual(
            len(self.db.query("SELECT mail_id FROM mail WHERE uid=?", (UID,))), 1
        )
        self.assertIn(30001, res_card.scs)

        self.db.add_material(UID, 41719, 2)
        res_ring = self._pay(
            {
                "id": 4171002,
                "number": 1,
                "shop_id": 42,
                "buy_id": 42000002,
                "ticket": [{"item_info": {"id": 41719, "num": 1}}],
            }
        )
        self.assertEqual(self._frames(res_ring, 34011)[0]["result"], 50007)
        self.assertEqual(
            self._frames(res_ring, 34009)[0]["reward"], [{"id": 41710, "num": 1}]
        )
        self.assertEqual(self.balance(41710), 1)
        self.assertEqual(self.balance(41719), 1)


if __name__ == "__main__":
    unittest.main()
