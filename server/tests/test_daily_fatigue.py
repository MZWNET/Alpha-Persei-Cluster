"""Daily fatigue 05:00 game-day window and status reset tests."""

import datetime
import unittest
from unittest.mock import patch

import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.tests.support.memory import UID, MemoryTests


def stamp(value):
    return int(datetime.datetime.fromisoformat(value + "+08:00").timestamp())


class DailyFatigueTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.now = stamp("2026-12-11T10:30:00")
        clock = patch("time.time", side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.db.set_currency(UID, 4, 100)

    def status(self):
        pkt = codec.decode(
            generator.gen_payload(12045, uid=UID, db=self.db), "sc_12045"
        )
        return {
            item["type"]: item["is_got"] for item in pkt["daily_fatigue_dessert_list"]
        }

    def claim(self, dessert_type):
        return self.call(12046, {"type": dessert_type}, 12047)

    def test_before_eleven_rejects_and_reports_unclaimed(self):
        for ts in ("2026-12-11T10:30:00", "2026-12-11T11:00:00"):
            with self.subTest(ts=ts):
                self.now = stamp(ts)
                self.assertEqual(self.status(), {11: False, 18: False})
                before = self.balance(4)
                for dessert_type in (11, 18):
                    pkt, resp = self.claim(dessert_type)
                    self.assertEqual(pkt["result"], 2)
                    self.assertEqual(resp.scs, [12047])
                    self.assertEqual(self.balance(4), before)

    def test_afternoon_claims_morning_and_is_idempotent(self):
        self.now = stamp("2026-12-11T15:27:36")
        before = self.balance(4)
        pkt, resp = self.claim(11)
        self.assertEqual(pkt["result"], 0)
        self.assertEqual(self.balance(4), before + 60)
        self.assertEqual(self.status(), {11: True, 18: False})
        s45 = next(
            codec.decode(f["payload"], "sc_12045")
            for f in resp.frames
            if f["sc"] == 12045
        )
        self.assertEqual(
            {i["type"]: i["is_got"] for i in s45["daily_fatigue_dessert_list"]},
            {11: True, 18: False},
        )

        dup_pkt, _ = self.claim(11)
        self.assertEqual(dup_pkt["result"], 0)
        self.assertEqual(self.balance(4), before + 60)

        self.now = stamp("2026-12-11T18:00:00")
        pkt18, resp18 = self.claim(18)
        self.assertEqual(pkt18["result"], 2)
        self.assertEqual(resp18.scs, [12047])
        self.assertEqual(self.balance(4), before + 60)

    def test_post_midnight_before_five_keeps_game_day_and_allows_evening_claim(self):
        cases = (
            (
                "2026-12-11T15:27:36",
                "2026-12-12T03:27:00",
                "2026-12-11",
                "2026-12-12",
            ),
            (
                "2026-12-31T15:27:36",
                "2027-01-01T03:27:00",
                "2026-12-31",
                "2027-01-01",
            ),
        )
        for afternoon, post_midnight, game_date, next_date in cases:
            with self.subTest(game_date=game_date):
                self.db.execute("DELETE FROM daily_fatigue WHERE uid=?", (UID,))
                self.now = stamp(afternoon)
                self.assertEqual(self.claim(11)[0]["result"], 0)

                self.now = stamp(post_midnight)
                self.assertEqual(self.status(), {11: True, 18: False})
                before = self.balance(4)
                pkt18, _ = self.claim(18)
                self.assertEqual(pkt18["result"], 0)
                self.assertEqual(self.balance(4), before + 60)
                self.assertEqual(self.status(), {11: True, 18: True})

                rows = self.db.query(
                    "SELECT type, date_str FROM daily_fatigue WHERE uid=? ORDER BY type",
                    (UID,),
                )
                self.assertEqual(
                    [(r["type"], r["date_str"]) for r in rows],
                    [(11, game_date), (18, game_date)],
                )

                self.now = stamp(next_date + "T05:00:00")
                self.assertEqual(self.status(), {11: False, 18: False})
                for dessert_type in (11, 18):
                    self.assertEqual(self.claim(dessert_type)[0]["result"], 2)

                self.now = stamp(next_date + "T11:00:01")
                self.assertEqual(self.claim(11)[0]["result"], 0)
                self.assertEqual(self.claim(18)[0]["result"], 2)
                self.now = stamp(next_date + "T18:00:01")
                self.assertEqual(self.claim(18)[0]["result"], 0)
                self.assertEqual(self.status(), {11: True, 18: True})


if __name__ == "__main__":
    unittest.main(verbosity=2)
