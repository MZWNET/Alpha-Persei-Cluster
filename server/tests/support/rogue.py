import json
import struct
import sys
import zlib
from types import SimpleNamespace as NS
from typing import Any
from unittest.mock import patch

import server.domains.autochess.login as autochess_login
import server.domains.heroes.codec as hero_codec
import server.domains.minigames.service as mini
import server.domains.new_player.service as new_player_service
import server.domains.rogue_card.service as card
import server.domains.rogueteam.flow as flow
import server.domains.rogueteam.login as recovery
import server.domains.rogueteam.service as rogue
import server.engine.generator as generator
import server.engine.middleware as mw
import server.engine.schema_default as schema_default
import server.network.battle as udp
import server.network.login as login
import server.network.protocol.codec as codec
from server.domains.rogueteam.service import RogueTeamService
from server.tests.support.memory import NOW, UID, MemoryTests


class RogueLoginHelpers(MemoryTests):
    def flood(self, *, fresh=False, captured=True, fail_bond=None, deny=None):
        rows = []
        if captured:
            for i, cmd in enumerate(tuple(recovery.OWNED_COMMANDS) * 2):
                rows.append(
                    (
                        i + 1,
                        cmd,
                        generator.build_frame(cmd, b"")[:11],
                        b"invalid-old-run",
                        0,
                        None,
                    )
                )
        rows.append(
            (
                192,
                10201,
                generator.build_frame(10201, b"")[:11],
                schema_default.build("sc_10201"),
                0,
                None,
            )
        )

        class Policy:
            def __init__(self, *args):
                pass

            def allows(self, cmd):
                return (cmd in recovery.OWNED_COMMANDS or cmd == 10201) and cmd != deny

            def report(self, log):
                pass

            def allows_empty_default(self, *args):
                return True

        stubs = {
            "server.domains.new_player.login_policy": NS(LoginPolicy=Policy),
            "server.domains.activities.birthday": NS(
                ensure_official_mail=lambda *a: False
            ),
            "server.domains.peripherals.cosmetics": NS(
                ensure_support_cosmetic_mails=lambda *a: []
            ),
            "server.domains.commerce.entitlements": NS(settle=lambda *a, **kw: None),
            "server.domains.heroes.trust": NS(
                TrustService=NS(
                    get_instance=lambda: NS(
                        get_displace_limit_payload=lambda *a: dict(limit_list=[]),
                        get_combo_skill_payload=lambda *a: dict(
                            info=dict(skill_list=[])
                        ),
                    )
                )
            ),
            "server.domains.ai.translator": NS(
                AITranslator=NS(
                    get_instance=lambda **kw: NS(
                        trigger_login_greeting=lambda *a, **kw: None
                    )
                )
            ),
        }

        def generate(cmd, **kw):
            if cmd == 88315:
                if fail_bond == "raise":
                    raise ValueError("isolated bond generator fault")
                if fail_bond == "none":
                    return None
                if fail_bond == "empty":
                    return b""
                return generator.gen_payload(cmd, **kw)
            self.assertNotIn(
                cmd,
                recovery.OWNED_COMMANDS,
                "must retain pre-encoded authoritative snapshot",
            )
            return schema_default.build("sc_" + str(cmd))

        facade = NS(build_frame=generator.build_frame, gen_payload=generate)
        self.raw = []
        logs = []
        with (
            patch.dict(sys.modules, stubs),
            patch.object(new_player_service, "enabled", return_value=fresh),
            patch.object(login, "load_login_push", return_value=rows),
            patch.object(
                login, "reconcile_oath_rights_before_login", return_value=False
            ),
            patch.object(
                autochess_login,
                "prepare_login_frames",
                side_effect=lambda frames, *a, **kw: (frames, {}),
            ),
        ):
            login.send_login_flood(
                NS(sendall=self.raw.append, settimeout=lambda _: None),
                self.db,
                UID,
                facade,
                frame_delay=0,
                log=lambda *a: logs.append(a),
            )
        packets = []
        for wire in self.raw:
            cmd = struct.unpack(">H", wire[5:7])[0] + (65536 if wire[4] else 0)
            if cmd in recovery.OWNED_COMMANDS or cmd == 10201:
                body = zlib.decompress(wire[11:]) if wire[2] else wire[11:]
                packets.append((cmd, codec.decode(body, "sc_" + str(cmd)), body))
        return packets

    def assert_sequence(self, packets, pending=(), active=True):
        self.assertEqual(
            [cmd for cmd, obj, raw in packets],
            [88315, 88211]
            + ([88001, 88013, 88019, *pending] if active else [])
            + [10201],
        )
        self.assertEqual(sum(cmd == 88315 for cmd, obj, raw in packets), 1)
        self.assertEqual(
            next(obj for cmd, obj, raw in packets if cmd == 88211), dict(id=0, value=0)
        )


class RogueBattleHelpers(MemoryTests):
    node: int

    def enter(self, kind=78, dest=None, times=1):
        packet, response = self.call(
            54030,
            dict(
                common_info=dict(
                    type=kind,
                    dest=self.node if dest is None else dest,
                    activity_id=1100,
                    battle_times=times,
                    hero_list=[dict(hero_id=1084, hero_type=1)],
                )
            ),
            54031,
        )
        if packet["result"] == 0:
            self.bid = self.conn.battle_id[0]
        return packet, response

    def finish(self, result=1, bid=None):
        bid = bid or self.bid
        raw = (
            udp._f_varint2(1, bid)
            + udp._f_varint2(2, UID)
            + udp._f_varint2(3, result)
            + udp._f_bytes(
                4, udp._f_varint2(1, int(result == 1)) + udp._f_varint2(2, 45000)
            )
        )
        got, uid, result, info = udp.parse_battle_result(raw)
        self.assertEqual((got, uid), (bid, UID))
        mw.get_battle_session(bid)["result_data"] = dict(result=result, info=info)
        return self.call(54032, dict(battle_id=bid), 54033)

    def packets(self, response, sc):
        return [
            codec.decode(f["payload"], "sc_" + str(sc))
            for f in response.frames
            if f["sc"] == sc
        ]


class RogueBattleFixture(RogueBattleHelpers):
    def setUp(self):
        super().setUp()
        for change in (
            patch("time.time", return_value=NOW),
            patch.dict(mw._BATTLE_SESSIONS, {}, clear=True),
        ):
            change.start()
            self.addCleanup(change.stop)
        self.svc = rogue.RogueTeamService.get(db=self.db)
        self.ctx = self.conn.to_handler_ctx()
        self.db.upsert(
            "hero", UID, hero_codec.initial_hero_row(1084, 100), keys=("uid", "id")
        )
        for iid in (1, 2, 4):
            self.db.set_currency(UID, iid, 1000)
        self.db.upsert(
            "rogueteam_user",
            UID,
            dict(template_id=100001, max_difficult=4),
            keys=("uid", "template_id"),
        )
        for iid in (70, 71):
            self.db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,type) VALUES(?,1)", (iid,)
            )
        self.assertEqual(
            self.svc.start_run(UID, 100001, 1, [dict(hero_id=1084)], [])[0], 0
        )
        self.simple()

    def saved(self):
        return self.db.get("rogueteam_session", UID, "AND template_id=?", (100001,))

    def set(self, **kw):
        self.db.upsert(
            "rogueteam_session",
            UID,
            dict(template_id=100001, **kw),
            keys=("uid", "template_id"),
        )

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "rogueteam_user",
                "rogueteam_session",
                "rogueteam_history",
                "rogueteam_illustrated",
                "users",
                "currency",
                "material",
                "hero",
                "chapter",
                "stage_sub",
                "history_cmd",
                "task",
            )
        }

    def simple(self, terminal=False):
        nodes: list[dict[str, Any]]
        if terminal:
            nodes = [
                dict(
                    node_id=307,
                    col=7,
                    row=1,
                    node_type=4,
                    state=0,
                    param=4103304,
                    next_id_list=[],
                )
            ]
            self.set(floor_num=3, floor_state=0, pending_ending=6, ending_won=0)
        else:
            nodes = [
                dict(
                    node_id=101,
                    col=1,
                    row=1,
                    node_type=1,
                    state=0,
                    param=4101101,
                    next_id_list=[201],
                ),
                dict(
                    node_id=201,
                    col=2,
                    row=1,
                    node_type=1,
                    state=2,
                    param=4101102,
                    next_id_list=[],
                ),
            ]
            self.set(floor_num=1, floor_state=0, pending_ending=0, ending_won=0)
        meta = flow.flow(self.saved())
        meta.update(phase="active", hidden=False)
        flow.save_flow(self.svc, UID, 100001, meta)
        self.set(
            map_info_json=json.dumps(nodes),
            select_node_id=0,
            other_info_json="{}",
            shop_info_json="{}",
        )
        self.node = nodes[0]["node_id"]
        self.assertEqual(self.svc.select_node(UID, self.node)[0], 0)
        return nodes


class RogueLoginFixture(RogueLoginHelpers):
    def setUp(self):
        super().setUp()
        clock = patch("time.time", return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.svc = rogue.RogueTeamService.get(db=self.db)
        self.db.upsert(
            "hero", UID, hero_codec.initial_hero_row(1084, 100), keys=("uid", "id")
        )
        self.db.upsert(
            "rogueteam_user",
            UID,
            dict(template_id=100001, max_difficult=4),
            keys=("uid", "template_id"),
        )
        self.raw = []

    def saved(self):
        return self.db.get("rogueteam_session", UID, "AND template_id=?", (100001,))

    def set(self, **kw):
        self.db.upsert(
            "rogueteam_session",
            UID,
            dict(template_id=100001, **kw),
            keys=("uid", "template_id"),
        )

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "rogueteam_user",
                "rogueteam_session",
                "rogueteam_history",
                "rogueteam_illustrated",
                "users",
                "currency",
                "material",
                "hero",
                "chapter",
                "stage_sub",
                "task",
                "claim_ledger",
            )
        }

    def start(self):
        self.assertEqual(
            self.svc.start_run(UID, 100001, 1, [dict(hero_id=1084)], [])[0], 0
        )
        nodes = [
            dict(
                node_id=101,
                col=1,
                row=1,
                node_type=1,
                state=0,
                param=4101101,
                next_id_list=[201],
            ),
            dict(
                node_id=201,
                col=2,
                row=1,
                node_type=1,
                state=2,
                param=4101102,
                next_id_list=[],
            ),
        ]
        self.set(
            map_info_json=json.dumps(nodes),
            select_node_id=0,
            other_info_json="{}",
            shop_info_json="{}",
        )
        self.assertEqual(self.svc.select_node(UID, 101)[0], 0)


class RogueTransitionFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        self.svc = RogueTeamService.get(db=self.db)
        for hid in (1084, 1050, 1039):
            self.db.upsert(
                "hero", UID, hero_codec.initial_hero_row(hid, 100), keys=("uid", "id")
            )
        self.assertEqual(
            self.svc.start_run(UID, 100001, 1, [dict(hero_id=1084)], [])[0], 0
        )

    def saved(self):
        return self.db.get("rogueteam_session", UID, "AND template_id=?", (100001,))

    def set(self, **kw):
        self.db.upsert(
            "rogueteam_session",
            UID,
            dict(template_id=100001, **kw),
            keys=("uid", "template_id"),
        )

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "rogueteam_session",
                "rogueteam_user",
                "rogueteam_illustrated",
                "rogueteam_history",
                "currency",
                "material",
            )
        }

    def attrs(self, **values):
        current = {
            a["attr_id"]: a["value"] for a in json.loads(self.saved()["attr_list_json"])
        }
        current.update({int(k): v for k, v in values.items()})
        self.set(
            attr_list_json=json.dumps(
                [dict(attr_id=k, value=v) for k, v in current.items()]
            )
        )
        return current

    def map(self, kind=1, selected=101, state=0, param=None):
        if param is None:
            param = 4101101 if kind == 1 else (50010 if kind == 6 else 30010)
        self.set(
            map_info_json=json.dumps(
                [
                    dict(
                        node_id=101,
                        col=1,
                        row=1,
                        node_type=kind,
                        state=state,
                        param=param,
                        next_id_list=[102],
                    ),
                    dict(
                        node_id=102,
                        col=2,
                        row=1,
                        node_type=1,
                        state=2,
                        param=4101102,
                        next_id_list=[],
                    ),
                ]
            ),
            select_node_id=selected,
            other_info_json="{}",
            shop_info_json="{}",
        )
        meta = flow.flow(self.saved())
        for k in ("pending_owner", "shop_owner", "stepped_nodes"):
            meta.pop(k, None)
        flow.save_flow(self.svc, UID, 100001, meta)

    def op(self, cmd, **data):
        return self.call(cmd, data, cmd + 1)

    def ok(self, cmd, **data):
        p, r = self.op(cmd, **data)
        self.assertEqual(p["result"], 0, (cmd, data, p, r.scs))
        return p, r

    def rejected(self, cmd, **data):
        before = self.state()
        p, r = self.op(cmd, **data)
        self.assertNotEqual(p["result"], 0, (cmd, data))
        self.assertEqual(before, self.state(), (cmd, data))
        return p, r

    def recruit_window(self):
        self.map(6, state=1)
        self.set(other_info_json=json.dumps(dict(event_type=3, param_list=[])))

    def reward_window(self, queue=False):
        self.map(1, state=1)
        p: dict[str, Any] = dict(
            event_type=1, param_list=[dict(index=1, param=1410101, rare=1)], drop_type=1
        )
        if queue:
            p["_queue"] = [
                dict(
                    event_type=2,
                    param_list=[dict(index=1, param=1310001, rare=1)],
                    drop_type=2,
                )
            ]
        self.set(other_info_json=json.dumps(p))


class RogueCardFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        self.svc = mini.MiniGameService.get_instance(self.db)
        self.svc.get_or_init_rogue_card(self.db, UID)

    def rec(self):
        return self.svc.get_or_init_rogue_card(self.db, UID)

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "rogue_card_game_record",
                "server_global_config",
                "task",
                "currency",
                "material",
            )
        }

    def call_rc(self, cmd, data):
        return self.call(cmd, data, cmd + 1)

    def begin(self, tid=101):
        self.assertEqual(self.call_rc(89602, dict(thread_id=tid))[0]["result"], 0)
        post = card.CFG["posts"][str(tid)]
        if post["story_id1"]:
            self.assertEqual(
                self.call_rc(
                    89604,
                    dict(thread_id=tid, story_id=post["story_id1"], story_id_index=1),
                )[0]["result"],
                0,
            )
        if not post["balatro_id"]:
            return 0
        packet, _ = self.call_rc(89618, dict(stage_id=post["balatro_id"]))
        self.assertEqual(packet["result"], 0)
        return packet["battle_id"]

    def challenge(self, deck=1, diff=1):
        packet, _ = self.call_rc(89618, dict(stage_id=201, deck=deck, diff=diff))
        self.assertEqual(packet["result"], 0)
        return packet["battle_id"]

    def saved(self, stage=101, gold=7, deck=0, diff=0):
        return codec.decode(
            codec.encode(
                "impermanence_save_data_net_rec",
                dict(
                    stage_id=stage,
                    gold=gold,
                    cur_round=1,
                    deck_id=deck,
                    difficulty=diff,
                    settle_data=dict(score=123, use_item_id=[1], enhance_id=[101]),
                ),
            ),
            "impermanence_save_data_net_rec",
        )

    def save(self, bid, kind, data):
        return self.call_rc(
            89620, dict(battle_id=bid, battle_type=kind, save_data=data)
        )

    def full(self):
        return codec.decode(self.svc.build_89601_payload(self.db, UID), "sc_89601")
