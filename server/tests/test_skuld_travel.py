"""Chapter 12 Skuld travel persistence, settlement, ending, reward, and preset tests"""

import json
import struct
import sys
import unittest
import zlib
from types import SimpleNamespace
from unittest.mock import patch

import server.domains.minigames.skuld.travel as travel
import server.domains.new_player.service as new_player_service
import server.engine.generator as generator
import server.engine.middleware as mw
import server.network.login as login
import server.network.protocol.codec as codec
import server.resource_delivery.versions as versions
from server.domains.chapters.stage import StageService
from server.engine.event_bus import Events, bus
from server.network.login_account_snapshots import (
    account_snapshot,
    normalize_skuld_travel,
    stored_skuld_travel,
)
from server.tests.support.memory import NOW, UID, MemoryTests
from server.tests.support.minigame_items import ITEM_TYPES


class SkuldTravelTests(MemoryTests):
    def setUp(self):
        super().setUp()
        for task in travel.TASKS.values():
            for item_id, _ in task["reward_item_list"]:
                kind = 1 if item_id == 1 else ITEM_TYPES[item_id][0]
                self.db.execute(
                    "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,?)",
                    (item_id, kind),
                )

    def _clear_stage(self, stage_id: int):
        self.db.execute(
            "INSERT OR REPLACE INTO chapter(uid,id,clear_times,star_list) VALUES(?,?,1,'[1]')",
            (UID, stage_id),
        )

    def _depart(self, plot_id: int):
        return self.call(24020, {"plot_id": plot_id}, 24021)

    def _read_result(self):
        return self.call(24026, {}, 24027)

    def _complete_trip(self, plot_id: int):
        ack, resp = self._depart(plot_id)
        self.assertEqual(ack["result"], 0)
        self.assertLess(resp.scs.index(24021), resp.scs.index(24019))
        sync = next(
            codec.decode(frame["payload"], "sc_24019")
            for frame in resp.frames
            if frame["sc"] == 24019
        )
        done, _ = self._read_result()
        self.assertEqual(done["result"], 0)
        return sync

    def _login_sc24019(self, push_commands=(25009, 10201)):
        allow = frozenset((24019, *push_commands))

        class Policy:
            def __init__(self, *args):
                pass

            def allows(self, cmd):
                return cmd in allow

            def report(self, log):
                pass

            def allows_empty_default(self, *args):
                return True

        class Generator:
            build_frame = staticmethod(generator.build_frame)

            @staticmethod
            def gen_payload(cmd, uid, db, res_version=None, **_login_args):
                return (
                    generator.gen_payload(cmd, uid=uid, db=db, res_version=res_version)
                    if cmd in allow
                    else None
                )

        self.db.execute("DELETE FROM login_push")
        for seq, cmd in enumerate(push_commands, 1):
            header = generator.build_frame(cmd, b"")[:11]
            self.db.execute(
                "INSERT INTO login_push(seq,cmd,header,payload,dynamic,payload_json) VALUES(?,?,?,?,?,?)",
                (seq, cmd, header, b"", 0, None),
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
        raw = []
        sink = SimpleNamespace(
            sendall=lambda value: raw.append(bytes(value)), settimeout=lambda *a: None
        )
        with (
            patch.dict(sys.modules, stubs),
            patch.object(new_player_service, "enabled", return_value=False),
            patch.object(
                login, "reconcile_oath_rights_before_login", return_value=False
            ),
            patch.object(versions, "get_current_version", return_value="334"),
            patch.object(
                versions,
                "get_version_config",
                return_value={"sign_activity_id": 4400101},
            ),
        ):
            login.send_login_flood(sink, self.db, UID, Generator(), frame_delay=0)

        decoded = []
        for packet in raw:
            self.assertEqual(struct.unpack(">H", packet[:2])[0] + 2, len(packet))
            cmd = struct.unpack(">H", packet[5:7])[0] + (65536 if packet[4] else 0)
            payload = zlib.decompress(packet[11:]) if packet[2] else packet[11:]
            body = codec.decode(payload, "sc_24019") if cmd == 24019 else None
            decoded.append((cmd, body))
        return decoded

    def test_travel_depart_guards_mapping_frame_order_and_dedup(self):
        locked, _ = self._depart(1101)
        self.assertNotEqual(locked["result"], 0)
        self.assertEqual(
            self.db.query(
                "SELECT 1 FROM ops_common WHERE uid=? AND kind=? AND item_id=?",
                (UID, *travel.SKULD_TRAVEL_KEY),
            ),
            [],
        )

        self._clear_stage(travel.UNLOCK_STAGE)
        invalid_plot, _ = self._depart(9999)
        self.assertNotEqual(invalid_plot["result"], 0)
        insufficient, _ = self._depart(1102)
        self.assertNotEqual(insufficient["result"], 0)

        ack, resp = self._depart(1101)
        self.assertEqual(ack["result"], 0)
        self.assertLess(resp.scs.index(24021), resp.scs.index(24019))
        sync = next(
            codec.decode(frame["payload"], "sc_24019")
            for frame in resp.frames
            if frame["sc"] == 24019
        )
        self.assertEqual(
            sync,
            {
                "memory": 20,
                "favorite": 0,
                "trust": 0,
                "mood": 10,
                "travel_state": 2,
                "plot_id": 1101,
                "plot_list": [1101],
            },
        )
        self.assertEqual(
            travel.read(self.db, UID),
            {**travel.empty_state(), **sync},
        )

        blocked, _ = self._depart(1301)
        self.assertNotEqual(blocked["result"], 0)

        done, _ = self._read_result()
        self.assertEqual(done["result"], 0)

        second_sync = self._complete_trip(1301)
        self.assertEqual(second_sync["trust"], 20)
        self.assertEqual(second_sync["mood"], 20)
        self.assertEqual(second_sync["plot_list"], [1101, 1301])

        for _ in range(5):
            capped = self._complete_trip(1101)
        self.assertEqual(capped["memory"], 100)
        self.assertEqual(capped["mood"], 70)
        self.assertEqual(capped["plot_list"], [1101, 1301])

    def test_read_result_requires_settled_state_and_resets(self):
        self._clear_stage(travel.UNLOCK_STAGE)
        early, _ = self._read_result()
        self.assertNotEqual(early["result"], 0)

        self._depart(1101)
        done, _ = self._read_result()
        self.assertEqual(done["result"], 0)
        self.assertEqual(
            travel.read(self.db, UID),
            {
                "memory": 20,
                "favorite": 0,
                "trust": 0,
                "mood": 10,
                "travel_state": 0,
                "plot_id": 0,
                "plot_list": [1101],
                "complete_ending": [],
                "complete_task": [],
            },
        )
        duplicate, _ = self._read_result()
        self.assertNotEqual(duplicate["result"], 0)

    def test_stuck_state_recovery_on_login_snapshot_and_daily_reset(self):
        stuck = {
            "memory": 0,
            "favorite": 0,
            "trust": 0,
            "mood": 0,
            "travel_state": 1,
            "plot_id": 1101,
            "plot_list": [],
            "complete_ending": [],
            "complete_task": [],
        }
        self.db.upsert(
            "ops_common",
            UID,
            {
                "kind": travel.SKULD_TRAVEL_KEY[0],
                "item_id": travel.SKULD_TRAVEL_KEY[1],
                "value_json": json.dumps(stuck),
            },
            keys=("uid", "kind", "item_id"),
        )
        frames = self._login_sc24019()
        cmds = [cmd for cmd, _ in frames]
        self.assertIn(24019, cmds)
        self.assertLess(cmds.index(24019), cmds.index(25009))
        pushed = next(body for cmd, body in frames if cmd == 24019)
        expected_1101 = {
            **travel.empty_state(),
            "memory": 20,
            "mood": 10,
            "travel_state": 2,
            "plot_id": 1101,
            "plot_list": [1101],
        }
        self.assertEqual(travel.sanitize_state(pushed), expected_1101)
        self.assertEqual(stored_skuld_travel(self.db, UID), expected_1101)

        self.db.upsert(
            "ops_common",
            UID,
            {
                "kind": travel.SKULD_TRAVEL_KEY[0],
                "item_id": travel.SKULD_TRAVEL_KEY[1],
                "value_json": json.dumps({**stuck, "plot_id": 1301}),
            },
            keys=("uid", "kind", "item_id"),
        )
        direct_settled = travel.read(self.db, UID)
        self.assertEqual(direct_settled["travel_state"], 2)
        self.assertEqual(direct_settled["trust"], 20)
        self.assertEqual(direct_settled["mood"], 10)
        self.assertEqual(direct_settled["plot_list"], [1301])

        travel.reset_progress(self.db, UID)
        recorded_fallback = account_snapshot(self.db, UID, 24019, stuck)
        self.assertEqual(recorded_fallback["travel_state"], 2)
        self.assertEqual(recorded_fallback["memory"], 20)
        self.assertEqual(recorded_fallback["mood"], 10)
        self.assertEqual(recorded_fallback["plot_list"], [1101])
        self.assertEqual(normalize_skuld_travel(stuck)["travel_state"], 1)
        self.assertEqual(normalize_skuld_travel(stuck)["plot_id"], 1101)

        self.db.upsert(
            "ops_common",
            UID,
            {
                "kind": travel.SKULD_TRAVEL_KEY[0],
                "item_id": travel.SKULD_TRAVEL_KEY[1],
                "value_json": json.dumps({**stuck, "plot_id": 1201}),
            },
            keys=("uid", "kind", "item_id"),
        )
        ctx = self.conn.to_handler_ctx()
        ctx.reset_operation_state()
        bus.emit(Events.DAILY_RESET_5AM, ctx, UID)
        reset_frames = [
            frame for frame in ctx.pop_pending_frames() if frame.cmd == 24019
        ]
        self.assertEqual(len(reset_frames), 1)
        reset_body = codec.decode(reset_frames[0].payload, "sc_24019")
        self.assertEqual(reset_body["travel_state"], 2)
        self.assertEqual(reset_body["favorite"], 15)
        self.assertEqual(reset_body["mood"], 15)
        self.assertEqual(reset_body["plot_list"], [1201])
        bus.emit(Events.DAILY_RESET_5AM, ctx, UID)
        self.assertFalse(any(frame.cmd == 24019 for frame in ctx.pop_pending_frames()))

    def test_endings_unlock_chapter12_and_hidden_ending_flow(self):
        self._clear_stage(travel.UNLOCK_STAGE)
        early, _ = self.call(24022, {"ending_id": 101}, 24023)
        self.assertNotEqual(early["result"], 0)

        for plot_id in (1101, 1301, 1102, 1302, 1103, 1303, 1201, 1202, 1203):
            self._complete_trip(plot_id)

        for ending_id in (101, 102, 103):
            res, _ = self.call(24022, {"ending_id": ending_id}, 24023)
            self.assertEqual(res["result"], 0)
            again, _ = self.call(24022, {"ending_id": ending_id}, 24023)
            self.assertEqual(again["result"], 0)
        self.assertEqual(travel.read(self.db, UID)["complete_ending"], [101, 102, 103])

        locked_hidden, _ = self.call(24022, {"ending_id": 104}, 24023)
        self.assertNotEqual(locked_hidden["result"], 0)
        unknown_ending, _ = self.call(24022, {"ending_id": 999}, 24023)
        self.assertNotEqual(unknown_ending["result"], 0)

        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)
        self.db.get_or_create_newbie_activity(UID)
        self.db.execute(
            "UPDATE newbie_activity SET trigger_time=?,completed_time=? WHERE uid=?",
            (NOW - 60, NOW + 86400, UID),
        )
        self.db.execute("UPDATE users SET level=48,exp=4560 WHERE uid=?", (UID,))
        for sid in (1011215, 1011231, travel.NEW_ENDING_UNLOCK_STAGE):
            self._clear_stage(sid)

        hidden, _ = self.call(24022, {"ending_id": 104}, 24023)
        self.assertEqual(hidden["result"], 0)
        self.assertEqual(
            travel.read(self.db, UID)["complete_ending"], [101, 102, 103, 104]
        )

        with (
            patch.dict(mw._BATTLE_SESSIONS, {}, clear=True),
            patch.object(mw, "_BATTLE_SRV", [None]),
        ):
            entry, _ = self.call(54034, {"stage_id": 1011243}, 54035)
            self.assertEqual(entry["result"], 0)
            settle_pkt, _ = self.call(54032, {"battle_id": entry["battle_id"]}, 54033)
            self.assertEqual(settle_pkt["result"], 0)
        rows = self.db.query(
            "SELECT clear_times FROM chapter WHERE uid=? AND id=1011243", (UID,)
        )
        self.assertEqual(rows, [{"clear_times": 1}])

    def test_reward_claims_and_ledger_across_new_game(self):
        self._clear_stage(travel.UNLOCK_STAGE)
        early, _ = self.call(24024, {"task_id": 1001}, 24025)
        self.assertNotEqual(early["result"], 0)
        unknown_task, _ = self.call(24024, {"task_id": 9999}, 24025)
        self.assertNotEqual(unknown_task["result"], 0)

        self._complete_trip(1101)
        claim, resp = self.call(24024, {"task_id": 1001}, 24025)
        self.assertEqual(claim["result"], 0)
        self.assertIn(17023, resp.scs)
        self.assertEqual(
            claim["reward_list"],
            [
                {"id": 40301, "num": 100},
                {"id": 22003, "num": 2},
                {"id": 40411, "num": 10},
            ],
        )
        self.assertEqual(self.balance(40301), 100)
        self.assertEqual(self.balance(22003), 2)
        self.assertEqual(self.balance(40411), 10)
        self.assertEqual(travel.read(self.db, UID)["complete_task"], [1001])

        duplicate, _ = self.call(24024, {"task_id": 1001}, 24025)
        self.assertNotEqual(duplicate["result"], 0)

        for plot_id in (1301, 1102, 1302, 1103):
            self._complete_trip(plot_id)
        ending_res, _ = self.call(24022, {"ending_id": 101}, 24023)
        self.assertEqual(ending_res["result"], 0)
        ending_claim, _ = self.call(24024, {"task_id": 1010}, 24025)
        self.assertEqual(ending_claim["result"], 0)
        self.assertEqual(self.balance(1), 50)
        self.assertEqual(self.balance(41301), 12)

        ok, _ = StageService(self.db).apply_stage_preset(UID, mode="new_game")
        self.assertTrue(ok)
        self.assertEqual(travel.read(self.db, UID), travel.empty_state())
        self.assertEqual(
            [
                row["key_id"]
                for row in self.db.query(
                    "SELECT key_id FROM claim_ledger WHERE uid=? AND kind=? ORDER BY key_id",
                    (UID, travel.TASK_LEDGER_KIND),
                )
            ],
            [1001, 1010],
        )

        self._clear_stage(travel.UNLOCK_STAGE)
        self._complete_trip(1101)
        reclaim, reclaim_resp = self.call(24024, {"task_id": 1001}, 24025)
        self.assertEqual(reclaim["result"], 0)
        self.assertEqual(reclaim.get("reward_list", []), [])
        self.assertNotIn(17023, reclaim_resp.scs)
        self.assertEqual(self.balance(40301), 100)
        self.assertEqual(travel.read(self.db, UID)["complete_task"], [1001])

    def test_stage_presets_seed_and_reset_skuld_travel(self):
        self._clear_stage(travel.UNLOCK_STAGE)
        self._complete_trip(1101)
        claimed, _ = self.call(24024, {"task_id": 1001}, 24025)
        self.assertEqual(claimed["result"], 0)

        ok, _ = StageService(self.db).apply_stage_preset(
            UID, mode="all_clear", chapter_id=11112
        )
        self.assertTrue(ok)
        self.assertEqual(
            travel.read(self.db, UID),
            {
                "memory": 100,
                "favorite": 100,
                "trust": 100,
                "mood": 100,
                "travel_state": 0,
                "plot_id": 0,
                "plot_list": sorted(travel.STORIES),
                "complete_ending": [101, 102, 103, 104],
                "complete_task": [1001],
            },
        )

        ok_new, _ = StageService(self.db).apply_stage_preset(UID, mode="new_game")
        self.assertTrue(ok_new)
        self.assertEqual(
            self.db.query(
                "SELECT 1 FROM ops_common WHERE uid=? AND kind=? AND item_id=?",
                (UID, *travel.SKULD_TRAVEL_KEY),
            ),
            [],
        )


if __name__ == "__main__":
    unittest.main()
