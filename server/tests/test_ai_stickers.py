from server.domains.ai.stickers import available_stickers, unlocked_sticker_ids
from server.tests.support.memory import UID, MemoryTests


class StickerAvailabilityTests(MemoryTests):
    def test_free_owned_and_material_unlocks_are_scoped_to_account(self):
        other_uid = UID + 1
        self.db.execute(
            "INSERT INTO users(uid,nick) VALUES(?,?)", (other_uid, "其他玩家")
        )
        self.db.execute(
            "INSERT INTO chat_sticker(uid,emoji_id) VALUES(?,?)", (UID, 139)
        )
        self.db.execute(
            "INSERT INTO chat_sticker(uid,emoji_id) VALUES(?,?)", (other_uid, 140)
        )
        self.db.execute(
            "INSERT INTO material(uid,id,num) VALUES(?,?,?)", (UID, 90001, 1)
        )
        self.db.execute(
            "INSERT INTO material(uid,id,num) VALUES(?,?,?)", (UID, 90004, 0)
        )

        available = available_stickers(self.db, UID)
        self.assertIn(1, available)
        self.assertIn(343, available)
        self.assertIn(138, available)
        self.assertIn(139, available)
        self.assertNotIn(140, available)
        self.assertNotIn(141, available)
        self.assertNotIn(304, available)
        self.assertNotIn(90001, unlocked_sticker_ids(self.db, UID))

        other_available = available_stickers(self.db, other_uid)
        self.assertIn(140, other_available)
        self.assertNotIn(138, other_available)
        self.assertNotIn(139, other_available)
