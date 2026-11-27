import unittest
from unittest.mock import patch

import server.engine.core as core
import server.engine.generator as generator
import server.engine.task_listener  # noqa: F401
import server.network.protocol.codec as codec
import server.storage.account_db as account_db
from server.domains.inventory.service import InventoryService
from server.storage.account_db import AccountDB

UID = 42
NOW = 1792771200


class MemoryTests(unittest.TestCase):
    def setUp(self):
        self.db = AccountDB.new_save_workspace()
        self.addCleanup(self.db.close)
        owner = patch.object(account_db, "_db", self.db)
        owner.start()
        self.addCleanup(owner.stop)
        pulse = patch("server.engine.lazy_timer.lazy_timer.pulse")
        pulse.start()
        self.addCleanup(pulse.stop)
        self.db.execute("INSERT INTO users(uid,nick) VALUES(?,?)", (UID, "探针"))
        self.core = core.Core(
            db=self.db,
            generator=generator,
            codec_encode=codec.encode,
            codec_decode=codec.decode,
            log=lambda *a, **k: None,
        )
        self.conn = core.Connection(
            uid=UID,
            db=self.db,
            generator=generator,
            codec_encode=codec.encode,
            codec_decode=codec.decode,
            log=lambda *a, **k: None,
        )

    def call(self, cmd, data, sc):
        response = self.core.dispatch(
            core.CoreRequest(cmd, codec.encode("cs_" + str(cmd), data), uid=UID),
            self.conn,
        )
        packets = [
            codec.decode(f["payload"], "sc_" + str(sc))
            for f in response.frames
            if f["sc"] == sc
        ]
        self.assertTrue(packets, (sc, response.scs))
        return packets[0], response

    def balance(self, item):
        return InventoryService.get_item_balance(self.db, UID, item)[1]
