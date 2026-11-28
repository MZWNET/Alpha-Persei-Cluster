import unittest
from unittest.mock import patch

import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.domains.commerce.shop import ShopService
from server.tests.support.memory import UID, MemoryTests

SHOP_ID = 3
CONTRACT_SHOP_ID = 37
MISSING_GOODS = (3009003, 3009004)
VALID_GOODS = 3009005
CURRENCY_ID = 31


class ShopLoginTests(MemoryTests):
    def setUp(self):
        super().setUp()
        for attr in ("_instance", "_SHOP_CFG_BASE_TEMPLATE", "_SHOP_BASE_TEMPLATE"):
            isolated = patch.object(ShopService, attr, None)
            isolated.start()
            self.addCleanup(isolated.stop)

        cfg_goods = [{"goods_id": gid} for gid in (*MISSING_GOODS, VALID_GOODS)]
        state_goods = [
            {"goods_id": gid, "buy_times": 0, "next_refresh_timestamp": 0}
            for gid in (*MISSING_GOODS, VALID_GOODS)
        ]
        self.db.execute(
            "INSERT INTO login_push(cmd, header, payload) VALUES(?,?,?)",
            (
                20007,
                b"",
                codec.encode(
                    "sc_20007",
                    {
                        "shop_item_cfg_list": [
                            {"shop_id": SHOP_ID, "goods_list": cfg_goods}
                        ]
                    },
                ),
            ),
        )
        self.db.execute(
            "INSERT INTO login_push(cmd, header, payload) VALUES(?,?,?)",
            (
                20009,
                b"",
                codec.encode(
                    "sc_20009",
                    {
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
                        ]
                    },
                ),
            ),
        )
        for gid in (*MISSING_GOODS, VALID_GOODS):
            self.db.execute(
                "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, limit_num) "
                "VALUES(?,?,?,?,?,?,?)",
                (gid, SHOP_ID, 2, 2, CURRENCY_ID, 100, 5),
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

    def test_missing_resource_goods_are_hidden_from_all_shop_outputs(self):
        outputs = (
            (
                "sc_20007",
                codec.decode(
                    generator.gen_payload(20007, uid=UID, db=self.db), "sc_20007"
                ),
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
                self.assertFalse(gids.intersection(MISSING_GOODS))
                self.assertIn(VALID_GOODS, gids)

    def test_direct_purchase_of_missing_resource_goods_is_rejected(self):
        self.db.set_currency(UID, CURRENCY_ID, 100)
        before = self.purchase_count()
        for gid in MISSING_GOODS:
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


if __name__ == "__main__":
    unittest.main()
