"""Runtime LoginPolicy unlock push and resource_version regression tests."""

import json
import unittest
from unittest.mock import patch

import server.domains.heroes.codec as hero_codec
import server.domains.new_player.service as new_player_service
import server.engine.middleware as mw
import server.engine.timer_listeners  # noqa: F401
import server.network.protocol.codec as codec
from server.domains.inventory.service import _get_user_level_cfg
from server.domains.new_player.login_policy import LoginPolicy
from server.tests.support.memory import NOW, UID, MemoryTests


def _exp_for_level(level: int) -> int:
    cfg = _get_user_level_cfg()
    return sum(cfg[lv] for lv in range(1, level))


class LoginPolicyRuntimeUnlockTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)
        self.db.get_or_create_newbie_activity(UID)
        self.db.execute(
            "UPDATE newbie_activity SET trigger_time=?,completed_time=? WHERE uid=?",
            (NOW - 60, NOW + 86400, UID),
        )
        self.db.execute("INSERT OR REPLACE INTO item_catalog(id,type) VALUES(1,1)")
        self.db.execute("INSERT OR REPLACE INTO item_catalog(id,type) VALUES(12,1)")
        self.db.upsert(
            "hero", UID, hero_codec.initial_hero_row(1084, 100), keys=("uid", "id")
        )
        self.db.set_currency(UID, 4, 240)
        self._task_seq = 990000
        sessions = patch.dict(mw._BATTLE_SESSIONS, {}, clear=True)
        srv = patch.object(mw, "_BATTLE_SRV", [None])
        sessions.start()
        srv.start()
        self.addCleanup(sessions.stop)
        self.addCleanup(srv.stop)

    def _set_level(self, level: int, *, margin_to_next: int = 0):
        exp = _exp_for_level(level)
        if margin_to_next > 0:
            exp = _exp_for_level(level + 1) - margin_to_next
        self.db.execute(
            "UPDATE users SET level=?, exp=? WHERE uid=?", (level, exp, UID)
        )
        self.db.set_currency(UID, 12, exp)

    def _grant_exp_via_task(self, amount: int):
        self._task_seq += 1
        tid = self._task_seq
        self.db.execute(
            "INSERT INTO task_cfg(task_id,task_type,condition,need,activity_id,pre_id,reward_json) "
            "VALUES(?,1,0,1,0,0,?)",
            (tid, json.dumps([[12, amount]])),
        )
        self.db.execute(
            "INSERT INTO task(uid,task_id,task_type,progress,complete_flag,expired_ts,claimed_ts) "
            "VALUES(?,?,1,1,1,0,0)",
            (UID, tid),
        )
        return self.call(28014, {"id_list": [tid]}, 28015)

    def _seed_stage_prerequisites(self, stage_id: int):
        cfg = new_player_service.config()
        stages = cfg["stages"]
        chapters = cfg["chapters"]
        incoming = {}
        for sid_str, info in stages.items():
            for nxt in info.get("next", ()):
                incoming.setdefault(int(nxt), []).append(int(sid_str))

        needed = set()
        stack = [stage_id]
        visited = set()
        while stack:
            cur = stack.pop()
            if cur in visited or str(cur) not in stages:
                continue
            visited.add(cur)
            if cur != stage_id:
                needed.add(cur)
            stage = stages[str(cur)]
            for cid in stage.get("chapter_pre", ()):
                if str(cid) in chapters and chapters[str(cid)]["stages"]:
                    stack.append(int(chapters[str(cid)]["stages"][-1]))
            stack.extend(int(x) for x in stage.get("pre", ()))
            if stage.get("previous"):
                stack.append(int(stage["previous"]))
            inc = incoming.get(cur)
            if inc:
                stack.append(inc[0])

        for sid in sorted(needed):
            self.db.execute(
                "INSERT OR IGNORE INTO chapter(uid,id,clear_times,star_list) VALUES(?,?,1,'[1,1,1]')",
                (UID, sid),
            )

    def _clear_stage_via_battle(self, stage_id: int, *, story: bool):
        self._seed_stage_prerequisites(stage_id)
        if story:
            entry, _ = self.call(54034, {"stage_id": stage_id}, 54035)
            self.assertEqual(entry["result"], 0)
            bid = entry["battle_id"]
        else:
            entry, _ = self.call(
                54030,
                {
                    "common_info": {
                        "type": 1,
                        "dest": stage_id,
                        "hero_list": [{"hero_id": 1084, "hero_type": 1}],
                    }
                },
                54031,
            )
            self.assertEqual(entry["result"], 0)
            bid = self.conn.battle_id[0]
            assert bid is not None
            session = mw.get_battle_session(bid)
            assert session is not None
            session["result_data"] = {"result": 1, "info": {}}
        return self.call(54032, {"battle_id": bid}, 54033)

    def test_level_45_unlocks_polyhedron_and_matrix_mid_session_on_334(self):
        self.conn.resource_version = "334"
        self._set_level(44, margin_to_next=10)
        omitted = LoginPolicy(self.db, UID).omitted
        for cmd in (18001, 11003, 48001, 48003):
            self.assertIn(cmd, omitted)
        self.assertEqual(self.db.query("SELECT * FROM polyhedron_meta"), [])

        # Grant enough EXP to cross 44 -> 46 in one operation
        need_exp = _exp_for_level(46) - _exp_for_level(45) + 20
        _, response = self._grant_exp_via_task(need_exp)

        scs = response.scs
        for cmd in (48001, 48003, 11003, 18001):
            self.assertEqual(scs.count(cmd), 1, (cmd, scs))
        idx_17023 = scs.index(17023)
        idx_ack = scs.index(28015)
        for cmd in (48001, 48003, 11003, 18001):
            self.assertLess(idx_17023, scs.index(cmd))
            self.assertLess(scs.index(cmd), idx_ack)
        self.assertLess(scs.index(11003), scs.index(18001))

        act_pkt = codec.decode(
            next(f["payload"] for f in response.frames if f["sc"] == 11003), "sc_11003"
        )
        poly_pkt = codec.decode(
            next(f["payload"] for f in response.frames if f["sc"] == 18001), "sc_18001"
        )
        act = act_pkt["activity"]
        self.assertEqual(act["activity_id"], 4407301)
        self.assertEqual(act["state"], 1)
        self.assertLess(act["start_time"], act["stop_time"])
        self.assertEqual(poly_pkt["activity_id"], 4407301)
        meta_rows = self.db.query(
            "SELECT activity_id FROM polyhedron_meta WHERE uid=?", (UID,)
        )
        self.assertEqual([r["activity_id"] for r in meta_rows], [4407301])

        # Subsequent 46 -> 47 level-up must not re-push already unlocked frames
        _, next_resp = self._grant_exp_via_task(_exp_for_level(48) - _exp_for_level(46))
        for cmd in (48001, 48003, 11003, 18001):
            self.assertNotIn(cmd, next_resp.scs)

    def test_level_gated_unlocks_and_boss_dedup(self):
        self.conn.resource_version = "334"

        self._set_level(29, margin_to_next=5)
        _, resp30 = self._grant_exp_via_task(10)
        for cmd in (45201, 45101, 45001):
            self.assertEqual(resp30.scs.count(cmd), 1, (cmd, resp30.scs))
        self.assertLess(resp30.scs.index(45201), resp30.scs.index(45101))
        self.assertLess(resp30.scs.index(45101), resp30.scs.index(45001))

        self._set_level(39, margin_to_next=5)
        _, resp40 = self._grant_exp_via_task(10)
        for cmd in (44007, 44009, 44019, 44021, 44023):
            self.assertEqual(resp40.scs.count(cmd), 1, (cmd, resp40.scs))
        mythic_pkt = codec.decode(
            next(f["payload"] for f in resp40.frames if f["sc"] == 44019), "sc_44019"
        )
        self.assertEqual(mythic_pkt["open_difficulty_list"], [1])

        self._set_level(59, margin_to_next=5)
        _, resp60 = self._grant_exp_via_task(10)
        for cmd in (75009, 89801, 89021):
            self.assertEqual(resp60.scs.count(cmd), 1, (cmd, resp60.scs))
        self.assertNotIn(89013, resp60.scs)
        self.assertNotIn(55001, resp60.scs)

        self._set_level(64, margin_to_next=5)
        _, resp65 = self._grant_exp_via_task(10)
        self.assertEqual(resp65.scs.count(75017), 1)

    def test_stage_gated_unlocks(self):
        self.conn.resource_version = "334"
        self._set_level(35)

        _, skin_resp = self._clear_stage_via_battle(1030107, story=True)
        for cmd in (68151, 68185, 68161):
            self.assertGreaterEqual(skin_resp.scs.count(cmd), 1, (cmd, skin_resp.scs))

        _, tower_resp = self._clear_stage_via_battle(1030412, story=False)
        self.assertEqual(tower_resp.scs.count(41001), 1)

        _, alt_tower_resp = self._clear_stage_via_battle(1010412, story=False)
        self.assertNotIn(41001, alt_tower_resp.scs)

        _, warchess_resp = self._clear_stage_via_battle(1030508, story=True)
        self.assertEqual(warchess_resp.scs.count(49001), 1)
        self.assertEqual(warchess_resp.scs.count(49023), 1)

    def test_compound_hero_trial_unlock_combinations(self):
        self.db.execute(
            "INSERT OR REPLACE INTO activity(uid,activity_id,start_time,stop_time,state,theme,template,sub_activity_id_list) "
            "VALUES(?,4310701,1577836800,4102444800,1,43,107,'[]')",
            (UID,),
        )
        self.conn.resource_version = "229"

        # 1) Stage clear below level 20 does not push; reaching level 20 later pushes once
        self._set_level(19, margin_to_next=50)
        _, stage_first = self._clear_stage_via_battle(1030306, story=True)
        self.assertNotIn(11035, stage_first.scs)
        _, lv_second = self._grant_exp_via_task(60)
        self.assertEqual(lv_second.scs.count(11035), 1)
        trial_pkt = codec.decode(
            next(f["payload"] for f in lv_second.frames if f["sc"] == 11035),
            "sc_11035",
        )
        self.assertEqual(trial_pkt["activity_id"], 4310701)

        # 2) Same settlement first-clears 1030306 AND levels 19 -> 20
        self.db.execute("DELETE FROM chapter WHERE uid=?", (UID,))
        self._set_level(19, margin_to_next=5)
        _, both_resp = self._clear_stage_via_battle(1030306, story=True)
        self.assertEqual(both_resp.scs.count(11035), 1, both_resp.scs)

        # 3) Already level 20 while also leveling 20 -> 21 during 1030306 first-clear
        self.db.execute("DELETE FROM chapter WHERE uid=?", (UID,))
        self._set_level(20, margin_to_next=5)
        _, already_lv_resp = self._clear_stage_via_battle(1030306, story=True)
        self.assertEqual(already_lv_resp.scs.count(11035), 1, already_lv_resp.scs)

        # 4) Inactive root activity under Build 334 omits 11035
        self.db.execute("DELETE FROM chapter WHERE uid=?", (UID,))
        self.conn.resource_version = "334"
        self._set_level(20)
        _, theme44_resp = self._clear_stage_via_battle(1030306, story=True)
        self.assertNotIn(11035, theme44_resp.scs)

    def test_legacy_save_behavior_and_unlock_rollback_safety(self):
        # Rollback when sc_18001 fails to encode
        self.conn.resource_version = "334"
        self._set_level(44, margin_to_next=5)
        real_encode = self.conn.codec_encode

        def fail_18001(name, *args, **kwargs):
            return None if name == "sc_18001" else real_encode(name, *args, **kwargs)

        with patch.object(self.conn, "codec_encode", side_effect=fail_18001):
            _, rollback_resp = self._grant_exp_via_task(20)
        for cmd in (48001, 48003, 11003, 18001):
            self.assertNotIn(cmd, rollback_resp.scs)
        self.assertEqual(self.db.query("SELECT * FROM polyhedron_meta"), [])
        self.assertEqual(self.conn.to_handler_ctx().pending_frames, [])

        # Legacy save gets boss unlock at 30 via timer_listeners and no LoginPolicy push at 45
        self.db.execute("DELETE FROM server_global_config")
        self._set_level(29, margin_to_next=5)
        _, legacy_30 = self._grant_exp_via_task(10)
        for cmd in (45201, 45101, 45001):
            self.assertEqual(legacy_30.scs.count(cmd), 1)
        self._set_level(44, margin_to_next=5)
        _, legacy_45 = self._grant_exp_via_task(20)
        for cmd in (48001, 48003, 11003, 18001):
            self.assertNotIn(cmd, legacy_45.scs)

    def test_cs_66000_uses_connection_resource_version_334(self):
        self.conn.resource_version = "334"
        self.db.set_currency(UID, 45, 100)
        pkt, resp = self.call(66000, {"type": 1, "level": 1}, 66001)
        self.assertEqual(pkt["result"], 0)
        poly_pkt = codec.decode(
            next(f["payload"] for f in resp.frames if f["sc"] == 18001), "sc_18001"
        )
        self.assertEqual(poly_pkt["activity_id"], 4407301)
        claimed = self.db.query(
            "SELECT activity_id, level FROM polyhedron_policy_claimed WHERE uid=?",
            (UID,),
        )
        self.assertEqual(
            [dict(r) for r in claimed], [{"activity_id": 4407301, "level": 1}]
        )


if __name__ == "__main__":
    unittest.main()
