import copy
from unittest.mock import patch

import server.domains.inventory.service as inv
from server.tests.support.memory import UID, MemoryTests


def entry(iid, count=1, choices=None):
    return dict(item_info=dict(id=iid, num=count, time_valid=0), use_list=choices or [])


class ItemFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        for iid, kind in (
            (20001, 4),
            (30031, 5),
            (30009, 5),
            (30005, 5),
            (30006, 5),
            (30007, 5),
            (11075, 3),
            (11076, 3),
            (1, 1),
            (2, 1),
            (4, 1),
            (33, 1),
            (40, 1),
        ):
            self.db.execute(
                "INSERT INTO item_catalog(id,type) VALUES(?,?)", (iid, kind)
            )
        for iid in (20001, 30031, 30009):
            self.db.execute(
                "INSERT INTO material(uid,id,num) VALUES(?,?,3)", (UID, iid)
            )
        self.db.set_currency(UID, 4, 0)

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "users",
                "currency",
                "material",
                "hero_piece",
                "achievement",
                "chat_sticker",
                "player_card",
            )
        }

    def use(self, items):
        return self.call(17012, dict(use_item_list=items), 17013)

    def reject(self, items, code=None):
        before = self.state()
        packet, response = self.use(items)
        self.assertNotEqual(packet["result"], 0)
        if code is not None:
            self.assertEqual(packet["result"], code)
        self.assertFalse(packet.get("drop_list"))
        self.assertEqual(response.scs, [17013])
        self.assertEqual(self.state(), before)

    def pool(self, random_items, base=None, weight=None, weight_count=0):
        cfg = copy.deepcopy(inv._get_drop_cfg())
        cfg["100010"] = dict(
            random=random_items,
            base=base or [],
            weight=weight or [],
            weight_count=weight_count,
        )
        return patch.object(inv, "_DROP_CFG_CACHE", cfg)
