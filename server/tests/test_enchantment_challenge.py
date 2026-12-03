import datetime
from unittest.mock import patch

import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.domains.challenges.enchantment import snapshot, valid_groups
from server.engine.timer_listeners import on_enchantment_challenge_daily_reset
from server.tests.support.memory import UID, MemoryTests


class EnchantmentChallengeTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.execute("UPDATE users SET exp=? WHERE uid=?", (1000000000, UID))
        self.db.execute(
            "INSERT INTO currency(uid,id,num) VALUES(?,?,?)", (UID, 1, 1000)
        )
        clock = patch(
            "server.domains.challenges.enchantment.time.time", return_value=1767301199
        )
        self.clock = clock.start()
        self.addCleanup(clock.stop)

    def test_refresh_costs_and_persisted_state(self):
        initial, _ = self.call(42002, {}, 42001)
        self.assertEqual(initial["free_refreshed_times"], 2)
        self.assertTrue(valid_groups(initial["enchantment_battle_list"]))
        self.assertNotEqual(
            self.call(42004, {"refresh_type": 2}, 42005)[0].get("result", 0), 0
        )
        previous = initial["enchantment_battle_list"]
        for remaining in (1, 0):
            packet, _ = self.call(42004, {"refresh_type": 1}, 42005)
            self.assertEqual(packet.get("result", 0), 0)
            groups = packet["enchantment_battle_list"]
            self.assertTrue(valid_groups(groups))
            self.assertFalse(set(previous) & set(groups))
            self.assertEqual(snapshot(self.db, UID)["free_refreshed_times"], remaining)
            previous = groups
        self.assertNotEqual(
            self.call(42004, {"refresh_type": 1}, 42005)[0].get("result", 0), 0
        )
        for balance in (990, 970):
            packet, response = self.call(42004, {"refresh_type": 2}, 42005)
            self.assertEqual(packet.get("result", 0), 0)
            self.assertIn(17023, response.scs)
            self.assertEqual(self.balance(1), balance)
        state = snapshot(self.db, UID)
        self.assertEqual(state["all_buy_refreshed_times"], 2)
        login = codec.decode(
            generator.gen_payload(42001, uid=UID, db=self.db), "sc_42001"
        )
        self.assertEqual(
            login["enchantment_battle_list"], state["enchantment_battle_list"]
        )
        for _ in range(8):
            self.assertEqual(
                self.call(42004, {"refresh_type": 2}, 42005)[0].get("result", 0), 0
            )
        self.assertEqual(self.balance(1), 450)
        self.assertNotEqual(
            self.call(42004, {"refresh_type": 2}, 42005)[0].get("result", 0), 0
        )
        self.assertEqual(self.balance(1), 450)

    def test_level_gate_and_failed_payment_leave_state_unchanged(self):
        self.db.execute("UPDATE users SET exp=0 WHERE uid=?", (UID,))
        state = snapshot(self.db, UID)
        self.assertNotEqual(
            self.call(42004, {"refresh_type": 1}, 42005)[0].get("result", 0), 0
        )
        self.assertEqual(snapshot(self.db, UID), state)
        self.db.execute("UPDATE users SET exp=? WHERE uid=?", (1000000000, UID))
        for _ in range(2):
            self.assertEqual(
                self.call(42004, {"refresh_type": 1}, 42005)[0].get("result", 0), 0
            )
        self.db.execute("UPDATE currency SET num=0 WHERE uid=? AND id=1", (UID,))
        state = snapshot(self.db, UID)
        self.assertNotEqual(
            self.call(42004, {"refresh_type": 2}, 42005)[0].get("result", 0), 0
        )
        self.assertEqual(snapshot(self.db, UID), state)
        self.assertEqual(self.balance(1), 0)

    def test_utc8_reset_push_and_login_settlement(self):
        before = int(
            datetime.datetime(
                2026, 1, 1, 20, 59, 59, tzinfo=datetime.timezone.utc
            ).timestamp()
        )
        self.clock.return_value = before
        self.call(42004, {"refresh_type": 1}, 42005)
        self.assertEqual(
            snapshot(self.db, UID, now_ts=before)["free_refreshed_times"], 1
        )
        ctx = self.conn.to_handler_ctx()
        ctx.is_login_settlement = True
        on_enchantment_challenge_daily_reset(ctx, UID, now_ts=before + 1)
        self.assertEqual(ctx.pop_pending_frames(), [])
        ctx.is_login_settlement = False
        on_enchantment_challenge_daily_reset(ctx, UID, now_ts=before + 1)
        frames = ctx.pop_pending_frames()
        self.assertEqual([frame.cmd for frame in frames], [42001])
        state = codec.decode(frames[0].payload, "sc_42001")
        self.assertEqual(state["free_refreshed_times"], 2)
        self.assertEqual(state.get("all_buy_refreshed_times", 0), 0)
        self.assertTrue(valid_groups(state["enchantment_battle_list"]))
        self.assertEqual(
            snapshot(self.db, UID, now_ts=before + 1)["enchantment_battle_list"],
            state["enchantment_battle_list"],
        )
