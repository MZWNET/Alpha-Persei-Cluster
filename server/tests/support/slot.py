import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import server.network.protocol.codec as codec
import server.storage.save_slot_manager as slots
from server.network.server import GatewayHandler
from server.network.transport import pack_up, unpack_down

NOW = 1792828800
HOST = "192.168.0.103"
SERVER = Path(__file__).resolve().parents[3]


class SlotFixture(unittest.TestCase):
    manager: slots.SaveSlotManager

    def setUp(self):
        self.manager = slots.SaveSlotManager.__new__(slots.SaveSlotManager)
        self.manager._lock = threading.RLock()
        self.manager._refresh_condition = threading.Condition()
        self.manager._refresh_clients = {}
        self.manager._sessions = {}
        self.manager._host_ip = ""
        self.manager.base_port = 8102
        self.manager.game_port = 8105
        self.manager.configure_host(HOST)
        mapping = {}
        for slot, port, name, action in (
            (1, 8102, "新建", "new"),
            (2, 8103, "删除", "delete_toggle"),
            (3, 8104, "account", "save"),
            (4, 8106, "account_test", "save"),
        ):
            mapping[slot] = slots.SaveSlotInfo(
                slot,
                port,
                None,
                name,
                42,
                "探针",
                1,
                NOW,
                slot == 3,
                action != "save",
                action,
            )
        mapping_patch = patch.object(
            self.manager, "get_slot_mapping", return_value=mapping
        )
        mapping_patch.start()
        self.addCleanup(mapping_patch.stop)
        clock = patch.object(slots.time, "time", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)

    def menu(self, ip="127.0.0.1"):
        return self.manager.build_zones_response(ip, HOST)

    def gateway(self, port=8103, peer=HOST):
        class Socket:
            def __init__(self):
                self.chunks = [pack_up(10038, b"", index=7, server_idx=3), b""]
                self.sent = []

            def recv(self, count):
                return self.chunks.pop(0)

            def sendall(self, frame):
                self.sent.append(frame)

            def getsockname(self):
                return (HOST, port)

        sock = Socket()
        handler: Any = GatewayHandler.__new__(GatewayHandler)
        handler.request = sock
        handler.client_address = (peer, 12345)
        handler.server = SimpleNamespace(
            core=SimpleNamespace(log=lambda *a, **k: None),
            db=None,
            material=None,
            codec_encode=codec.encode,
            game_port=8105,
            gw_port=port,
            base_gw_port=8102,
            host_ip=HOST,
        )
        with patch.object(slots, "get_slot_manager", return_value=self.manager):
            handler.handle()
        self.assertEqual(len(sock.sent), 1)
        frame = unpack_down(sock.sent[0])
        self.assertEqual(frame["cmd"], 10039)
        return codec.decode(frame["payload"], "sc_10039")

    def exchange(self, port, commands=(10038, 10042, 10038)):
        data = b"".join(
            pack_up(cmd, b"", index=7 + i, server_idx=3 + i)
            for i, cmd in enumerate(commands)
        )

        class Socket:
            def __init__(self):
                self.chunks = [data, b""]
                self.sent = []
                self.reads = 0

            def recv(self, count):
                self.reads += 1
                return self.chunks.pop(0)

            def sendall(self, packet):
                self.sent.append(packet)

            def getsockname(self):
                return (HOST, port)

        sock = Socket()
        handler: Any = GatewayHandler.__new__(GatewayHandler)
        handler.request = sock
        handler.client_address = (HOST, 12345)
        handler.server = SimpleNamespace(
            core=SimpleNamespace(log=lambda *a, **k: None),
            db=None,
            material=None,
            codec_encode=codec.encode,
            game_port=8105,
            gw_port=port,
            base_gw_port=8102,
            host_ip=HOST,
        )
        with (
            patch.object(slots, "get_slot_manager", return_value=self.manager),
            patch.object(
                slots,
                "switch_active_database",
                side_effect=AssertionError("business mount forbidden"),
            ),
        ):
            handler.handle()
        result = []
        for raw in sock.sent:
            frame = unpack_down(raw)
            result.append(
                (
                    frame["cmd"],
                    codec.decode(frame["payload"], "sc_" + str(frame["cmd"])),
                )
            )
        return sock, result
