import struct
import sys
import zlib
from types import SimpleNamespace
from unittest.mock import patch

import server.domains.new_player.service as new_player_service
import server.engine.generator as generator
import server.network.login as login
import server.network.protocol.codec as codec
import server.resource_delivery.versions as versions
from server.tests.support.memory import UID, MemoryTests

COMMANDS = (68181, 60105, 60107, 68171, 83021)


def flood(
    case: MemoryTests, commands=COMMANDS, fresh=False, compressed=False, dynamic=1
):
    class Policy:
        def __init__(self, *args):
            pass

        def allows(self, cmd):
            return cmd in commands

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
        def gen_payload(cmd, uid, db, res_version=None, **_login_args):
            calls.append(cmd)
            return (
                generator.gen_payload(cmd, uid=uid, db=db, res_version=res_version)
                if cmd in commands or cmd == 10201
                else None
            )

    case.db.execute("DELETE FROM login_push")
    for seq, cmd in enumerate(commands, 1):
        header = bytearray(generator.build_frame(cmd, b"old capture")[:11])
        if compressed:
            header[2] = 1
        case.db.execute(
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
        "server.domains.new_player.login_policy": SimpleNamespace(LoginPolicy=Policy),
        "server.domains.activities.birthday": SimpleNamespace(
            ensure_official_mail=lambda *a: False
        ),
        "server.domains.peripherals.cosmetics": SimpleNamespace(
            ensure_support_cosmetic_mails=lambda *a: []
        ),
        "server.domains.commerce.entitlements": SimpleNamespace(
            settle=lambda *a, **kw: None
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
                    get_combo_skill_payload=lambda *a: dict(info=dict(skill_list=[])),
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
        patch.object(login, "reconcile_oath_rights_before_login", return_value=False),
        patch.object(versions, "get_current_version", return_value="229"),
        patch.object(
            versions, "get_version_config", return_value={"sign_activity_id": 4400101}
        ),
    ):
        login.send_login_flood(sink, case.db, UID, Generator(), frame_delay=0)
    result = []
    for packet in raw:
        case.assertEqual(struct.unpack(">H", packet[:2])[0] + 2, len(packet))
        cmd = struct.unpack(">H", packet[5:7])[0] + (65536 if packet[4] else 0)
        if cmd not in commands:
            continue
        payload = zlib.decompress(packet[11:]) if packet[2] else packet[11:]
        result.append((cmd, payload, codec.decode(payload, "sc_" + str(cmd))))
    case.assertEqual([r[0] for r in result], list(commands))
    case.assertTrue(all(payload == b"" and obj == {} for _, payload, obj in result))
    case.assertEqual([c for c in calls if c in commands], list(commands))
    case.assertEqual(timeouts, [5, None])
