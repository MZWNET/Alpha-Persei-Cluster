import time

from server.tests.support.memory import UID, MemoryTests


class RegressionTests(MemoryTests):
    def test_sign_cannot_grant_twice(self):
        now = int(time.time())
        self.db.upsert(
            "regression",
            UID,
            {"return_vs_id": 1, "end_ts": now + 86400, "receive_sign_index": 2},
        )
        first, _ = self.call(62012, {"index": 1}, 62013)
        self.assertEqual(first.get("result", 0), 0)
        self.assertEqual(self.balance(38), 1)
        again, _ = self.call(62012, {"index": 1}, 62013)
        self.assertNotEqual(again.get("result", 0), 0)
        self.assertEqual(self.balance(38), 1)
        row = self.db.get("regression", UID)
        self.assertEqual(row["received_sign_list"], "[23001]")
        self.assertEqual(row["receive_sign_index"], 1)

    def test_retrieval_outside_window_does_not_consume_credit(self):
        now = int(time.time())
        self.db.upsert(
            "regression",
            UID,
            {"return_vs_id": 1, "end_ts": now - 1, "return_level": 30, "find_time": 1},
        )
        result, _ = self.call(62016, {}, 62017)
        self.assertNotEqual(result.get("result", 0), 0)
        self.assertEqual(self.db.get("regression", UID)["find_time"], 1)
        self.assertEqual(self.balance(40103), 0)
