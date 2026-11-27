"""A57/A58: real acquisition/draw operations and codec, memory databases only."""

import json
from unittest.mock import patch

from server.domains.heroes.codec import initial_hero_row
from server.domains.inventory.service import InventoryService as Inventory
from server.engine.event_bus import bus
from server.tests.support.draw import HERO, AcquisitionFixture
from server.tests.support.item import entry
from server.tests.support.memory import UID


class AcquisitionTests(AcquisitionFixture):
    def test_missing_row_gets_complete_initial_hero_and_portrait(self):
        with (
            self.bundle([[HERO, 1]]),
            patch.object(bus, "emit", wraps=bus.emit) as emitted,
        ):
            packet, response = self.use([entry(30009)])
        self.assertEqual(packet["result"], 0)
        hero = self.db.get("hero", UID, "AND id=?", (HERO,))
        self.assertEqual((hero["unlock"], hero["level"], hero["star"]), (1, 1, 300))
        self.assertTrue(json.loads(hero["skill_list"]))
        self.assertEqual(self.balance(11075), 0)
        self.assertEqual(len(self.unlock_events(emitted)), 1)
        portrait = self.unlock_events(emitted)[0].kwargs["portrait_id"]
        self.assertTrue(
            self.db.query(
                "SELECT 1 FROM player_card WHERE uid=? AND kind='portrait' AND item_id=? AND obtained=1",
                (UID, portrait),
            )
        )
        self.assert_hero_delta(response)

    def test_locked_row_is_acquired_without_resetting_progression(self):
        before = self.locked()
        with (
            self.bundle([[HERO, 1]]),
            patch.object(bus, "emit", wraps=bus.emit) as emitted,
        ):
            packet, response = self.use([entry(30009)])
        self.assertEqual(packet["result"], 0)
        hero = self.db.get("hero", UID, "AND id=?", (HERO,))
        self.assertEqual(hero["unlock"], 1)
        for key in (
            "level",
            "star",
            "exp",
            "skill_list",
            "weapon_exp",
            "is_favorite",
            "trust_level",
            "trust_exp",
        ):
            self.assertEqual(hero[key], before[key], key)
        self.assertEqual(self.balance(11075), 0)
        self.assertEqual(len(self.unlock_events(emitted)), 1)
        self.assert_hero_delta(response)

    def test_empty_locked_placeholder_receives_missing_defaults(self):
        self.db.upsert(
            "hero",
            UID,
            dict(
                id=HERO,
                unlock=0,
                level=0,
                star=0,
                using_skin=0,
                battle_using_skin=0,
                skill_list="[]",
            ),
            keys=("uid", "id"),
        )
        with self.bundle([[HERO, 1]]):
            packet, response = self.use([entry(30009)])
        self.assertEqual(packet["result"], 0)
        hero = self.db.get("hero", UID, "AND id=?", (HERO,))
        self.assertEqual(
            (
                hero["unlock"],
                hero["level"],
                hero["star"],
                hero["using_skin"],
                hero["battle_using_skin"],
            ),
            (1, 1, 300, HERO, HERO),
        )
        self.assertTrue(json.loads(hero["skill_list"]))
        self.assert_hero_delta(response)

    def test_mixed_first_and_duplicate_rewards_match_assets(self):
        for owned in (False, True):
            for count in (1, 2):
                with self.subTest(owned=owned, count=count):
                    self.db.execute(
                        "DELETE FROM hero WHERE uid=? AND id=?", (UID, HERO)
                    )
                    if owned:
                        self.db.upsert(
                            "hero", UID, initial_hero_row(HERO, 300), keys=("uid", "id")
                        )
                    self.db.execute(
                        "INSERT OR REPLACE INTO hero_piece(uid,hero_id,num) VALUES(?,?,7)",
                        (UID, HERO),
                    )
                    self.db.execute(
                        "UPDATE material SET num=3 WHERE uid=? AND id=30009", (UID,)
                    )
                    with (
                        self.bundle([[HERO, count], [11075, 5]]),
                        patch.object(bus, "emit", wraps=bus.emit) as emitted,
                    ):
                        packet, response = self.use([entry(30009)])
                    self.assertEqual(packet["result"], 0)
                    pieces = 5 + 30 * (count if owned else count - 1)
                    expected = {11075: pieces}
                    if not owned:
                        expected[HERO] = 1
                    self.assertEqual(
                        {r["id"]: r["num"] for r in packet["drop_list"]}, expected
                    )
                    self.assertEqual(self.balance(11075), 7 + pieces)
                    self.assertEqual(
                        len(self.unlock_events(emitted)), 0 if owned else 1
                    )
                    self.assert_hero_delta(response)

    def test_same_hero_in_separate_reward_lines_is_counted_per_copy(self):
        with self.bundle([[HERO, 1], [HERO, 2]]):
            packet, _ = self.use([entry(30009)])
        self.assertEqual(
            {r["id"]: r["num"] for r in packet["drop_list"]}, {HERO: 1, 11075: 60}
        )
        self.assertEqual(self.balance(11075), 60)

    def test_acquisition_ack_failure_rolls_back_then_retry_unlocks_once(self):
        self.locked()
        before = self.state()
        ctx = self.conn.to_handler_ctx()
        encode = ctx.codec_encode
        with (
            self.bundle([[HERO, 2]]),
            patch.object(
                ctx,
                "codec_encode",
                side_effect=lambda n, d: None if n == "sc_17013" else encode(n, d),
            ),
        ):
            self.reject([entry(30009)])
        self.assertEqual(self.state(), before)
        with self.bundle([[HERO, 2]]):
            packet, _ = self.use([entry(30009)])
        self.assertEqual(
            {r["id"]: r["num"] for r in packet["drop_list"]}, {HERO: 1, 11075: 30}
        )

    def test_draw_s_a_b_locked_rows_are_new_acquisitions(self):
        for rank, hid in (("S", HERO), ("A", 1011), ("B", 1084)):
            with self.subTest(rank=rank):
                self.locked(hid)
                with patch.object(bus, "emit", wraps=bus.emit) as emitted:
                    packet, response = self.draw_one(rank)
                self.assertEqual(packet["result"], 0)
                self.assertEqual(packet["item"][0]["id"], hid)
                hero = self.db.get("hero", UID, "AND id=?", (hid,))
                self.assertEqual(
                    (hero["unlock"], hero["level"], hero["exp"]), (1, 37, 77)
                )
                self.assertEqual(self.balance(hid + 10000), 0)
                self.assertEqual(len(self.unlock_events(emitted)), 1)
                self.assert_hero_delta(response, hid)
                with patch.object(bus, "emit", wraps=bus.emit) as emitted:
                    packet, response = self.draw_one(rank)
                expected = {"S": 30, "A": 18, "B": 10}[rank]
                self.assertEqual(packet["result"], 0)
                self.assertEqual(
                    (packet["item"][0]["id"], packet["item"][0]["num"]),
                    (hid + 10000, expected),
                )
                self.assertEqual(self.balance(hid + 10000), expected)
                self.assertEqual(len(self.unlock_events(emitted)), 0)

    def test_draw_grant_failure_rolls_back_locked_hero_and_ticket(self):
        self.locked()
        before = self.state()
        grant = Inventory.grant_item

        def broken(*args, **kwargs):
            grant(*args, **kwargs)
            raise RuntimeError("isolated failure after hero acquisition")

        with patch.object(Inventory, "grant_item", side_effect=broken):
            packet, _ = self.draw_one()
        self.assertNotEqual(packet["result"], 0)
        self.assertEqual(self.state(), before)
        packet, _ = self.draw_one()
        self.assertEqual(packet["result"], 0)
        self.assertEqual(packet["item"][0]["id"], HERO)
        self.assertEqual(self.balance(38), 29)

    def test_ten_draws_unlock_once_then_convert_and_keep_existing_pieces(self):
        self.locked()
        self.db.execute(
            "INSERT INTO hero_piece(uid,hero_id,num) VALUES(?,?,7)", (UID, HERO)
        )
        with patch.object(bus, "emit", wraps=bus.emit) as emitted:
            packet, response = self.draw_one(count=10)
        self.assertEqual(packet["result"], 0)
        self.assertEqual([row["id"] for row in packet["item"]], [HERO] + [11075] * 9)
        self.assertEqual(self.balance(11075), 277)
        self.assertEqual(self.balance(38), 20)
        self.assertEqual(len(self.unlock_events(emitted)), 1)
        self.assert_hero_delta(response)
