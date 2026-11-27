import copy
import json
from contextlib import contextmanager
from unittest.mock import patch

import server.domains.gacha.draw as draw
import server.domains.inventory.service as inv
import server.network.protocol.codec as codec
from server.domains.heroes.codec import initial_hero_row
from server.engine.event_bus import Events
from server.tests.support.item import ItemFixture
from server.tests.support.memory import UID

HERO = 1075


class AcquisitionFixture(ItemFixture):
    def setUp(self):
        super().setUp()
        for hid, star in ((1075, 300), (1011, 200), (1084, 100)):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,2)", (hid,)
            )
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,3)",
                (hid + 10000,),
            )
            self.db.execute(
                "INSERT OR REPLACE INTO hero_cfg(hero_id,unlock_star,name) VALUES(?,?,?)",
                (hid, star, "probe"),
            )
            from server.domains.peripherals.rules import skin_portrait_config

            portrait = skin_portrait_config()[str(hid)]["portrait_id"]
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,11)", (portrait,)
            )
        self.svc = draw.DrawService.__new__(draw.DrawService)
        self.svc.db = self.db
        self.svc._pool_up_cfg = {"10001": dict(up_s=HERO, up_a=[1011])}
        self.svc._init_db_schema()
        owner = patch.object(draw.DrawService, "_instance", self.svc)
        owner.start()
        self.addCleanup(owner.stop)
        self.db.execute(
            "INSERT INTO draw_pool(pool_id,detail_json) VALUES(10001,?)",
            (
                json.dumps(
                    dict(pool_type=6, cost_once=[38, 1], cost_ten_times=[38, 10])
                ),
            ),
        )
        self.db.set_currency(UID, 38, 30)

    def state(self):
        result = super().state()
        for table in ("hero", "backhome_hero", "draw_state", "draw_record"):
            result[table] = self.db.query("SELECT * FROM " + table + " ORDER BY rowid")
        return result

    @contextmanager
    def bundle(self, rewards):
        cfg = copy.deepcopy(inv._get_item_usable_cfg())
        cfg["30009"].update(sub_type=501, param=rewards)
        with patch.object(inv, "_ITEM_USABLE_CFG_CACHE", cfg):
            yield

    def locked(self, hid=HERO):
        self.db.upsert(
            "hero",
            UID,
            dict(
                id=hid,
                unlock=0,
                level=37,
                star=300,
                exp=77,
                is_favorite=1,
                trust_level=3,
                trust_exp=200,
                weapon_exp=123,
                skill_list=initial_hero_row(hid, 300)["skill_list"],
            ),
            keys=("uid", "id"),
        )
        return self.db.get("hero", UID, "AND id=?", (hid,))

    def unlock_events(self, emitted):
        return [
            call
            for call in emitted.call_args_list
            if call.args and call.args[0] == Events.HERO_UNLOCK
        ]

    def assert_hero_delta(self, response, hid=HERO):
        packets = [
            codec.decode(f["payload"], "sc_14007")["hero"]
            for f in response.frames
            if f["sc"] == 14007
        ]
        matching = [p for p in packets if p["hero_base_info"]["id"] == hid]
        self.assertTrue(matching)
        self.assertTrue(all(p["unlock"] == 1 for p in matching))
        self.assertNotIn(14009, response.scs)

    def draw_one(self, rank="S", count=1):
        ssr, sr = {"S": (1, 0), "A": (0, 1), "B": (0, 0)}[rank]
        rolls = None if rank != "B" else [0.5, 0.5, 0.0]
        chosen = 1011 if rank == "A" else 1084
        with (
            patch.object(self.svc, "calc_ssr_prob", return_value=ssr),
            patch.object(self.svc, "calc_sr_prob", return_value=sr),
            patch.object(draw.random, "random", side_effect=rolls, return_value=0.5),
            patch.object(draw.random, "choice", return_value=chosen),
        ):
            return self.call(16010, dict(pool=10001, type=count), 16011)


class DrawFixture(AcquisitionFixture):
    def state(self):
        result = super().state()
        for table in (
            "draw_group_state",
            "draw_feedback_state",
            "servant",
            "servant_history",
            "illustrated",
        ):
            result[table] = self.db.query("SELECT * FROM " + table + " ORDER BY rowid")
        return result

    def reject_draw(self, rank="S"):
        before = self.state()
        packet, response = self.draw_one(rank)
        self.assertNotEqual(packet["result"], 0)
        self.assertEqual(response.scs, [16011])
        self.assertEqual(self.state(), before)
        ctx = self.conn.to_handler_ctx()
        for field in (
            "touched_items",
            "touched_heroes",
            "pending_frames",
            "added_equips",
            "added_weapons",
        ):
            self.assertFalse(getattr(ctx, field, None), field)

    def servant_draw(self):
        with (
            patch.object(self.svc, "calc_ssr_prob", return_value=1),
            patch.object(draw.random, "random", return_value=0.5),
            patch.object(draw.random, "choice", return_value=2510000),
        ):
            return self.call(16010, dict(pool=10002, type=1), 16011)
