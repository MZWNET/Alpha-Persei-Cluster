import unittest

from server.network.protocol import codec


class CodecWireTests(unittest.TestCase):
    def test_aliases_and_varint_boundaries(self):
        self.assertEqual(
            codec.encode("item_net_rec", {"id": 127, "num": 128}),
            bytes.fromhex("087f108001"),
        )
        self.assertEqual(
            codec.encode("item_net_rec", {"item_id": 127, "item_num": 128}),
            bytes.fromhex("087f108001"),
        )

    def test_negative_integer_uses_sign_extended_varint(self):
        self.assertEqual(
            codec.encode("item_net_rec", {"num": -1}),
            bytes.fromhex("10ffffffffffffffffff01"),
        )
