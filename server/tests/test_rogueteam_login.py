"""Actual serialized login flood; Rogue source/codec retained, other modules isolated."""

import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import server.domains.rogueteam.flow as flow
import server.domains.rogueteam.login as recovery
import server.domains.rogueteam.service as rogue
import server.engine.generator as generator
import server.network.protocol.codec as codec
from server.engine.core import OperationError
from server.tests.support.memory import UID
from server.tests.support.rogue import RogueLoginFixture


class RogueLoginTests(RogueLoginFixture):
    def test_played_run_keeps_tutorial_complete_after_exit(self):
        self.start()
        self.set(in_game=0)
        before = self.state()
        policy = SimpleNamespace(allows=lambda cmd: cmd == 88029)
        frames = [(0, 10201, generator.build_frame(10201, b"")[:11], b"", 0, None)]
        result, payloads = recovery.prepare_login_frames(
            frames, self.db, UID, generator, policy
        )
        self.assertEqual([row[1] for row in result], [88029, 10201])
        self.assertEqual(
            codec.decode(payloads[88029], "sc_88029"),
            dict(template_id=100001, finish_guide=1),
        )
        self.assertEqual(self.state(), before)

    def test_idle_removes_all_duplicate_old_run_packets_before_login_complete(self):
        before = self.state()
        packets = self.flood()
        self.assert_sequence(packets, active=False)
        self.assertEqual(self.state(), before)
        bond = packets[0][1]
        out = self.svc.get_outside_data(UID)
        self.assertEqual(
            bond,
            {key: out[key] for key in ("activity_id", "next_timestamps", "fetters_id")},
        )

    def test_active_run_replaces_capture_once_and_preserves_hp_and_attributes(self):
        self.start()
        before = self.state()
        packets = self.flood()
        self.assert_sequence(packets)
        values = {cmd: obj for cmd, obj, raw in packets}
        self.assertEqual(
            values[88013]["attr_list"], json.loads(self.saved()["attr_list_json"])
        )
        self.assertEqual(
            values[88019]["hero_list"], json.loads(self.saved()["hero_list_json"])
        )
        self.assertEqual(self.state(), before)

    def test_fresh_missing_capture_still_prepares_full_active_snapshot(self):
        self.start()
        before = self.state()
        packets = self.flood(fresh=True, captured=False)
        self.assert_sequence(packets)
        self.assertEqual(self.state(), before)

    def test_no_longer_in_game_never_replays_stale_run_tail(self):
        self.start()
        self.set(in_game=0)
        before = self.state()
        self.assert_sequence(self.flood(), active=False)
        self.assertEqual(self.state(), before)

    def test_empty_attributes_and_heroes_are_legitimate_zero_byte_packets(self):
        self.start()
        self.set(attr_list_json="[]", hero_list_json="[]")
        before = self.state()
        packets = self.flood()
        self.assert_sequence(packets)
        self.assertEqual(
            {cmd: raw for cmd, obj, raw in packets if cmd in (88013, 88019)},
            {88013: b"", 88019: b""},
        )
        self.assertEqual(self.state(), before)

    def test_none_or_empty_required_snapshot_never_sends_any_login_bytes(self):
        self.start()
        for target in ("sc_88001", "sc_88013", "sc_88019"):
            for bad in (None, b""):
                before = self.state()
                real = recovery.encode
                with (
                    patch.object(
                        recovery,
                        "encode",
                        side_effect=lambda name, *a, target=target, bad=bad, real=real, **kw: (
                            bad if name == target else real(name, *a, **kw)
                        ),
                    ),
                    self.assertRaises(OperationError),
                ):
                    self.flood()
                self.assertEqual(self.raw, [])
                self.assertEqual(self.state(), before)

    def test_missing_or_failed_bond_snapshot_stops_before_send(self):
        self.start()
        for fault in ("raise", "none", "empty"):
            before = self.state()
            with self.assertRaises(ValueError):
                self.flood(fail_bond=fault)
            self.assertEqual(self.raw, [])
            self.assertEqual(self.state(), before)

    def test_policy_missing_active_tail_refuses_partial_recovery(self):
        self.start()
        before = self.state()
        for cmd in (88013, 88019):
            with self.assertRaises(ValueError):
                self.flood(deny=cmd)
            self.assertEqual(self.raw, [])
            self.assertEqual(self.state(), before)

    def test_pending_event_and_shop_restore_exact_saved_candidates_no_roll(self):
        self.start()
        event = dict(event_id=30010, opt_list=[dict(opt_id=300101)], trigger_type=1)
        self.set(other_info_json=json.dumps(event))
        before = self.state()
        with patch(
            "random.choice", side_effect=AssertionError("login must not reroll")
        ):
            packets = self.flood()
        self.assert_sequence(packets, pending=(88023,))
        self.assertEqual(self.state(), before)
        self.assertEqual(next(obj for cmd, obj, raw in packets if cmd == 88023), event)
        shop = dict(
            event_type=rogue.RogueTeamConst.POP_EVENT_SHOP,
            param_list=[
                dict(index=1, param=1410101, rare=3, discount=100, buy_times=1)
            ],
        )
        self.set(other_info_json="{}", shop_info_json=json.dumps(shop))
        before = self.state()
        with patch(
            "random.choice", side_effect=AssertionError("login must not reroll")
        ):
            packets = self.flood()
        self.assert_sequence(packets, pending=(88027,))
        self.assertEqual(self.state(), before)
        actual = next(obj for cmd, obj, raw in packets if cmd == 88027)["shop_info"][
            "param_list"
        ]
        self.assertEqual(actual[0]["param"], 1410101)
        self.assertEqual(actual[0]["rare"], 3)

    def test_real_battle_reward_queue_restores_without_new_award_or_room_step(self):
        self.start()
        self.assertEqual(
            self.svc.settle_battle_node(
                UID, 101, win=True, battle_info=dict(battle_time=45000)
            )[0],
            0,
        )
        before = self.state()
        pending = json.loads(self.saved()["other_info_json"])
        with patch(
            "random.choice", side_effect=AssertionError("login must not reroll")
        ):
            packets = self.flood()
        self.assert_sequence(packets, pending=(88015,))
        self.assertEqual(self.state(), before)
        actual = next(obj for cmd, obj, raw in packets if cmd == 88015)["other_info"]
        self.assertEqual(
            actual["param_list"], self.svc._norm_event(pending)["param_list"]
        )
        again = self.flood()
        self.assertEqual(again, packets)
        self.assertEqual(self.state(), before)

    def test_ending_plot_and_ready_settle_restore_once_without_progression(self):
        self.start()
        self.set(floor_num=3, floor_state=1, pending_ending=6, ending_won=1)
        for phase, played in (("ending_plot", False), ("ready_settle", True)):
            meta = flow.flow(self.saved())
            meta.update(phase=phase, plot_played=played)
            flow.save_flow(self.svc, UID, 100001, meta)
            before = self.state()
            packets = self.flood()
            self.assert_sequence(packets, pending=(88217,))
            self.assertEqual(self.state(), before)
            self.assertEqual(
                next(obj for cmd, obj, raw in packets if cmd == 88217),
                dict(id=6, state=int(played)),
            )

    def test_pending_frame_failure_never_sends_partial_run(self):
        self.start()
        self.set(
            other_info_json=json.dumps(
                dict(event_id=30010, opt_list=[dict(opt_id=300101)], trigger_type=1)
            )
        )
        real = recovery.encode
        before = self.state()
        with (
            patch.object(
                recovery,
                "encode",
                side_effect=lambda name, *a, real=real, **kw: (
                    None if name == "sc_88023" else real(name, *a, **kw)
                ),
            ),
            self.assertRaises(OperationError),
        ):
            self.flood()
        self.assertEqual(self.raw, [])
        self.assertEqual(self.state(), before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
