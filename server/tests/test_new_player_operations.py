"""Guide completion persists through cold reads and skips the onboarding gate."""

import unittest

import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.domains.new_player.service import gateway_new_player
from server.storage.account_db import AccountDB
from server.tests.support.memory import UID, MemoryTests


class GuidePersistenceTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)

    def guide_rows(self, db=None):
        return [
            (row["guide_id"], row["kind"])
            for row in (db or self.db).query(
                "SELECT guide_id,kind FROM guide WHERE uid=? ORDER BY guide_id", (UID,)
            )
        ]

    def guide_list(self, cmd, db):
        return codec.decode(
            generator.gen_payload(cmd, uid=UID, db=db), "sc_" + str(cmd)
        )["mod_guide_list"]

    def test_guide_completion_persists_through_cold_read_and_skips_gateway(self):
        strong, strong_response = self.call(12012, {"mod_guide_id": 501}, 12013)
        self.assertEqual(strong["result"], 0)
        self.assertEqual(strong_response.scs, [12013])
        weak, weak_response = self.call(12112, {"mod_guide_id": 1005}, 12113)
        self.assertEqual(weak["result"], 0)
        self.assertEqual(weak_response.scs, [12113])
        self.assertEqual(self.guide_rows(), [(501, "base"), (1005, "weak")])

        cold = AccountDB.new_save_workspace()
        self.addCleanup(cold.close)
        self.db._checked_conn().backup(cold._checked_conn())
        self.assertEqual(self.guide_list(12011, cold), [501])
        self.assertEqual(self.guide_list(12111, cold), [1005])
        self.assertFalse(gateway_new_player(cold, UID))


if __name__ == "__main__":
    unittest.main()
