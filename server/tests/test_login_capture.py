import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing, redirect_stdout
from datetime import datetime
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import server.storage.account_db as account_db
import server.storage.save_generator as save_generator
import server.tools.capture.convert as convert
from server import SERVER_ROOT
from server.capture import cli
from server.capture.login_capture import parse_login_stream
from server.engine.game_clock import ZONE
from server.network.login import load_login_push
from server.network.protocol.codec import encode
from server.network.transport import pack_down

HERO_ID = 1011
DAILY_TASK_ID = 9900001
IMPORT_NOW = int(datetime(2026, 12, 3, 5, 30, tzinfo=ZONE).timestamp())


def frame(cmd, body=None):
    return pack_down(cmd, b"" if body is None else encode(f"sc_{cmd}", body))


def login_capture(captured_at, *, task_progress=0):
    core = {
        12009: {"user_level": 30},
        13009: {"equip_list": []},
        14009: {
            "hero_info_list": [
                {"hero_base_info": {"id": HERO_ID, "level": 1, "star": 1}, "unlock": 1}
            ]
        },
        15009: {"currency_list": []},
        17009: {"material_list": []},
        23009: {"nick": "抓包测试", "total_exp": 0},
        46011: {"servant_list": []},
        28001: {
            "assignment_list": [
                {"id": DAILY_TASK_ID, "progress": task_progress, "complete_flag": 0}
            ]
        },
    }
    return b"".join(frame(cmd, body) for cmd, body in core.items()) + frame(
        10201, {"timestamp": captured_at}
    )


def write_master(path):
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript(
            (SERVER_ROOT / "storage" / "data" / "db_schema.sql").read_text("utf-8")
        )
        conn.execute("INSERT INTO activity(uid, activity_id) VALUES (1, 1)")
        conn.execute(
            "INSERT INTO task_cfg(task_id, name, task_type, need) VALUES (?, '每日测试', 6, 5)",
            (DAILY_TASK_ID,),
        )
        for seq, cmd in enumerate(
            (12009, 13009, 14009, 15009, 17009, 23009, 46011, 24009, 28001, 10201), 1
        ):
            conn.execute(
                "INSERT INTO login_push(seq, cmd, header, payload) VALUES (?, ?, ?, X'')",
                (seq, cmd, pack_down(cmd)[:11]),
            )
        conn.commit()


class LoginStreamTest(unittest.TestCase):
    def test_stream_must_end_with_single_login_completion(self):
        frames = parse_login_stream(frame(12009, {"user_level": 1}) + frame(10201))
        self.assertEqual([row["cmd"] for row in frames], [12009, 10201])
        for raw in (
            frame(12009),
            frame(10201),
            frame(10201) + frame(12009),
            frame(12009) + frame(10201) + frame(10201),
        ):
            with self.assertRaises(ValueError):
                parse_login_stream(raw)

    def test_backhome_detail_is_optional_trailer(self):
        raw = frame(12009) + frame(10201) + frame(58003)
        self.assertEqual(parse_login_stream(raw, allow_backhome=True)[-1]["cmd"], 58003)
        with self.assertRaises(ValueError):
            parse_login_stream(raw)
        with self.assertRaises(ValueError):
            parse_login_stream(
                frame(12009) + frame(10201) + frame(12009), allow_backhome=True
            )

    def test_truncated_stream_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_login_stream((frame(12009) + frame(10201))[:-1])


class CaptureImportTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "server"
        self.root.mkdir()
        self.master = Path(temp.name) / "master.db"
        write_master(self.master)
        for target in (
            patch.object(save_generator, "SLOTS", self.root),
            patch.object(account_db, "STATE_ROOT", self.root),
        ):
            target.start()
            self.addCleanup(target.stop)

    def run_cli(self, *argv):
        with redirect_stdout(StringIO()) as output:
            return cli.main([*argv, "--master", str(self.master)]), output.getvalue()

    def test_import_creates_save_under_state_root_and_protects_uids(self):
        source = self.root.parent / "official.bin"
        source.write_bytes(login_capture(IMPORT_NOW - 60))
        status, output = self.run_cli(
            "--import-file", str(source), "--uid", "246813579", "--name", "导入测试"
        )
        self.assertEqual(status, 0, output)
        save = self.root / "导入测试.db"
        with closing(account_db.AccountDB(str(save))) as db:
            self.assertEqual(
                db.query("SELECT uid, nick FROM users"),
                [{"uid": 246813579, "nick": "抓包测试"}],
            )
            self.assertEqual(db.get_system_config("save.profile"), "capture_import_v1")
            _, cmd, _, _, dynamic, _ = load_login_push(db)[-1]
        self.assertEqual((cmd, dynamic), (10201, 1))
        self.assertTrue(
            (self.root / "logs" / "captures" / "导入测试.report.json").is_file()
        )
        self.assertEqual(len(list((self.root.parent / "db_backup").glob("*.db"))), 1)

        status, output = self.run_cli(
            "--import-file", str(source), "--uid", "246813579", "--name", "重复UID"
        )
        self.assertEqual(status, 1)
        self.assertIn("UID", output)
        self.assertFalse((self.root / "重复UID.db").exists())


class CaptureGameDayTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)
        self.master = self.dir / "master.db"
        write_master(self.master)
        previous = os.environ.get("TZ")
        os.environ["TZ"] = "UTC"
        time.tzset()

        def restore():
            if previous is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = previous
            time.tzset()

        self.addCleanup(restore)

    def convert_at(self, captured_at):
        source = self.dir / f"{captured_at}.bin"
        source.write_bytes(login_capture(captured_at, task_progress=3))
        with patch.object(convert.time, "time", return_value=IMPORT_NOW):
            return convert.convert_capture(source, self.master, 135792468)

    def test_daily_progress_uses_utc8_five_am_boundary(self):
        # Host-local UTC would put both instants after the same 05:00
        before_reset = self.convert_at(
            int(datetime(2026, 12, 3, 4, 30, tzinfo=ZONE).timestamp())
        )
        self.assertFalse(before_reset["periodic_tasks"]["same_game_day"])
        self.assertEqual(before_reset["restored_rows"]["daily_tasks"], 0)
        after_reset = self.convert_at(
            int(datetime(2026, 12, 3, 5, 10, tzinfo=ZONE).timestamp())
        )
        self.assertTrue(after_reset["periodic_tasks"]["same_game_day"])
        self.assertTrue(after_reset["periodic_tasks"]["same_game_week"])
        self.assertEqual(after_reset["restored_rows"]["daily_tasks"], 1)


if __name__ == "__main__":
    unittest.main()
