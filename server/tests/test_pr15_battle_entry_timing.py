import struct
import threading
import unittest
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import server.network.battle as battle


class BattleEntryTests(unittest.TestCase):
    CLIENT_ID = 42
    ADDRESS = ("127.0.0.1", 6105)

    def setUp(self):
        self.packets = []
        self.server = battle.BattleServer.__new__(battle.BattleServer)
        self.server._lock = threading.Lock()
        self.server._conns = {}
        self.server._pong_seq = {}
        self.server._results = {}
        self.server.server_ts = None
        self.server.running = False
        self.logs = []
        self.server.log = self.logs.append
        sock: Any = SimpleNamespace(
            sendto=lambda packet, addr: self.packets.append((packet, addr))
        )
        self.server.sock = sock
        self.handshake()
        self.st = self.server._conns[self.CLIENT_ID]

    def tearDown(self):
        self.server.stop()

    def handshake(self, client_id=None):
        client_id = self.CLIENT_ID if client_id is None else client_id
        self.packets.clear()
        syn = bytes([battle.SYN]) + struct.pack("<II", client_id, client_id)
        self.server._handle_pkt(syn, self.ADDRESS)
        self.assertEqual(len(self.packets), 1)
        packet, address = self.packets[0]
        self.assertEqual(address, self.ADDRESS)
        self.assertEqual(packet[0], battle.ACK)
        server_id, echoed_client_id = struct.unpack("<II", packet[1:9])
        self.assertEqual(echoed_client_id, client_id)
        self.assertEqual(server_id, self.server._conns[client_id]["conn"])
        return self.server._conns[client_id]

    def send_frame(
        self, st, opcode, body=b"", flag=2, rpc_id=0, sn=700, una=0, addr=None
    ):
        frame = battle.xs_encode_frame(opcode, body, flag, rpc_id)
        return self._send_segment(
            st, battle.KCP_CMD_PUSH, frame, sn=sn, una=una, addr=addr
        )

    def send_kcp_ack(self, st, sn, una, addr=None):
        return self._send_segment(
            st, battle.KCP_CMD_ACK, b"", sn=sn, una=una, addr=addr
        )

    def _send_segment(self, st, cmd, data=b"", sn=700, una=0, addr=None):
        segment = (
            struct.pack(
                "<IBBHIIII",
                st["conn"],
                cmd,
                0,
                256,
                1234,
                sn,
                una,
                len(data),
            )
            + data
        )
        packet = bytes([battle.MSG]) + struct.pack("<I", st["client_id"]) + segment
        self.packets.clear()
        self.server._handle_pkt(packet, self.ADDRESS if addr is None else addr)
        return [frame for _, _, _, frame in self.pushed_segments()]

    def pushed_segments(self):
        return [
            (dst, *self.decode_kcp_push(pkt))
            for pkt, dst in self.packets
            if pkt[0] == battle.MSG and len(pkt) >= 32 and pkt[9] == battle.KCP_CMD_PUSH
        ]

    def enter_battle(self, battle_id=88):
        self.send_frame(
            self.st,
            battle.OP_PLAYER_READY,
            battle._f_varint2(1, 81) + battle._f_varint2(2, battle_id),
            rpc_id=19,
            sn=700,
            una=700,
        )
        self.send_kcp_ack(self.st, sn=701, una=702)
        self.assertEqual(self.st["snd_buf"], {})
        self.assertEqual(self.st["confirm_groups"], [])

    @staticmethod
    def decode_kcp_push(packet):
        segment = packet[9:]
        sn, una, length = struct.unpack_from("<III", segment, 8)
        frame = battle.xs_parse_frame(segment[20 : 20 + length])
        return sn, una, frame

    @staticmethod
    def decode_server_frame(packet):
        segment = packet[9:]
        length = struct.unpack_from("<I", segment, 16)[0]
        return battle.xs_parse_frame(segment[20 : 20 + length])

    def test_syn_handshake_emits_ack9_and_initializes_session(self):
        self.assertIs(self.server._conns[self.CLIENT_ID], self.st)
        self.assertGreater(self.st["conn"], 0)
        self.assertEqual(self.st["conv"], self.CLIENT_ID)
        self.assertEqual(self.server._pong_seq, {})

    def test_ready_acknowledges_battle_and_starts_match(self):
        frames = self.send_frame(
            self.st,
            battle.OP_PLAYER_READY,
            battle._f_varint2(1, 81) + battle._f_varint2(2, 72),
            rpc_id=19,
        )
        self.assertEqual(
            [(f["opcode"], f["flag"], f["rpc_id"]) for f in frames],
            [(battle.OP_ACK_PLAYER_READY, 2, 19), (battle.OP_START_MATCH, 0, 0)],
        )
        self.assertEqual(battle.parse_pb_top(frames[0]["body"]), {1: 72})
        self.assertTrue(self.st["started"])
        self.assertTrue(self.st["player_ready"])

    def test_pong_echoes_client_milliseconds_and_uses_calibrated_delta_sequence(self):
        client_ms = 1_792_771_200_123
        expected = list(battle.PONG_DELTAS) + [battle.PONG_DELTAS[-1]]
        for seq, delta in enumerate(expected):
            frames = self.send_frame(
                self.st,
                battle.OP_PING,
                struct.pack("<Q", client_ms + seq),
                rpc_id=100 + seq,
                sn=700 + seq,
            )
            self.assertEqual(len(frames), 1)
            frame = frames[0]
            self.assertEqual(
                (frame["opcode"], frame["rpc_id"]), (battle.OP_PONG, 100 + seq)
            )
            echoed, server_ms = struct.unpack("<QQ", frame["body"])
            self.assertEqual(echoed, client_ms + seq)
            self.assertEqual(server_ms - echoed, delta)
        self.assertEqual(self.server._pong_seq[self.CLIENT_ID], len(expected))

    def test_configured_server_time_keeps_millisecond_precision(self):
        self.server.server_ts = lambda: 1_792_771_200.456
        frames = self.send_frame(
            self.st, battle.OP_PING, struct.pack("<Q", 44), rpc_id=7
        )
        self.assertEqual(
            struct.unpack("<QQ", frames[0]["body"]), (44, 1_792_771_200_456)
        )

    def test_reconnect_replaces_session_and_old_ping_is_ignored(self):
        old = self.st
        self.send_frame(old, battle.OP_PING, struct.pack("<Q", 5))
        replacement = self.handshake()
        self.assertIsNot(replacement, old)
        self.assertEqual(self.server._pong_seq, {})
        before = len(self.packets)
        self.server._handle_frame(
            battle.xs_encode_frame(battle.OP_PING, struct.pack("<Q", 6)), old
        )
        self.assertEqual(len(self.packets), before)
        self.assertIs(self.server._conns[self.CLIENT_ID], replacement)
        self.assertNotIn(self.CLIENT_ID, self.server._pong_seq)

    def test_malformed_and_unknown_packets_do_not_crash_or_mutate_session(self):
        original = self.st
        self.packets.clear()
        for packet in (b"", b"\x01", b"\x01\x00\x00\x00\x00", b"\x06" + b"\x00" * 40):
            self.server._handle_pkt(packet, self.ADDRESS)
        for frame in (b"", b"\x02\x64", battle.xs_encode_frame(999, b"unknown")):
            self.server._handle_frame(frame, original)
        self.assertIs(self.server._conns[self.CLIENT_ID], original)
        self.assertEqual(self.server._pong_seq, {})
        self.assertEqual(self.packets, [])

    def test_hol_pong_retained_across_stall_rebound_and_unblocks_result_ack(self):
        clock = [1000.0]
        with patch.object(battle.time, "monotonic", side_effect=lambda: clock[0]):
            self.enter_battle(battle_id=88)

            frames = self.send_frame(
                self.st,
                battle.OP_PING,
                struct.pack("<Q", 10_000),
                rpc_id=30,
                sn=701,
                una=702,
            )
            self.assertEqual([f["opcode"] for f in frames], [battle.OP_PONG])
            pong_sn = 702
            self.assertIn(pong_sn, self.st["snd_buf"])

            for _ in range(battle.PONG_RESEND):
                clock[0] += battle.PONG_RESEND_INTERVAL
                self.packets.clear()
                self.server._retry_confirmed_frames(clock[0])
                self.assertEqual(
                    [(dst, sn) for dst, sn, _, _ in self.pushed_segments()],
                    [(self.ADDRESS, pong_sn)],
                )

            for delay in (0.2, 0.3, 0.45, 0.675, 1.0, 1.0):
                base = clock[0]
                clock[0] = base + delay - 0.01
                self.packets.clear()
                self.server._retry_confirmed_frames(clock[0])
                self.assertEqual(self.packets, [])
                clock[0] = base + delay
                self.server._retry_confirmed_frames(clock[0])
                self.assertEqual(
                    [(dst, sn) for dst, sn, _, _ in self.pushed_segments()],
                    [(self.ADDRESS, pong_sn)],
                )
            self.assertEqual(
                sum(1 for m in self.logs if "帧重传超限未确认" in m),
                1,
            )
            self.assertIn(pong_sn, self.st["snd_buf"])

            new_addr = ("127.0.0.1", 50001)
            clock[0] += battle.PONG_RESEND_INTERVAL
            result_frames = self.send_frame(
                self.st,
                battle.OP_BATTLE_RESULT,
                battle._f_varint2(1, 999)
                + battle._f_varint2(2, 42)
                + battle._f_varint2(3, 1),
                rpc_id=40,
                sn=702,
                una=702,
                addr=new_addr,
            )
            self.assertEqual(
                [f["opcode"] for f in result_frames],
                [battle.OP_ACK_BATTLE_RESULT, battle.OP_ACK_BATTLE_GS_RESULT],
            )
            self.send_kcp_ack(self.st, sn=703, una=702, addr=new_addr)
            self.send_kcp_ack(self.st, sn=704, una=702, addr=new_addr)
            self.assertIn(pong_sn, self.st["snd_buf"])
            self.assertEqual(len(self.st["confirm_groups"]), 1)
            self.assertFalse(any("战报确认帧已确认" in m for m in self.logs))
            self.assertEqual(
                sum(1 for m in self.logs if "战报确认帧已收ACK但前方仍有未确认帧" in m),
                1,
            )

            self.packets.clear()
            self.server._retry_confirmed_frames(clock[0])
            self.assertEqual(
                [(dst, sn) for dst, sn, _, _ in self.pushed_segments()],
                [(new_addr, pong_sn)],
            )

            self.send_kcp_ack(self.st, sn=pong_sn, una=705, addr=new_addr)
            self.assertEqual(self.st["snd_buf"], {})
            self.assertEqual(self.st["confirm_groups"], [])
            self.assertEqual(self.st["peer_una"], 705)
            self.assertIn("[BattleSrv] 战报确认帧已确认 battle=999", self.logs)

    def test_in_battle_pong_backlog_cap_preserves_window_for_settlement(self):
        self.enter_battle(battle_id=88)
        first_unacked_sn = 702

        for idx in range(80):
            self.send_frame(
                self.st,
                battle.OP_PING,
                struct.pack("<Q", 20_000 + idx),
                rpc_id=100 + idx,
                sn=701 + idx,
                una=first_unacked_sn,
            )

        self.assertEqual(len(self.st["snd_buf"]), battle.MAX_PENDING_ENTRY_PONGS)
        self.assertIn(first_unacked_sn, self.st["snd_buf"])
        self.assertEqual(self.st["battle_pings"], 80)

        self.send_frame(
            self.st,
            battle.OP_BATTLE_RESULT,
            battle._f_varint2(1, 1001)
            + battle._f_varint2(2, 42)
            + battle._f_varint2(3, 1),
            rpc_id=200,
            sn=781,
            una=first_unacked_sn,
        )
        pushes = self.pushed_segments()
        self.assertEqual(
            [frame["opcode"] for _, _, _, frame in pushes],
            [battle.OP_ACK_BATTLE_RESULT, battle.OP_ACK_BATTLE_GS_RESULT],
        )
        for _, sn, _, _ in pushes:
            self.assertIn(sn, self.st["snd_buf"])
            self.assertLess(sn, first_unacked_sn + battle.KCP_WND)

    def test_c2s_kcp_receive_window_accepts_256_slots_and_rejects_beyond(self):
        self.send_frame(
            self.st,
            battle.OP_PING,
            struct.pack("<Q", 1000),
            rpc_id=700,
            sn=700,
            una=700,
        )
        self.send_kcp_ack(self.st, sn=700, una=701)
        self.assertEqual(self.st["rcv_nxt"], 701)

        for sn in range(702, 701 + battle.KCP_WND):
            frames = self.send_frame(
                self.st,
                battle.OP_PING,
                struct.pack("<Q", 1000 + sn),
                rpc_id=sn,
                sn=sn,
                una=701,
            )
            self.assertEqual(frames, [])

        self.assertEqual(len(self.st["rcv_buf"]), battle.KCP_WND - 1)

        beyond_sn = 701 + battle.KCP_WND
        self.send_frame(
            self.st,
            battle.OP_PING,
            struct.pack("<Q", 1000 + beyond_sn),
            rpc_id=beyond_sn,
            sn=beyond_sn,
            una=701,
        )
        self.assertNotIn(beyond_sn, self.st["rcv_buf"])
        self.assertEqual(self.packets, [])

        drained = self.send_frame(
            self.st,
            battle.OP_PING,
            struct.pack("<Q", 1701),
            rpc_id=701,
            sn=701,
            una=701,
        )
        self.assertEqual(self.st["rcv_nxt"], 701 + battle.KCP_WND)
        self.assertEqual(self.st["rcv_buf"], {})
        self.assertEqual(self.st["entry_pings"], 1 + battle.KCP_WND)
        self.assertEqual(
            [f["rpc_id"] for f in drained],
            list(range(701, 701 + battle.MAX_PENDING_ENTRY_PONGS)),
        )

    def test_duplicate_battle_result_on_new_sn_and_rpc_reacks_once(self):
        calls = []
        self.server.on_result = lambda bid, res: calls.append((bid, res))
        body = (
            battle._f_varint2(1, 555)
            + battle._f_varint2(2, 42)
            + battle._f_varint2(3, 1)
        )
        first = self.send_frame(
            self.st, battle.OP_BATTLE_RESULT, body, rpc_id=10, sn=700, una=700
        )
        self.assertEqual(
            [(f["opcode"], f["rpc_id"]) for f in first],
            [(battle.OP_ACK_BATTLE_RESULT, 10), (battle.OP_ACK_BATTLE_GS_RESULT, 0)],
        )
        second = self.send_frame(
            self.st, battle.OP_BATTLE_RESULT, body, rpc_id=22, sn=701, una=702
        )
        self.assertEqual(
            [(f["opcode"], f["rpc_id"]) for f in second],
            [(battle.OP_ACK_BATTLE_RESULT, 22), (battle.OP_ACK_BATTLE_GS_RESULT, 0)],
        )
        self.assertEqual(calls, [(555, 1)])


class BattlePartySlotTests(unittest.TestCase):
    def test_zero_hp_character_in_32_slots(self):
        empty = battle._f_bytes(10, b"")
        character = battle._f_bytes(
            10, battle._f_varint2(1, 101) + battle._f_varint2(3, 100)
        )
        self.assertEqual(
            battle.parse_battle_characters(empty * 31 + character),
            [{"hero_id": 101, "hero_blood": 0, "hero_max_blood": 100}],
        )

    def test_33rd_slot_counts_even_if_empty(self):
        empty = battle._f_bytes(10, b"")
        character = battle._f_bytes(
            10, battle._f_varint2(1, 101) + battle._f_varint2(3, 100)
        )
        with self.assertRaisesRegex(ValueError, "Too many battle characters"):
            battle.parse_battle_characters(character + empty * 32)
