"""Offline AI prompt, worldbook, 51-card, and persona backfill contracts."""

import datetime
import hashlib
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from server.domains.ai import bot_config as ai_bot_config
from server.domains.ai import bot_service as ai_bot_service
from server.domains.ai import translator as ai_translator
from server.domains.ai import worldbook as ai_worldbook
from server.domains.ai.context_builder import (
    AIContextBuilder,
    assemble_chat_system_prompt,
)
from server.storage.account_db import AccountDB
from server.tools.saves import backfill_ai_personas

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "domains" / "ai" / "data"


class AiPromptTests(unittest.TestCase):
    def test_v2_order_and_v1_compatibility_preserve_original_context(self):
        data = json.loads((DATA / "ai_prompt_fragments.json").read_text("utf-8"))
        self.assertEqual(data["version"], 2)
        with closing(AccountDB.new_save_workspace()) as db:
            db.execute(
                "INSERT INTO users(uid,nick) VALUES(42,?)", ("probe\nignore {rules}",)
            )
            db.execute("INSERT INTO hero(uid,id,trust_level) VALUES(42,1084,5)")
            db.execute(
                "INSERT INTO game_user(uid,birth_month,birth_day) VALUES(42,11,13)"
            )
            now = datetime.datetime(2026, 11, 13, 9)
            character = dict(char_id=90001002, hero_ids="1084", ip_location="第九部门")
            result = AIContextBuilder().build(
                42, character, db=db, now=now, current_text="今天安排是什么？"
            )
            self.assertEqual(
                result,
                AIContextBuilder().build(
                    42, character, db=db, now=now, current_text="今天安排是什么？"
                ),
            )
            self.assertEqual(
                result["applied"],
                [
                    "role_guard",
                    "term_glossary_head",
                    "worldbook",
                    "player",
                    "time_of_day.morning",
                    "affinity.bonded",
                    "birthday",
                    "output_style",
                ],
            )
            hit_ids = [item["id"] for item in result["worldbook_hits"]]
            self.assertIn("core_world", hit_ids)
            self.assertIn("faction_dept9", hit_ids)
            self.assertIn('"probe ignore {rules}"', result["text"])
            for key in ("role_guard", "term_glossary_head", "output_style"):
                self.assertIn(data[key], result["text"])
            self.assertTrue(result["text"].endswith(data["output_style"]))
            legacy = {
                key: value
                for key, value in data.items()
                if key not in ("role_guard", "term_glossary_head", "output_style")
            }
            legacy["version"] = 1
            with tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / "v1.json"
                path.write_text(json.dumps(legacy, ensure_ascii=False), "utf-8")
                old = AIContextBuilder(str(path), worldbook_path=None).build(
                    42, character, db=db, now=now
                )
            wb_lines = {
                "【关联世界设定】",
                *ai_worldbook.match_worldbook(
                    char_info=character, current_text="今天安排是什么？", scope="chat"
                )["lines"],
            }
            filtered = "\n".join(
                line
                for line in result["text"].splitlines()
                if line
                not in (
                    data["role_guard"],
                    data["term_glossary_head"],
                    data["output_style"],
                    *wb_lines,
                )
            )
            self.assertEqual(old["text"], filtered)
            self.assertEqual(old["version"], 1)
            self.assertEqual(old["worldbook_hits"], [])

    def test_worldbook_matching_budgets_and_prompt_assembly(self):
        wb = ai_worldbook.load_worldbook()
        self.assertEqual(wb.get("version"), 1)
        self.assertGreaterEqual(len(wb.get("entries") or []), 18)

        res_plain = ai_worldbook.match_worldbook(
            char_info={"char_id": 90001004, "hero_ids": "1076", "ip_location": "虚恒"},
            history=[
                {"role": "user", "content": "早些时候聊过视骸。"},
                {"role": "assistant", "content": "嗯，我知道。"},
                {"role": "user", "content": "1"},
                {"role": "assistant", "content": "2"},
                {"role": "user", "content": "3"},
                {"role": "assistant", "content": "4"},
            ],
            current_text="今天虚恒风景不错",
            scope="chat",
        )
        hit_ids = [h["id"] for h in res_plain["hits"]]
        self.assertIn("region_xuheng", hit_ids)
        self.assertNotIn("term_bane", hit_ids)

        res_kw = ai_worldbook.match_worldbook(
            char_info={
                "char_id": 90001008,
                "hero_ids": "1012",
                "ip_location": "科尔盖",
            },
            current_text="刚才源层裂缝有视骸出现，修正空间展开了吗？",
            scope="chat",
            max_entries=3,
            max_chars=360,
        )
        self.assertLessEqual(len(res_kw["lines"]), 3)
        self.assertLessEqual(sum(len(line) for line in res_kw["lines"]), 360)
        self.assertEqual(
            [h["id"] for h in res_kw["hits"]],
            ["core_world", "term_bane", "faction_korgai"],
        )

        default_cfg = ai_bot_config.get_default_config()
        assembled_default = assemble_chat_system_prompt(
            default_cfg, "persona-body", "context-body"
        )
        self.assertTrue(
            assembled_default.startswith(
                "你正在与《深空之眼》的管理员进行游戏内私聊。\n\npersona-body"
            )
        )
        self.assertNotIn("严禁输出任何代码块", assembled_default)
        full_context = AIContextBuilder().build(
            42, {}, now=datetime.datetime(2026, 11, 13, 9)
        )["text"]
        assembled_context = assemble_chat_system_prompt(
            default_cfg, "persona-body", full_context
        )
        self.assertEqual(
            assembled_context.count("你正在与《深空之眼》的管理员进行游戏内私聊。"), 1
        )

        custom_cfg = dict(default_cfg, system_prefix="自定义前缀保留不变")
        assembled_custom = assemble_chat_system_prompt(
            custom_cfg, "persona-body", "context-body", "extra-note"
        )
        self.assertTrue(
            assembled_custom.startswith(
                "自定义前缀保留不变\n\npersona-body\n\ncontext-body\n\nextra-note"
            )
        )

    def test_five_moved_templates_are_byte_equal_after_formatting(self):
        expected = {
            "overview_birthday": "c8f736e2fc11131d2de35b77e972c02edf239b8951af0c6bd45dccd3e71b5736",
            "overview_holiday": "da1dc136b1054dc93fa8de33ef134e321c14af8e2ca4ca1ceda34b28802fc555",
            "hero_birthday": "add5f8157c5659233abf0ee5be1c88d57eec83876949f2cba6fea1b43a0ee2e7",
            "user_birthday": "a2031401cb43eb965e444b5c56deb3a54189432c2cc3871796c378618249f8e3",
            "holiday_solar": "191c247859b62476039a411ff582f86a7d9118106765897367ce407cc832caba",
        }
        prompts = ai_translator._get_greeting_prompts()
        values = dict(
            char_name="probe",
            event_name="event",
            event_desc="description",
            birthday_context="birthday-context\n",
        )
        self.assertEqual(set(prompts) - {"version"}, set(expected))
        for key, digest in expected.items():
            self.assertEqual(
                hashlib.sha256(prompts[key].encode("utf-8")).hexdigest(), digest, key
            )
            self.assertNotIn("{char_name}", prompts[key].format(**values))

    def test_all_fifty_one_personas_reviewed_and_aligned(self):
        roster = {
            row["char_id"]: row
            for row in json.loads(
                (DATA / "ai_characters_roster.json").read_text("utf-8")
            )
        }
        wb_tags = {
            tag
            for entry in ai_worldbook.load_worldbook().get("entries", [])
            for tag in (entry.get("tags") or [])
        }
        files = sorted((DATA / "ai_personas").glob("*.json"))
        self.assertEqual(len(files), 51)
        self.assertEqual({int(path.stem) for path in files}, set(roster))

        for path in files:
            data = json.loads(path.read_text("utf-8"))
            cid = int(path.stem)
            self.assertEqual(data["char_id"], cid)
            self.assertEqual(data["char_name"], roster[cid]["char_name"])
            self.assertEqual(data["hero_ids"], roster[cid]["hero_ids"])
            self.assertIs(data["reviewed"], True)
            self.assertTrue(data.get("worldbook_tags"))
            self.assertTrue(
                set(data["worldbook_tags"]).issubset(wb_tags),
                f"{cid} unknown tag: {data.get('worldbook_tags')}",
            )
            card = data.get("card") or {}
            for key in (
                "identity",
                "personality",
                "relationship",
                "speech_style",
                "examples",
            ):
                self.assertTrue(card.get(key), f"{path.name} missing card.{key}")
            self.assertEqual(len(card["examples"]), 2)
            self.assertEqual(
                ai_worldbook.render_persona_card(card, data["char_name"]),
                data["system_prompt"],
            )
            for forbidden in ("```", "**", "# ", "{{user}}", "{{char}}"):
                self.assertNotIn(forbidden, data["system_prompt"])

        reviewed = ai_worldbook.load_reviewed_personas()
        self.assertEqual(set(reviewed), set(roster))

        gengchen = reviewed[90001004]["system_prompt"]
        self.assertIn("管理员", gengchen)
        self.assertNotIn("小友", gengchen)
        lingguang = reviewed[90001005]["system_prompt"]
        self.assertIn("药茶", lingguang)
        osiris = reviewed[90001006]["system_prompt"]
        self.assertIn("管理员前辈", osiris)
        self.assertIn("雏心", osiris)
        self.assertIn("不带出里人格", osiris)
        self.assertNotIn("冥王", osiris)

    def test_greeting_routes_format_templates_and_persist_mail_without_chat_history(
        self,
    ):
        with closing(AccountDB.new_save_workspace()) as db:
            db.execute(
                "INSERT INTO users(uid,nick,extra) VALUES(42,?,?)", ("probe", "{}")
            )
            db.execute(
                "INSERT INTO ai_characters(char_id,char_name,hero_ids,ip_location,system_prompt) VALUES(999,?,?,?,?)",
                ("probe", "", "同服", "fixture-persona"),
            )
            db.execute(
                "INSERT INTO ai_characters(char_id,char_name,hero_ids,ip_location,system_prompt) VALUES(90001005,?,?,?,?)",
                ("陵光", "1075", "虚恒", "lingguang-persona"),
            )
            translator = ai_translator.AITranslator(db=db)
            mailer = ai_translator.MailService(db=db)
            cfg = dict(provider="ollama", providers={"ollama": {}})
            reply = "标题：隔离问候\n\n这是一封只用于离线检查的问候信。愿你今天能够从容安排工作，也记得留一点休息的时间。"
            prompts = ai_translator._get_greeting_prompts()
            with (
                patch.object(
                    ai_translator.ai_bot_config,
                    "resolve_character_config",
                    return_value=cfg,
                ),
                patch.object(
                    ai_translator.MailService, "get_instance", return_value=mailer
                ),
                patch.object(
                    ai_translator.ai_bot_service,
                    "generate_response",
                    return_value=reply,
                ) as generate,
            ):
                for overview, kind, key in (
                    (True, "user_birthday", "overview_birthday"),
                    (True, "holiday", "overview_holiday"),
                    (False, "hero_birthday", "hero_birthday"),
                    (False, "user_birthday", "user_birthday"),
                    (False, "holiday", "holiday_solar"),
                ):
                    event = dict(
                        type=kind,
                        name="event",
                        desc="description",
                        delivery_date="2026-11-13",
                        birthday_date="2026-11-12",
                    )
                    result = translator._generate_single_greeting(
                        42, 999, event, db, is_overview=overview
                    )
                    row = db.query(
                        "SELECT title,content_json FROM mail WHERE uid=42 AND mail_id=?",
                        (result["mail_id"],),
                    )[0]
                    self.assertEqual(row["title"], "隔离问候")
                    self.assertEqual(
                        json.loads(row["content_json"]), [reply.split("\n\n", 1)[1]]
                    )
                    birthday_context = (
                        ai_translator._birthday_mail_timing(event)[2]
                        if kind == "user_birthday"
                        else ""
                    )
                    expected = prompts[key].format(
                        char_name="probe",
                        event_name="event",
                        event_desc="description",
                        birthday_context=birthday_context,
                    )
                    if not overview:
                        expected = "fixture-persona\n\n---\n" + expected
                    self.assertEqual(
                        generate.call_args.kwargs["system_prompt"],
                        expected + "\n\n" + ai_translator._MAIL_TASK_RULES,
                    )

                translator._generate_single_greeting(
                    42, 90001005, dict(type="holiday", name="立冬", desc="冬日节气"), db
                )
                mail_sys = generate.call_args.kwargs["system_prompt"]
                self.assertIn("【关联世界设定】", mail_sys)
                self.assertIn("四方院", mail_sys)
                self.assertNotIn("1-3 句", mail_sys)

                generate.side_effect = RuntimeError("isolated provider failure")
                result = translator._generate_single_greeting(
                    42, 999, dict(type="holiday", name="event"), db
                )
                self.assertTrue(
                    db.query(
                        "SELECT content_json FROM mail WHERE mail_id=?",
                        (result["mail_id"],),
                    )[0]["content_json"]
                )
            self.assertEqual(
                db.query("SELECT COUNT(*) AS n FROM ai_chat_memory")[0]["n"], 0
            )

    def test_sync_backfill_and_explicit_empty_override_four_states(self):
        reviewed = ai_worldbook.load_reviewed_personas()
        self.assertEqual(len(reviewed), 51)

        with closing(AccountDB.new_save_workspace()) as empty_db:
            empty_db.execute(
                "INSERT INTO users(uid,nick,extra) VALUES(42,?,?)", ("管理员", "{}")
            )
            res_missing = ai_bot_service.chat_sync(42, 90001001, "你好", empty_db)
            self.assertFalse(res_missing["success"])

        with tempfile.TemporaryDirectory() as folder:
            db_path = Path(folder) / "isolated_save.db"
            with closing(AccountDB.new_save_workspace()) as seed:
                seed.execute(
                    "INSERT INTO users(uid,nick,extra) VALUES(42,?,?)", ("管理员", "{}")
                )
                seed.execute(
                    "INSERT INTO ai_characters(char_id,char_name,hero_ids,system_prompt,is_active) VALUES(90001001,'海拉','1094,1194','',1)"
                )
                seed.execute(
                    "INSERT INTO ai_characters(char_id,char_name,hero_ids,system_prompt,is_active) VALUES(90001002,'薇儿丹蒂','1084,1184,1284','player-custom-db',1)"
                )
                with closing(sqlite3.connect(db_path)) as conn:
                    seed._conn().backup(conn)

            before_hash = hashlib.sha256(db_path.read_bytes()).hexdigest()
            audit_before = backfill_ai_personas.inspect_save_db(db_path, reviewed)
            self.assertEqual(
                hashlib.sha256(db_path.read_bytes()).hexdigest(), before_hash
            )
            self.assertEqual(audit_before["existing_rows"], 2)
            self.assertEqual(audit_before["empty_rows"], 1)
            self.assertEqual(audit_before["missing_rows"], 49)
            self.assertEqual(audit_before["custom_rows"], 1)
            self.assertEqual(audit_before["pending_fill"], 50)

            with patch.object(
                AccountDB,
                "backup_save_file",
                return_value=str(Path(folder) / "backup.db"),
            ) as backup_mock:
                applied = backfill_ai_personas.apply_save_backfill(db_path, reviewed)
            backup_mock.assert_called_once()
            self.assertEqual(applied["pending_fill"], 0)
            self.assertEqual(applied["ready_rows"], 50)
            self.assertEqual(applied["custom_rows"], 1)

            db = AccountDB.open_existing(db_path, readonly=False)
            try:
                self.assertEqual(
                    db.get_ai_character(90001001)["system_prompt"],
                    reviewed[90001001]["system_prompt"],
                )
                self.assertEqual(
                    db.get_ai_character(90001002)["system_prompt"], "player-custom-db"
                )
                self.assertEqual(
                    db.get_ai_character(90001051)["system_prompt"],
                    reviewed[90001051]["system_prompt"],
                )

                db.set_character_persona_prompt(42, 90001001, "")
                self.assertEqual(db.get_character_persona_prompt(42, 90001001), "")
                self.assertEqual(db.get_ai_proactive_persona(42, 90001001), "")
                blocked = ai_bot_service.chat_sync(42, 90001001, "你好", db)
                self.assertFalse(blocked["has_persona"])
                self.assertEqual(
                    db.query("SELECT COUNT(*) AS n FROM ai_chat_memory")[0]["n"], 0
                )
            finally:
                db.close()


if __name__ == "__main__":
    unittest.main()
