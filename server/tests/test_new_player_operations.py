"""Guide completion persists through cold reads, legacy migrations, and login floods."""

import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import server.engine.generator as generator
import server.network.login as login
import server.network.protocol.codec as codec
import server.storage.account_db as account_db
import server.storage.save_generator as save_generator
from server import SERVER_ROOT
from server.domains.new_player.service import gateway_new_player
from server.network.transport import unpack_down
from server.storage.account_db import AccountDB
from server.storage.save_generator import SaveOptions, build_save_workspace
from server.tests.support.memory import UID, MemoryTests
from server.tools.capture.convert import convert_capture


def _write_minimal_master(path: Path):
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript(
            (SERVER_ROOT / "storage" / "data" / "db_schema.sql").read_text("utf-8")
        )
        conn.execute("INSERT INTO activity(uid, activity_id) VALUES (1, 1)")
        for seq, cmd in enumerate(
            (12009, 13009, 14009, 15009, 17009, 23009, 46011, 24009, 28001, 10201), 1
        ):
            conn.execute(
                "INSERT INTO login_push(seq, cmd, header, payload) VALUES (?, ?, ?, X'')",
                (seq, cmd, generator.build_frame(cmd, b"")[:11]),
            )
        conn.commit()


def _create_legacy_guide_table(conn: sqlite3.Connection):
    conn.execute("DROP TABLE IF EXISTS guide")
    conn.execute(
        """
        CREATE TABLE guide (
            uid INTEGER NOT NULL,
            guide_id INTEGER NOT NULL,
            name TEXT DEFAULT '',
            kind TEXT DEFAULT 'main',
            PRIMARY KEY (uid, guide_id)
        )
        """
    )


class GuidePersistenceTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        self.db.set_system_config("save.generation_version", 1)

    def _temp_dir(self) -> Path:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        return Path(temp.name)

    def guide_rows(self, db=None, uid=UID):
        return [
            (row["guide_id"], row["kind"])
            for row in (db or self.db).query(
                "SELECT guide_id,kind FROM guide WHERE uid=? ORDER BY guide_id, kind",
                (uid,),
            )
        ]

    def guide_list(self, cmd, db, uid=UID):
        return codec.decode(
            generator.gen_payload(cmd, uid=uid, db=db), "sc_" + str(cmd)
        )["mod_guide_list"]

    def test_guide_completion_persists_through_cold_read_and_skips_gateway(self):
        strong, strong_response = self.call(12012, {"mod_guide_id": 501}, 12013)
        self.assertEqual(strong["result"], 0)
        self.assertEqual(strong_response.scs, [12013])
        weak, weak_response = self.call(12112, {"mod_guide_id": 1005}, 12113)
        self.assertEqual(weak["result"], 0)
        self.assertEqual(weak_response.scs, [12113])
        self.assertEqual(self.guide_rows(), [(501, "base"), (1005, "weak")])

        cold = AccountDB.new_save_workspace()
        self.addCleanup(cold.close)
        self.db._checked_conn().backup(cold._checked_conn())
        self.assertEqual(self.guide_list(12011, cold), [501])
        self.assertEqual(self.guide_list(12111, cold), [1005])
        self.assertFalse(gateway_new_player(cold, UID))

    def test_overlapping_strong_and_weak_guide_ids_coexist(self):
        self.call(12012, {"mod_guide_id": 2201}, 12013)
        self.call(12112, {"mod_guide_id": 2201}, 12113)
        self.call(12112, {"mod_guide_id": 3601}, 12113)
        self.call(12012, {"mod_guide_id": 3601}, 12013)

        self.assertEqual(
            self.guide_rows(),
            [(2201, "base"), (2201, "weak"), (3601, "base"), (3601, "weak")],
        )
        self.assertEqual(self.guide_list(12011, self.db), [2201, 3601])
        self.assertEqual(self.guide_list(12111, self.db), [2201, 3601])

    def test_non_fresh_login_flood_uses_guide_table_for_weak_and_strong_guides(self):
        self.db.execute("DELETE FROM server_global_config")
        self.call(12112, {"mod_guide_id": 10901}, 12113)
        self.call(12112, {"mod_guide_id": 2201}, 12113)
        self.call(12012, {"mod_guide_id": 2201}, 12013)

        rows = [
            (
                12,
                12011,
                generator.build_frame(12011, b"")[:11],
                b"",
                1,
                json.dumps({"mod_guide_list": [501]}),
            ),
            (
                13,
                12111,
                generator.build_frame(12111, b"")[:11],
                b"",
                0,
                json.dumps({"mod_guide_list": [3601]}),
            ),
            (
                192,
                10201,
                generator.build_frame(10201, b"")[:11],
                b"",
                1,
                None,
            ),
        ]
        written = []
        sock = SimpleNamespace(settimeout=lambda _: None, sendall=written.append)
        with (
            patch(
                "server.resource_delivery.versions.get_current_version",
                return_value="229",
            ),
            patch.object(login, "load_login_push", return_value=rows),
        ):
            login.send_login_flood(
                sock, self.db, UID, generator, frame_delay=0, log=lambda *a: None
            )

        packets = {
            packet["cmd"]: codec.decode(packet["payload"], f"sc_{packet['cmd']}")
            for packet in (unpack_down(frame) for frame in written)
            if packet["cmd"] in (12011, 12111)
        }
        self.assertEqual(set(packets), {12011, 12111})
        self.assertEqual(packets[12111]["mod_guide_list"], [2201, 10901])
        self.assertIn(2201, packets[12011]["mod_guide_list"])
        self.assertNotIn(10901, packets[12011]["mod_guide_list"])

    def test_migrates_legacy_seed_guide_pk_and_heals_overwrites(self):
        seed_path = self._temp_dir() / "seed_legacy.db"
        schema_sql = (SERVER_ROOT / "storage" / "data" / "db_schema.sql").read_text(
            "utf-8"
        )
        with closing(sqlite3.connect(seed_path)) as conn:
            conn.executescript(schema_sql)
            _create_legacy_guide_table(conn)
            conn.execute(
                "INSERT INTO users(uid, nick) VALUES (?, '海拉')", (2174928301,)
            )
            conn.executemany(
                "INSERT INTO guide(uid, guide_id, name, kind) VALUES (2174928301, ?, '', ?)",
                [(501, "main"), (1301, "weak"), (10901, "weak")],
            )
            for seq, cmd, dynamic, items in (
                (12, 12011, 1, [501, 1301]),
                (13, 12111, 0, [1301, 3601]),
            ):
                conn.execute(
                    "INSERT INTO login_push(seq, cmd, header, payload, dynamic, payload_json) "
                    "VALUES (?, ?, ?, X'', ?, ?)",
                    (
                        seq,
                        cmd,
                        generator.build_frame(cmd, b"")[:11],
                        dynamic,
                        json.dumps({"mod_guide_list": items}),
                    ),
                )
            conn.commit()

        migrated = AccountDB(str(seed_path))
        self.addCleanup(migrated.close)
        pk = [
            r["name"]
            for r in sorted(
                (
                    r
                    for r in migrated.query('PRAGMA table_info("guide")')
                    if r["pk"] > 0
                ),
                key=lambda r: r["pk"],
            )
        ]
        self.assertEqual(pk, ["uid", "guide_id", "kind"])
        rows = self.guide_rows(migrated, uid=2174928301)
        self.assertTrue(
            {(1301, "base"), (1301, "weak"), (3601, "weak"), (10901, "weak")}
            <= set(rows)
        )
        self.assertIn(1301, self.guide_list(12011, migrated, uid=2174928301))
        self.assertEqual(
            self.guide_list(12111, migrated, uid=2174928301), [1301, 3601, 10901]
        )
        self.assertNotIn(10901, self.guide_list(12011, migrated, uid=2174928301))

    def test_migrates_legacy_preset_guide_pk_and_heals_overwrites(self):
        root = self._temp_dir()
        preset_path = root / "preset_legacy.db"
        master = root / "master.db"
        _write_minimal_master(master)
        with patch.object(save_generator, "SLOTS", root):
            ws, _ = build_save_workspace(
                SaveOptions(
                    uid=UID,
                    level=10,
                    skip_intro=True,
                    skip_feature_guides=True,
                ),
                UID,
                master=master,
            )
            try:
                self.assertTrue({1301, 2201, 3601} <= set(self.guide_list(12011, ws)))
                self.assertTrue({1301, 2201, 3601} <= set(self.guide_list(12111, ws)))
                with closing(sqlite3.connect(preset_path)) as dst:
                    ws._checked_conn().backup(dst)
            finally:
                ws.close()
        with closing(sqlite3.connect(preset_path)) as conn:
            conn.execute(
                "DELETE FROM guide WHERE uid=? AND guide_id IN (1301, 2201, 3601) AND kind='base'",
                (UID,),
            )
            old_rows = conn.execute(
                "SELECT uid, guide_id, name, kind FROM guide"
            ).fetchall()
            _create_legacy_guide_table(conn)
            conn.executemany("INSERT INTO guide VALUES (?, ?, ?, ?)", old_rows)
            conn.commit()
        migrated = AccountDB(str(preset_path))
        self.addCleanup(migrated.close)
        self.assertTrue({1301, 2201, 3601} <= set(self.guide_list(12011, migrated)))
        self.assertTrue({1301, 2201, 3601} <= set(self.guide_list(12111, migrated)))

    def test_capture_import_preserves_strong_and_weak_guides(self):
        def frame(cmd, body):
            return generator.build_frame(cmd, codec.encode(f"sc_{cmd}", body))

        root = self._temp_dir()
        master = root / "master.db"
        _write_minimal_master(master)
        capture_path = root / "capture.bin"
        packets = [
            (12009, {"user_level": 30}),
            (12011, {"mod_guide_list": [501, 2201]}),
            (12111, {"mod_guide_list": [2201, 10901]}),
            (13009, {"equip_list": []}),
            (
                14009,
                {
                    "hero_info_list": [
                        {
                            "hero_base_info": {"id": 1011, "level": 1, "star": 1},
                            "unlock": 1,
                        }
                    ]
                },
            ),
            (15009, {"currency_list": []}),
            (17009, {"material_list": []}),
            (23009, {"nick": "抓包导档", "total_exp": 0}),
            (46011, {"servant_list": []}),
            (10201, {"timestamp": 1796000000}),
        ]
        capture_path.write_bytes(b"".join(frame(cmd, body) for cmd, body in packets))
        out_dir = root / "server"
        out_dir.mkdir()
        out_path = out_dir / "imported.db"
        with (
            patch.object(save_generator, "SLOTS", out_dir),
            patch.object(account_db, "STATE_ROOT", out_dir),
        ):
            convert_capture(capture_path, master, UID, output=out_path)
        imported = AccountDB(str(out_path))
        self.addCleanup(imported.close)
        self.assertIn(2201, self.guide_list(12011, imported))
        self.assertIn(2201, self.guide_list(12111, imported))
        self.assertIn(10901, self.guide_list(12111, imported))
        self.assertNotIn(10901, self.guide_list(12011, imported))

    def test_skip_intro_false_save_clears_gateway_new_player_after_first_login_flood(
        self,
    ):
        root = self._temp_dir()
        master = root / "master.db"
        _write_minimal_master(master)
        with patch.object(save_generator, "SLOTS", root):
            ws, _ = build_save_workspace(
                SaveOptions(
                    uid=UID,
                    level=1,
                    skip_intro=False,
                    skip_feature_guides=True,
                ),
                UID,
                master=master,
            )
        self.addCleanup(ws.close)
        self.assertTrue(gateway_new_player(ws, UID))

        rows = [
            (
                192,
                10201,
                generator.build_frame(10201, b"")[:11],
                b"",
                1,
                None,
            )
        ]
        sock = SimpleNamespace(settimeout=lambda _: None, sendall=lambda _: None)
        with (
            patch(
                "server.resource_delivery.versions.get_current_version",
                return_value="334",
            ),
            patch.object(login, "load_login_push", return_value=rows),
        ):
            login.send_login_flood(
                sock, ws, UID, generator, frame_delay=0, log=lambda *a: None
            )

        self.assertFalse(gateway_new_player(ws, UID))

    def test_progressed_skip_intro_false_save_without_first_login_marker_skips_gateway(
        self,
    ):
        self.assertTrue(gateway_new_player(self.db, UID))
        with self.subTest("nick_changed"):
            self.db.execute("UPDATE users SET is_changed_nick=1 WHERE uid=?", (UID,))
            self.assertFalse(gateway_new_player(self.db, UID))
        with self.subTest("chapter_cleared"):
            self.db.execute("UPDATE users SET is_changed_nick=0 WHERE uid=?", (UID,))
            self.db.execute(
                "INSERT INTO chapter(uid, id, clear_times) VALUES (?, 1010101, 1)",
                (UID,),
            )
            self.assertFalse(gateway_new_player(self.db, UID))


if __name__ == "__main__":
    unittest.main()
