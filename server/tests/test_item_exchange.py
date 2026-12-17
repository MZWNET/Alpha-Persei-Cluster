"""Tests for cs_15022 / sc_15023 item synthesis, decomposition, and exchange"""

import server.network.protocol.codec as codec
from server.domains.inventory.service import InventoryService as Inventory
from server.tests.support.memory import UID, MemoryTests

ITEM_CATALOG_ROWS = (
    (4, 1),
    (54018, 1),
    (30012, 10),
    (30013, 10),
    (30014, 10),
    (30015, 10),
)


class ItemExchangeTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.executemany(
            "INSERT OR REPLACE INTO item_catalog(id, type) VALUES(?, ?)",
            ITEM_CATALOG_ROWS,
        )

    def exchange(self, exchange_id, num):
        return self.call(15022, {"exchange_id": exchange_id, "num": num}, 15023)

    def delta_balances(self, response):
        delta = next(
            codec.decode(frame["payload"], "sc_17023")
            for frame in response.frames
            if frame["sc"] == 17023
        )
        return {row["id"]: row["num"] for row in delta["normal_items"]}

    def test_gift_synthesis_consumes_material_grants_target_and_pushes_delta_before_ack(
        self,
    ):
        Inventory.grant_item(self.db, UID, 30013, 32)
        packet, response = self.exchange(3001401, 16)
        self.assertEqual(packet["result"], 0)
        self.assertEqual(
            [(row["id"], row["num"]) for row in packet["reward_list"]],
            [(30014, 16)],
        )
        self.assertEqual(self.balance(30013), 0)
        self.assertEqual(self.balance(30014), 16)
        self.assertEqual(response.scs, [17023, 15023])
        self.assertEqual(self.delta_balances(response), {30013: 0, 30014: 16})

    def test_gift_decomposition_leaves_remainder_and_returns_two_per_unit(self):
        Inventory.grant_item(self.db, UID, 30014, 7)
        packet, response = self.exchange(3001402, 5)
        self.assertEqual(packet["result"], 0)
        self.assertEqual(
            [(row["id"], row["num"]) for row in packet["reward_list"]],
            [(30013, 10)],
        )
        self.assertEqual(self.balance(30014), 2)
        self.assertEqual(self.balance(30013), 10)
        self.assertEqual(response.scs, [17023, 15023])
        self.assertEqual(self.delta_balances(response), {30014: 2, 30013: 10})

    def test_fatigue_exchange_pushes_delta_and_fatigue_timestamp_before_ack(self):
        self.db.set_currency(UID, 4, 100)
        packet, response = self.exchange(6010114, 3)
        self.assertEqual(packet["result"], 0)
        self.assertEqual(
            [(row["id"], row["num"]) for row in packet["reward_list"]],
            [(54018, 3)],
        )
        self.assertEqual(self.balance(4), 70)
        self.assertEqual(self.balance(54018), 3)
        self.assertEqual(response.scs, [17023, 17025, 15023])
        self.assertEqual(self.delta_balances(response), {4: 70, 54018: 3})

    def test_invalid_params_and_insufficient_balance_reject_without_mutation(self):
        Inventory.grant_item(self.db, UID, 30013, 32)
        for exchange_id, num, expected_code in (
            (9999999, 1, 2),
            (3001401, 0, 2),
            (3001401, 17, 3),
        ):
            with self.subTest(exchange_id=exchange_id, num=num):
                packet, response = self.exchange(exchange_id, num)
                self.assertEqual(packet["result"], expected_code)
                self.assertEqual(response.scs, [15023])
                self.assertEqual(self.balance(30013), 32)
                self.assertEqual(self.balance(30014), 0)
