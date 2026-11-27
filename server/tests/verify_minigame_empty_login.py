"""Actual login flood + real MiniGame encoders, recording bytes in memory."""

import struct
import sys
import unittest
import zlib
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import server.domains.new_player.service as new_player_service
import server.engine.generator as generator
import server.network.login as login
import server.network.protocol.codec as codec
from server.tests.verify_report_small_fixes import UID, MemoryTests

COMMANDS = (68181, 60105, 60107, 68171, 83021)


class EmptyLoginTests(MemoryTests):
    def flood(self: Any, fresh=False, compressed=False, dynamic=1):
        class Policy:
            def __init__(self, *args):
                pass

            def allows(self, cmd):
                return cmd in COMMANDS

            def report(self, log):
                pass

            def allows_empty_default(self, *args):
                return True

        calls = []
        raw = []
        timeouts = []

        class Generator:
            build_frame = staticmethod(generator.build_frame)

            @staticmethod
            def gen_payload(cmd, uid, db, res_version=None):
                calls.append(cmd)
                return (
                    generator.gen_payload(cmd, uid=uid, db=db, res_version=res_version)
                    if cmd in COMMANDS
                    else None
                )

        self.db.execute("DELETE FROM login_push")
        for seq, cmd in enumerate(COMMANDS, 1):
            header = bytearray(generator.build_frame(cmd, b"old capture")[:11])
            if compressed:
                header[2] = 1
            self.db.execute(
                "INSERT INTO login_push(seq,cmd,header,payload,dynamic,payload_json) VALUES(?,?,?,?,?,?)",
                (
                    seq,
                    cmd,
                    bytes(header),
                    zlib.compress(b"old capture") if compressed else b"old capture",
                    dynamic,
                    None,
                ),
            )
        stubs = {
            "server.domains.new_player.login_policy": SimpleNamespace(
                LoginPolicy=Policy
            ),
            "server.domains.activities.birthday": SimpleNamespace(
                ensure_official_mail=lambda *a: False
            ),
            "server.domains.peripherals.cosmetics": SimpleNamespace(
                ensure_support_cosmetic_mails=lambda *a: []
            ),
            "server.domains.commerce.entitlements": SimpleNamespace(
                settle=lambda *a, **kw: None
            ),
            "server.resource_delivery.versions": SimpleNamespace(
                get_current_version=lambda: "229", get_version_config=lambda v: {}
            ),
            "server.domains.rogueteam.service": SimpleNamespace(
                RogueTeamService=SimpleNamespace(
                    get=lambda **kw: SimpleNamespace(get_session_data=lambda uid: None)
                )
            ),
            "server.domains.heroes.trust": SimpleNamespace(
                TrustService=SimpleNamespace(
                    get_instance=lambda: SimpleNamespace(
                        get_displace_limit_payload=lambda *a: dict(limit_list=[]),
                        get_combo_skill_payload=lambda *a: dict(
                            info=dict(skill_list=[])
                        ),
                    )
                )
            ),
            "server.domains.ai.translator": SimpleNamespace(
                AITranslator=SimpleNamespace(
                    get_instance=lambda **kw: SimpleNamespace(
                        trigger_login_greeting=lambda *a, **kw: None
                    )
                )
            ),
        }
        sink = SimpleNamespace(
            sendall=lambda value: raw.append(bytes(value)), settimeout=timeouts.append
        )
        with (
            patch.dict(sys.modules, stubs),
            patch.object(new_player_service, "enabled", return_value=fresh),
            patch.object(
                login, "reconcile_oath_rights_before_login", return_value=False
            ),
        ):
            login.send_login_flood(sink, self.db, UID, Generator(), frame_delay=0)
        result = []
        for packet in raw:
            self.assertEqual(struct.unpack(">H", packet[:2])[0] + 2, len(packet))
            cmd = struct.unpack(">H", packet[5:7])[0] + (65536 if packet[4] else 0)
            if cmd not in COMMANDS:
                continue
            payload = zlib.decompress(packet[11:]) if packet[2] else packet[11:]
            result.append((cmd, payload, codec.decode(payload, "sc_" + str(cmd))))
        self.assertEqual([r[0] for r in result], list(COMMANDS))
        self.assertTrue(all(payload == b"" and obj == {} for _, payload, obj in result))
        self.assertEqual([c for c in calls if c in COMMANDS], list(COMMANDS))
        self.assertEqual(timeouts, [5, None])

    def test_existing_save_dynamic_empty_states_are_sent(self):
        self.flood()

    def test_new_save_empty_states_are_sent(self):
        self.flood(fresh=True)

    def test_new_save_static_rows_are_dynamically_rebuilt(self):
        self.flood(fresh=True, dynamic=0)

    def test_compressed_capture_header_preserves_valid_empty_state(self):
        self.flood(compressed=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
