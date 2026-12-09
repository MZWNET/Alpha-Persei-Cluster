import os
import unittest
from unittest.mock import patch

import server.network.protocol.codec as codec
from server.domains.commerce.shop import ShopService
from server.network import login_frame_settings
from server.network.login_prewarm import (
    LoginPrewarm,
    _encode_shop,
    _fingerprint,
    _shop_inputs,
)
from server.tests.support.memory import MemoryTests

BASELINE_SHOP = 3
BASELINE_GOODS = 3009005
CAPTURED_ONLY_SHOP = 999999
CAPTURED_ONLY_GOODS = 999999001


class ShopBaselineTests(MemoryTests):
    def test_prewarmed_theme_44_excludes_deprecated_shops(self):
        for shop_id, goods_id in ((BASELINE_SHOP, BASELINE_GOODS), (16, 1600001)):
            self.db.execute(
                "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, limit_num) VALUES(?,?,?,?,?,?,?)",
                (goods_id, shop_id, 2, 2, 31, 100, 5),
            )
        inputs = _shop_inputs(self.db, "321")
        cache = LoginPrewarm()
        self.db.path = "prewarm-test.db"
        key = (os.path.normcase(os.path.abspath(self.db.path)), "321")
        cache._payloads[key] = (_fingerprint(inputs), _encode_shop(inputs))
        payload = cache.shop_payload(self.db, "321")
        shops = codec.decode(payload, "sc_20007")["shop_item_cfg_list"]
        shop_ids = {shop["shop_id"] for shop in shops}
        self.assertIn(BASELINE_SHOP, shop_ids)
        self.assertTrue(shop_ids.isdisjoint({16, 18, 24, 25, 34, 35, 36, 42}))

    def test_captured_login_push_of_first_save_does_not_shape_shop_config(self):
        self.db.execute(
            "INSERT INTO login_push(cmd, header, payload) VALUES(?,?,?)",
            (
                20007,
                b"",
                codec.encode(
                    "sc_20007",
                    {
                        "shop_item_cfg_list": [
                            {"shop_id": CAPTURED_ONLY_SHOP, "goods_list": []}
                        ]
                    },
                ),
            ),
        )
        for shop_id, goods_id in (
            (BASELINE_SHOP, BASELINE_GOODS),
            (CAPTURED_ONLY_SHOP, CAPTURED_ONLY_GOODS),
        ):
            self.db.execute(
                "INSERT INTO shop_goods(goods_id, shop_id, item_id, cost_type, cost_id, cost, limit_num) VALUES(?,?,?,?,?,?,?)",
                (goods_id, shop_id, 2, 2, 31, 100, 5),
            )
        with patch.object(ShopService, "_instance", None):
            shops = ShopService.get_instance(db=self.db).get_shop_cfg_payload("334")[
                "shop_item_cfg_list"
            ]
        shop_ids = {shop["shop_id"] for shop in shops}
        self.assertNotIn(CAPTURED_ONLY_SHOP, shop_ids)
        self.assertIn(BASELINE_SHOP, shop_ids)


class LoginPrewarmSettingsTests(unittest.TestCase):
    def test_prewarm_fingerprint_hit_and_miss(self):
        db = type("DB", (), {"path": "account.db"})()
        cache = LoginPrewarm()
        key = (os.path.normcase(os.path.abspath(db.path)), "334")
        cache._payloads[key] = (_fingerprint({"items": [1]}), b"cached")
        with patch(
            "server.network.login_prewarm._shop_inputs", return_value={"items": [1]}
        ):
            self.assertEqual(cache.shop_payload(db, "334"), b"cached")
        with patch(
            "server.network.login_prewarm._shop_inputs", return_value={"items": [2]}
        ):
            self.assertIsNone(cache.shop_payload(db, "334"))
        self.assertIsNone(cache.shop_payload(db, "321"))

    def test_login_frame_override_validation(self):
        self.assertEqual(
            login_frame_settings.encode_override(12019, {"gift_limit": True}),
            '{"gift_limit":true}',
        )
        with self.assertRaises(ValueError):
            login_frame_settings.encode_override(12019, {"gift_limit": 1})
        with self.assertRaises(ValueError):
            login_frame_settings.encode_override(40021, {"id_list": [1, 1]})

    def test_recharge_stop_id_is_not_suspended_on_login(self):
        suspend_lists = login_frame_settings.DEFAULTS[40035]["sys_supend_list"]
        type1 = next(item for item in suspend_lists if item["type"] == 1)
        self.assertNotIn(901, type1["id_list"])
        self.assertIn(902, type1["id_list"])


if __name__ == "__main__":
    unittest.main()
