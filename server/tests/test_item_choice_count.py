"""A55: ordinary optional boxes choose one index; quantity is item_info.num."""

import server.network.protocol.codec as codec
from server.domains.inventory.service import InventoryService as Inventory
from server.tests.support.item import ItemFixture, entry
from server.tests.support.memory import UID


class ChoiceTests(ItemFixture):
    def test_duplicate_or_distinct_multi_selection_rejected(self):
        for choices in ([1, 1], [1, 2], [1, 1, 2]):
            with self.subTest(choices=choices):
                self.reject([entry(30009, choices=choices)], 2)

    def test_batch_count_scales_one_choice_and_delta_is_absolute(self):
        packet, response = self.use([entry(30009, count=3, choices=[2])])
        self.assertEqual(packet["result"], 0)
        self.assertEqual(
            [(row["id"], row["num"]) for row in packet["drop_list"]], [(11076, 3)]
        )
        self.assertEqual(self.balance(30009), 0)
        self.assertEqual(self.balance(11076), 3)
        delta = next(
            codec.decode(frame["payload"], "sc_17023")
            for frame in response.frames
            if frame["sc"] == 17023
        )
        balances = {row["id"]: row["num"] for row in delta["normal_items"]}
        self.assertEqual((balances[30009], balances[11076]), (0, 3))
        self.assertLess(response.scs.index(17023), response.scs.index(17013))

    def test_invalid_later_selection_has_no_prior_debit_or_reward(self):
        self.reject([entry(20001), entry(30009, choices=[1, 2])], 2)

    def test_direct_api_rejects_multi_selection_and_preserves_notifications(self):
        ctx = self.conn.to_handler_ctx()
        ctx.touched_items = {77}
        before = self.state()
        result = Inventory.use_items(ctx, UID, [entry(30009, choices=[1, 1])])
        self.assertEqual(result["result"], 2)
        self.assertEqual(result["drop_list"], [])
        self.assertEqual(self.state(), before)
        self.assertEqual(ctx.touched_items, {77})

    def test_empty_selection_keeps_legacy_default(self):
        packet, _ = self.use([entry(30009)])
        self.assertEqual(packet["result"], 0)
        self.assertEqual(
            [(r["id"], r["num"]) for r in packet["drop_list"]], [(11075, 1)]
        )
        self.assertEqual(self.balance(30009), 2)
