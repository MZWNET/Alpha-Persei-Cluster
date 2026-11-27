"""A54: preflight before any debit/effect, real Core/SQL/Inventory/codec."""

import copy
from unittest.mock import patch

import server.domains.inventory.service as inv
from server.tests.support.item import entry
from server.tests.support.item_plan import PlanFixture
from server.tests.support.memory import UID


class PlanTests(PlanFixture):
    def test_invalid_choice_rejected_before_any_debit(self):
        count = len(inv._get_item_usable_cfg()["30009"]["param"])
        for choices in ([0], [count + 1], [1, count + 1]):
            with self.subTest(choices=choices):
                self.preflight_reject([entry(30009, choices=choices)])

    def test_missing_cfg_and_unexecutable_real_config_do_not_consume(self):
        self.preflight_reject([entry(99999991)])
        cfg = copy.deepcopy(inv._get_item_usable_cfg())
        cfg.pop("20001")
        with patch.object(inv, "_ITEM_USABLE_CFG_CACHE", cfg):
            self.preflight_reject([entry(20001)])
        # Existing 404 scalar-link configuration has no implemented effect here.
        self.preflight_reject([entry(20013)])

    def test_later_invalid_entry_does_not_execute_earlier_state_effect(self):
        self.preflight_reject([entry(41101), entry(99999991)])
        self.preflight_reject([entry(20001), entry(30009, choices=[999])])
        self.preflight_reject([entry(90001), entry(99999991)])
        self.preflight_reject([entry(30031), entry(99999991)])

    def test_bad_reward_shapes_and_drop_configuration_rejected(self):
        for param in ([], [[4]], [[4, 0]], [[0, 30]], "broken"):
            cfg = copy.deepcopy(inv._get_item_usable_cfg())
            cfg["20001"]["param"] = param
            with (
                self.subTest(param=param),
                patch.object(inv, "_ITEM_USABLE_CFG_CACHE", cfg),
            ):
                self.preflight_reject([entry(20001)])
        for pool in (
            None,
            {},
            dict(random="broken"),
            dict(random=[[40]]),
            dict(random=[[40, 50, 101]]),
        ):
            drops = copy.deepcopy(inv._get_drop_cfg())
            if pool is None:
                drops.pop("100010")
            else:
                drops["100010"] = pool
            with self.subTest(pool=pool), patch.object(inv, "_DROP_CFG_CACHE", drops):
                self.preflight_reject([entry(30031)])

    def test_registered_beacon_can_succeed_with_no_usable_cfg_or_drops(self):
        cfg = copy.deepcopy(inv._get_item_usable_cfg())
        cfg.pop("41101")
        with patch.object(inv, "_ITEM_USABLE_CFG_CACHE", cfg):
            packet, response = self.use([entry(41101)])
        self.assertEqual(packet["result"], 0)
        self.assertFalse(packet.get("drop_list"))
        self.assertEqual(self.balance(41101), 1)
        self.assertFalse(
            self.db.query("SELECT * FROM mythic_progress_reward WHERE uid=?", (UID,))
        )
        self.assertFalse(
            self.db.query("SELECT * FROM mythic_progress_partition WHERE uid=?", (UID,))
        )
        self.assertEqual(self.db.get("mythic_final_progress", UID)["clear_list"], "[]")
        self.assertLess(response.scs.index(17023), response.scs.index(17013))

    def test_beacon_missing_handler_or_write_after_failure_does_not_consume(self):
        with patch.object(self.db, "reset_mythic_by_beacon", None):
            self.preflight_reject([entry(41101)])
        reset = self.db.reset_mythic_by_beacon

        def broken(uid):
            reset(uid)
            raise RuntimeError("isolated reset failure after state write")

        with patch.object(self.db, "reset_mythic_by_beacon", side_effect=broken):
            self.reject([entry(41101)])
        with patch.object(self.db, "reset_mythic_by_beacon", return_value=False):
            self.reject([entry(41101)])

    def test_sticker_state_effect_and_existing_notification_precede_ack(self):
        packet, response = self.use([entry(90001)])
        self.assertEqual(packet["result"], 0)
        self.assertFalse(packet.get("drop_list"))
        self.assertEqual(self.balance(90001), 1)
        self.assertTrue(
            self.db.query(
                "SELECT 1 FROM chat_sticker WHERE uid=? AND emoji_id=138", (UID,)
            )
        )
        self.assertLess(response.scs.index(12039), response.scs.index(17013))
