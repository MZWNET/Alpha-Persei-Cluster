"""Actual login flood + real MiniGame encoders, recording bytes in memory."""

import unittest

from server.tests.support.memory import MemoryTests
from server.tests.support.minigame_login import flood


class EmptyLoginTests(MemoryTests):
    def test_existing_save_dynamic_empty_states_are_sent(self):
        flood(self)

    def test_new_save_empty_states_are_sent(self):
        flood(self, fresh=True)

    def test_new_save_static_rows_are_dynamically_rebuilt(self):
        flood(self, fresh=True, dynamic=0)

    def test_compressed_capture_header_preserves_valid_empty_state(self):
        flood(self, compressed=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
