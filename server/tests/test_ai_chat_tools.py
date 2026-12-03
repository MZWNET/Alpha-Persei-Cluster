import json
import unittest
from contextlib import closing

from server.domains.ai import compaction
from server.domains.ai.game_tools import ChatGameTools, search_mail_catalog
from server.storage.account_db import AccountDB


class AIChatToolTests(unittest.TestCase):
    def test_summary_fingerprint_rejects_changed_history_and_clear(self):
        with closing(AccountDB.new_save_workspace()) as db:
            db.execute("INSERT INTO users(uid,nick) VALUES(?,?)", (42, "管理员"))
            history = [
                {"char_id": 7, "role": "user", "timestamp": 100, "content": "你好"},
                {
                    "char_id": 7,
                    "role": "assistant",
                    "timestamp": 101,
                    "content": "你好",
                },
            ]
            state = {
                "text": "打过招呼",
                "start": 100,
                "through": 101,
                "fingerprint": compaction.fingerprint(history),
            }
            db.set_system_config(compaction.storage_key(42, 7), json.dumps(state))
            self.assertEqual(compaction.load(db, 42, 7, history), state)
            changed = [history[0], {**history[1], "content": "再见"}]
            self.assertIsNone(compaction.load(db, 42, 7, changed))
            db.execute(
                "UPDATE users SET extra=? WHERE uid=?",
                (json.dumps({"ai_chat_clear_ts": {"7": 101}}), 42),
            )
            self.assertIsNone(compaction.load(db, 42, 7, history))

    def test_hidden_catalog_item_cannot_be_found_or_sent(self):
        with closing(AccountDB.new_save_workspace()) as db:
            db.execute("INSERT INTO users(uid,nick) VALUES(?,?)", (42, "管理员"))
            db.execute(
                "INSERT OR REPLACE INTO item_catalog(id,name,type) VALUES(?,?,?)",
                (53004, "隐藏物品", 1),
            )
            self.assertEqual(search_mail_catalog(db, "53004")["items"], [])
            tools = ChatGameTools(
                db, 42, {"char_id": 7, "char_name": "修正者"}, 1, "给我1个隐藏物品"
            )
            result = tools.run(
                "send_game_mail",
                {
                    "title": "礼物",
                    "content": "请收下",
                    "attachments": [{"id": 53004, "number": 1}],
                },
            )
            self.assertFalse(result["ok"])
            self.assertEqual(
                db.query("SELECT mail_id FROM mail WHERE uid=?", (42,)), []
            )
            self.assertEqual(
                db.query(
                    "SELECT item_id FROM ops_common WHERE uid=? AND kind=?",
                    (42, "ai_chat_mail"),
                ),
                [],
            )
