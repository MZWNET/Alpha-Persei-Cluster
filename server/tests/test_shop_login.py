import time
import unittest
from unittest.mock import patch

import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.domains.commerce.shop import ShopService, reconcile_shop_goods
from server.network.login_prewarm import _shop_inputs
from server.tests.support.memory import UID, MemoryTests

SHOP_ID = 3
CONTRACT_SHOP_ID = 37
MISSING_GOODS = (3009003, 3009004)
HIDDEN_GOODS = (*MISSING_GOODS, 32013)
VALID_GOODS = 3009005
CURRENCY_ID = 31


def _mount_shop_baseline(case, baseline_payload):
    isolated = patch.object(ShopService, "_instance", None)
    isolated.start()
    case.addCleanup(isolated.stop)
    baseline = patch(
        "server.domains.commerce.shop._load_shop_baseline",
        return_value=baseline_payload,
    )
    baseline.start()
    case.addCleanup(baseline.stop)


class ShopLoginTests(MemoryTests):
    def setUp(self):
        super().setUp()
        cfg_goods = [{"goods_id": gid} for gid in (*HIDDEN_GOODS, VALID_GOODS)]
        state_goods = [
            {"goods_id": gid, "buy_times": 0, "next_refresh_timestamp": 0}
            for gid in (*HIDDEN_GOODS, VALID_GOODS)
        ]
        _mount_shop_baseline(
            self,
            {
                "shop_item_cfg_list": [{"shop_id": SHOP_ID, "goods_list": cfg_goods}],
                "shop_item_list": [
                    {
                        "shop_id": SHOP_ID,
                        "refresh_times": 0,
                        "goods_list": state_goods,
                        "is_need_tag": 0,
                    },
                    {
                        "shop_id": CONTRACT_SHOP_ID,
                        "refresh_times": 0,
                        "goods_list": [],
                        "is_need_tag": 0,
                    },
                ],
            },
        )
        for gid in (*HIDDEN_GOODS, VALID_GOODS):
            limit_num = 0 if gid == 32013 else 5
            self.db.execute(
                "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, limit_num) "
                "VALUES(?,?,?,?,?,?,?)",
                (gid, SHOP_ID, 2, 2, CURRENCY_ID, 100, limit_num),
            )

        self.shop = ShopService.get_instance(db=self.db)
        daily = patch.object(self.shop, "get_daily_shop_info", return_value=(0, []))
        daily.start()
        self.addCleanup(daily.stop)

    def shop_from(self, packet, key, shop_id=SHOP_ID):
        shops = packet[key]
        if isinstance(shops, dict):
            shops = [shops]
        return next(s for s in shops if s["shop_id"] == shop_id)

    def purchase_count(self):
        return self.db.query(
            "SELECT COUNT(*) AS n FROM store_purchase WHERE uid=? AND shop_id=?",
            (UID, SHOP_ID),
        )[0]["n"]

    def test_contract_welfare_stays_initialized_across_versions(self):
        for version in ("321", "332", "334"):
            with self.subTest(version=version):
                packet = codec.decode(
                    generator.gen_payload(
                        20009, uid=UID, db=self.db, res_version=version
                    ),
                    "sc_20009",
                )
                shop = self.shop_from(packet, "shop_item_list", CONTRACT_SHOP_ID)
                self.assertEqual(shop.get("goods_list", []), [])

    def test_hidden_and_invalid_seed_goods_are_excluded_and_rejected(self):
        outputs = (
            (
                "sc_20007",
                codec.decode(
                    generator.gen_payload(20007, uid=UID, db=self.db), "sc_20007"
                ),
                "shop_item_cfg_list",
            ),
            (
                "login_prewarm",
                _shop_inputs(self.db, "334"),
                "shop_item_cfg_list",
            ),
            (
                "sc_20009",
                codec.decode(
                    generator.gen_payload(20009, uid=UID, db=self.db), "sc_20009"
                ),
                "shop_item_list",
            ),
            (
                "sc_20005",
                self.shop.get_single_shop_payload(UID, SHOP_ID),
                "changed_shop_info",
            ),
        )
        for name, packet, key in outputs:
            with self.subTest(cmd=name):
                gids = {
                    int(g["goods_id"])
                    for g in self.shop_from(packet, key)["goods_list"]
                }
                self.assertFalse(gids.intersection(HIDDEN_GOODS))
                self.assertIn(VALID_GOODS, gids)

    def test_direct_purchase_of_hidden_goods_is_rejected(self):
        self.db.set_currency(UID, CURRENCY_ID, 100)
        before = self.purchase_count()
        for gid in HIDDEN_GOODS:
            with self.subTest(goods_id=gid):
                result, _ = self.call(
                    20012,
                    dict(
                        shop_id=SHOP_ID,
                        buy_goods_list=[dict(buy_id=gid, buy_num=1)],
                    ),
                    20013,
                )
                self.assertNotEqual(result["result"], 0)
                self.assertEqual(self.balance(CURRENCY_ID), 100)
                self.assertEqual(self.purchase_count(), before)

    def test_reconcile_shop_goods_drops_32013_and_clears_permanent_expiry(self):
        for gid, sid, item_id, limit_num, refresh_cycle in (
            (5000009, 5, 32013, 1, 1),
            (3001080, 3, 34091, 1, 1),
            (4034501, 4, 34501, 1, 4),
            (11000005, 11, 41002, 20, 5),
        ):
            self.db.execute(
                "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, limit_num, refresh_cycle) "
                "VALUES(?,?,?,?,?,?,?,?)",
                (gid, sid, item_id, 0, 32, 0, limit_num, refresh_cycle),
            )
            self.db.upsert(
                "store_purchase",
                UID,
                {
                    "shop_id": sid,
                    "goods_id": gid,
                    "buy_times": 1,
                    "next_refresh_timestamp": 1796900000,
                    "update_ts": 1796800000,
                },
                keys=("uid", "shop_id", "goods_id"),
            )

        reconcile_shop_goods(self.db)

        self.assertEqual(
            self.db.query(
                "SELECT shop_id, goods_id FROM shop_goods WHERE goods_id IN (32013, 5000009)"
            ),
            [{"shop_id": 5, "goods_id": 5000009}],
        )
        expiry_by_gid = {
            int(r["goods_id"]): int(r["next_refresh_timestamp"])
            for r in self.db.query(
                "SELECT goods_id, next_refresh_timestamp FROM store_purchase WHERE uid=?",
                (UID,),
            )
        }
        self.assertEqual(expiry_by_gid[3001080], 0)
        self.assertEqual(expiry_by_gid[5000009], 0)
        self.assertEqual(expiry_by_gid[4034501], 1796900000)
        self.assertEqual(expiry_by_gid[11000005], 1796900000)


class ShopCurrencyAndDiscountTests(MemoryTests):
    def setUp(self):
        super().setUp()
        for iid, itype in (
            (1, 1),
            (5, 1),
            (24, 1),
            (30, 1),
            (31, 1),
            (32, 1),
            (38, 1),
            (20002, 4),
            (30040, 5),
            (40103, 4),
            (40203, 4),
            (1037011, 14),
        ):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,?)",
                (iid, itype),
            )
        _mount_shop_baseline(
            self,
            {
                "shop_item_cfg_list": [
                    {
                        "shop_id": SHOP_ID,
                        "goods_list": [
                            {
                                "goods_id": 3000048,
                                "shop_sort": 48,
                                "description": 34002,
                                "cost_type": 1,
                                "cost_id": 0,
                                "cost": 0,
                                "cheap_cost_id": 4100030,
                                "cheap_cost": 1,
                                "discount": 55,
                                "limit_num": 1,
                            },
                            {
                                "goods_id": 3001011,
                                "shop_sort": 988,
                                "description": 34022,
                                "cost_type": 0,
                                "cost_id": 32,
                                "cost": 0,
                                "cheap_cost_id": 32,
                                "cheap_cost": 300,
                                "discount": 17,
                                "limit_num": 1,
                            },
                            {
                                "goods_id": 3001080,
                                "shop_sort": 989,
                                "description": 34091,
                                "cost_type": 0,
                                "cost_id": 32,
                                "cost": 0,
                                "cheap_cost_id": 0,
                                "cheap_cost": 0,
                                "discount": 0,
                                "limit_num": 1,
                                "refresh_cycle": 1,
                            },
                            {
                                "goods_id": 3009999,
                                "shop_sort": 990,
                                "description": 20002,
                                "cost_type": 0,
                                "cost_id": 5,
                                "cost": 10,
                                "cheap_cost_id": 0,
                                "cheap_cost": 0,
                                "discount": 0,
                                "limit_num": 1,
                                "refresh_cycle": 1,
                            },
                        ],
                    },
                    {"shop_id": 16, "goods_list": []},
                ],
                "shop_item_list": [
                    {
                        "shop_id": SHOP_ID,
                        "refresh_times": 0,
                        "goods_list": [],
                        "is_need_tag": 0,
                    },
                    {
                        "shop_id": 16,
                        "refresh_times": 0,
                        "goods_list": [],
                        "is_need_tag": 0,
                    },
                ],
            },
        )
        self.db.execute(
            "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, cheap_cost, discount, limit_num, detail_json) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (
                3000048,
                SHOP_ID,
                34002,
                2,
                31,
                300,
                0,
                30,
                1,
                '{"description": 34002, "cheap_cost_id": 4100030}',
            ),
        )
        self.db.execute(
            "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, cheap_cost, discount, limit_num, detail_json) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (
                3001011,
                SHOP_ID,
                34022,
                0,
                32,
                0,
                300,
                17,
                1,
                '{"description": 34022, "cheap_cost_id": 32}',
            ),
        )
        self.db.execute(
            "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, cheap_cost, discount, limit_num, refresh_cycle, detail_json) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (
                3001080,
                SHOP_ID,
                34091,
                0,
                32,
                0,
                0,
                0,
                1,
                1,
                '{"description": 34091}',
            ),
        )
        self.db.execute(
            "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, cheap_cost, discount, limit_num, refresh_cycle, detail_json) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (
                3009999,
                SHOP_ID,
                20002,
                0,
                5,
                10,
                0,
                0,
                1,
                1,
                '{"description": 20002}',
            ),
        )
        self.db.execute(
            "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, cheap_cost, discount, limit_num, detail_json) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (
                16000001,
                16,
                1037011,
                2,
                24,
                98,
                0,
                0,
                1,
                '{"description": 1037011}',
            ),
        )
        self.shop = ShopService.get_instance(db=self.db)

    def _goods_map(self, payload):
        return {
            int(g["goods_id"]): g
            for s in payload["shop_item_cfg_list"]
            for g in s["goods_list"]
        }

    def test_flower_currency_and_stale_rmb_discount_normalization(self):
        for source_name, payload in (
            ("get_shop_cfg_payload", self.shop.get_shop_cfg_payload("334")),
            ("login_prewarm", _shop_inputs(self.db, "334")),
        ):
            with self.subTest(source=source_name):
                goods = self._goods_map(payload)
                g_3000048 = goods[3000048]
                self.assertEqual(g_3000048["cost_id"], 32)
                self.assertEqual(g_3000048["cost"], 300)
                self.assertEqual(g_3000048["cheap_cost_id"], 0)
                self.assertEqual(g_3000048["cheap_cost"], 0)
                self.assertEqual(g_3000048["discount"], 0)

                g_3001011 = goods[3001011]
                self.assertEqual(g_3001011["cost"], 0)
                self.assertEqual(g_3001011["cheap_cost_id"], 32)
                self.assertEqual(g_3001011["cheap_cost"], 300)
                self.assertEqual(g_3001011["discount"], 17)
                self.assertEqual(goods[3009999]["cost_id"], 5)

    def test_purchase_converted_flower_pack_from_ios_flower_bucket(self):
        self.db.set_currency(UID, 31, 0)
        self.db.set_currency(UID, 30, 300)
        result, _ = self.call(
            20012,
            dict(shop_id=SHOP_ID, buy_goods_list=[dict(buy_id=3000048, buy_num=1)]),
            20013,
        )
        self.assertEqual(result["result"], 0)
        self.assertEqual(self.balance(30), 0)
        self.assertEqual(self.balance(38), 3)
        self.assertEqual(self.balance(40103), 10)
        self.assertEqual(self.balance(40203), 10)

    def test_purchase_discounted_flower_pack(self):
        self.db.set_currency(UID, 32, 100)
        self.db.set_currency(UID, 30, 200)
        result, _ = self.call(
            20012,
            dict(shop_id=SHOP_ID, buy_goods_list=[dict(buy_id=3001011, buy_num=1)]),
            20013,
        )
        self.assertEqual(result["result"], 0)
        self.assertEqual(self.balance(32), 0)
        self.assertEqual(self.balance(30), 0)
        subs = self.db.query(
            "SELECT goods_id, desc_id, remain_days FROM user_periodic_gift WHERE uid=?",
            (UID,),
        )
        self.assertEqual(
            [(r["goods_id"], r["desc_id"], r["remain_days"]) for r in subs],
            [(3001011, 34022, 6)],
        )

    def test_purchase_cost_type_2_voucher_pack_deducts_voucher_not_diamond(self):
        self.db.set_currency(UID, 1, 50)
        self.db.set_currency(UID, 24, 98)
        result, _ = self.call(
            20012,
            dict(shop_id=16, buy_goods_list=[dict(buy_id=16000001, buy_num=1)]),
            20013,
        )
        self.assertEqual(result["result"], 0)
        self.assertEqual(self.balance(24), 0)
        self.assertEqual(self.balance(1), 50)
        self.assertEqual(self.balance(1037011), 1)

    def test_permanent_free_gift_persists_past_24_hours(self):
        result, _ = self.call(
            20012,
            dict(shop_id=SHOP_ID, buy_goods_list=[dict(buy_id=3001080, buy_num=1)]),
            20013,
        )
        self.assertEqual(result["result"], 0)
        self.assertEqual(self.balance(38), 1)
        self.assertEqual(self.balance(30040), 1)
        rows = self.db.query(
            "SELECT buy_times, next_refresh_timestamp FROM store_purchase WHERE uid=? AND shop_id=? AND goods_id=3001080",
            (UID, SHOP_ID),
        )
        self.assertEqual(
            [(r["buy_times"], r["next_refresh_timestamp"]) for r in rows],
            [(1, 0)],
        )

        later = int(time.time()) + 172800
        self.shop.on_time_tick(self.conn, UID, now_ts=later)
        with patch("server.domains.commerce.shop.time.time", return_value=later):
            shop_data = self.shop.get_shop_data_payload(UID, "334")["shop_item_list"]
            single_data = self.shop.get_single_shop_payload(UID, SHOP_ID)[
                "changed_shop_info"
            ]
        shop3 = next(s for s in shop_data if s["shop_id"] == SHOP_ID)
        for goods_list in (shop3["goods_list"], single_data["goods_list"]):
            gift = next(g for g in goods_list if g["goods_id"] == 3001080)
            self.assertEqual(
                (gift["buy_times"], gift["next_refresh_timestamp"]), (1, 0)
            )

        again, _ = self.call(
            20012,
            dict(shop_id=SHOP_ID, buy_goods_list=[dict(buy_id=3001080, buy_num=1)]),
            20013,
        )
        self.assertNotEqual(again["result"], 0)
        self.assertEqual(self.balance(38), 1)
        self.assertEqual(self.balance(30040), 1)


if __name__ == "__main__":
    unittest.main()
