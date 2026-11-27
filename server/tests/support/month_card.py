from unittest.mock import patch

import server.domains.commerce.entitlements as paid
from server.tests.support.memory import NOW, UID, MemoryTests


class MonthCardTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.now = NOW
        for guard in (
            patch("time.time", side_effect=lambda: self.now),
            patch.object(paid, "settle"),
        ):
            guard.start()
            self.addCleanup(guard.stop)
        self.db.execute("INSERT INTO game_user(uid) VALUES(?)", (UID,))
