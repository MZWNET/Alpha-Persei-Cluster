"""Bounded per-save API/Flask/generator probes; no live accounts or external API."""

import copy
import hashlib
import json
import os
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch
from urllib.parse import quote

import server.domains.ai.api_profiles as profiles
import server.domains.ai.bot_config as ai_bot_config
import server.storage.gm_save_scope as gm_save_scope
from server.domains.mail.service import MailService, read_mail_dispatch_history
from server.storage.account_db import AccountDB

UID = 261026130001
CID = 90001001


def fixture(nick="测试存档"):
    db = AccountDB.new_save_workspace()
    db.upsert("users", UID, dict(nick=nick, level=70, extra="{}"))
    db.set_system_config("save.owner_uid", str(UID))
    db.execute(
        "INSERT INTO ai_characters(char_id,char_name,hero_ids,system_prompt,is_active) VALUES(?,?,?,'测试人格',1)",
        (CID, "海拉", "1094,1194"),
    )
    return db


def config(name="第一出口", **kwargs):
    return dict(
        name=name,
        provider="deepseek",
        model="fixture-flash",
        type="openai",
        base_url="https://fixture.invalid/v1",
        api_key="fixture-secret-alpha",
        **kwargs,
    )


class MailAuditTests(unittest.TestCase):
    def test_dispatch_history_is_isolated_by_save_and_uid(self):
        db = fixture()
        other = fixture()
        self.addCleanup(db.close)
        self.addCleanup(other.close)
        db.upsert("users", UID + 1, dict(nick="另一玩家", level=70, extra="{}"))
        mailer = MailService(db)
        gm, created = mailer.send_audited_mail(
            db, UID, "GM邮件", "正文", [{"item_id": 1, "count": 3}], "GM"
        )
        self.assertTrue(created)
        ai, created = mailer.send_ai_chat_mail(
            db, UID, CID, 123, "AI邮件", "正文", [], "海拉"
        )
        self.assertTrue(created)
        repeated, created = mailer.send_ai_chat_mail(
            db, UID, CID, 123, "重复", "正文", [], "海拉"
        )
        self.assertFalse(created)
        self.assertEqual(repeated, ai)
        mailer.send_audited_mail(db, UID + 1, "其他玩家", "正文", [], "GM")
        self.assertEqual(
            {row["mail_id"] for row in read_mail_dispatch_history(db, UID)},
            {gm["mail_id"], ai["mail_id"]},
        )
        self.assertEqual(
            [row["title"] for row in read_mail_dispatch_history(db, UID + 1)],
            ["其他玩家"],
        )
        self.assertEqual(read_mail_dispatch_history(other, UID), [])
        self.assertEqual(gm["attachments"], [{"id": 1, "number": 3, "name": ""}])
        self.assertEqual(
            len(db.query("SELECT mail_id FROM mail WHERE uid=?", (UID,))), 2
        )


class ProfileTests(unittest.TestCase):
    def setUp(self):
        self.db = fixture()
        self.other = fixture()
        self.addCleanup(self.db.close)
        self.addCleanup(self.other.close)

    def add(self, **kwargs):
        return profiles.update(self.db, config(**kwargs))["profiles"][-1]["id"]

    def test_two_saves_same_uid_isolated_and_reads_masked(self):
        self.add()
        self.assertIsNone(profiles.load(self.other))
        public = json.dumps(profiles.view(self.db))
        self.assertNotIn("fixture-secret-alpha", public)
        self.assertNotIn("fixture-secret-alpha", json.dumps(profiles.view(self.other)))
        self.assertTrue(profiles.view(self.db)["profiles"][0]["has_api_key"])

    def test_default_and_role_selection_and_hero_alias(self):
        first = self.add()
        data = config("第二出口")
        data.update(api_key="fixture-secret-beta", model="fixture-pro")
        second = profiles.update(self.db, data)["profiles"][-1]["id"]
        profiles.update(self.db, dict(action="route", char_id=CID, id=second))
        self.assertEqual(
            ai_bot_config.resolve_character_config(self.db, UID, 1194)[
                "api_profile_id"
            ],
            second,
        )
        self.assertEqual(profiles.resolve(self.db)["api_profile_id"], first)
        profiles.update(self.db, dict(action="activate", id=second))
        self.assertEqual(
            profiles.resolve(self.db)["providers"]["deepseek"]["api_key"],
            "fixture-secret-beta",
        )
        profiles.update(self.db, dict(action="route", char_id=CID))
        state = profiles.load(self.db)
        assert state is not None
        self.assertFalse(state["routes"])

    def test_blank_mask_keep_key_clear_does_not_fall_back_to_environment(self):
        pid = self.add()
        for key in ("", "***"):
            profiles.update(self.db, dict(id=pid, api_key=key))
            self.assertEqual(
                profiles.resolve(self.db)["providers"]["deepseek"]["api_key"],
                "fixture-secret-alpha",
            )
        profiles.update(self.db, dict(id=pid, clear_key=True))
        with patch.dict(os.environ, DEEPSEEK_API_KEY="must-not-inherit"):
            self.assertEqual(
                ai_bot_config.resolve_character_config(self.db, UID, CID)["providers"][
                    "deepseek"
                ]["api_key"],
                "",
            )

    def test_provider_change_does_not_reuse_previous_key(self):
        pid = self.add()
        profiles.update(self.db, dict(id=pid, provider="gemini"))
        cfg = profiles.resolve(self.db)
        self.assertEqual(cfg["providers"]["gemini"]["api_key"], "")
        self.assertEqual(cfg["providers"]["deepseek"]["api_key"], "")

    def test_remove_references_is_blocked_then_removable(self):
        first = self.add()
        second = profiles.update(self.db, config("第二出口"))["profiles"][-1]["id"]
        with self.assertRaises(ValueError):
            profiles.update(self.db, dict(action="remove", id=first))
        profiles.update(self.db, dict(action="route", char_id=CID, id=second))
        with self.assertRaises(ValueError):
            profiles.update(self.db, dict(action="remove", id=second))
        profiles.update(self.db, dict(action="route", char_id=CID))
        profiles.update(self.db, dict(action="remove", id=second))
        state = profiles.load(self.db)
        assert state is not None
        self.assertEqual(len(state["profiles"]), 1)

    def test_validation_atomic_unknown_id_nan_and_routes(self):
        self.add()
        before = copy.deepcopy(profiles.load(self.db))
        for data in (
            dict(action="activate", id="missing"),
            dict(temperature=float("nan")),
            dict(base_url="file:///not-allowed"),
            dict(action="route", char_id=123),
        ):
            with self.assertRaises((ValueError, TypeError)):
                profiles.update(self.db, data)
            self.assertEqual(profiles.load(self.db), before)

    def test_unconfigured_save_has_no_global_fallback_or_mutation(self):
        base = ai_bot_config.get_default_config()
        base["providers"][base["provider"]]["api_key"] = (
            "fixture-global-must-not-inherit"
        )
        original = copy.deepcopy(base)
        resolved = ai_bot_config.resolve_character_config(self.db, UID, CID, cfg=base)
        self.assertEqual(resolved["api_profile_id"], "")
        self.assertFalse(any(p.get("api_key") for p in resolved["providers"].values()))
        self.add()
        ai_bot_config.resolve_character_config(self.db, UID, CID, cfg=base)
        self.assertEqual(base, original)

    def test_real_chat_consumes_selected_db_profile(self):
        from types import SimpleNamespace

        import server.domains.ai.bot_service as ai_bot_service

        self.add()
        self.db.set_character_persona_prompt(UID, CID, "你是海拉，简短自然地聊天。")
        with (
            patch.object(
                ai_bot_service, "call_llm", return_value="管理员，早上好。"
            ) as outbound,
            patch.object(
                ai_bot_service,
                "get_history_manager",
                return_value=SimpleNamespace(
                    get_history=lambda *a, **k: dict(messages=[], source="fixture")
                ),
            ),
        ):
            result = ai_bot_service.chat_sync(UID, CID, "你好。", self.db)
        self.assertTrue(result["success"])
        cfg = outbound.call_args.args[2]
        self.assertEqual(
            cfg["providers"]["deepseek"]["api_key"], "fixture-secret-alpha"
        )
        self.assertEqual(cfg["providers"]["deepseek"]["model"], "fixture-flash")


class RequestTests(unittest.TestCase):
    def setUp(self):
        from flask import Flask

        import server.admin.api as gm_api
        from server.storage.save_slot_manager import SaveSlotManager

        tempdir = tempfile.TemporaryDirectory(prefix="panel_save_api_")
        self.addCleanup(tempdir.cleanup)
        self.root = Path(tempdir.name)
        for name in ("中文A", "EnglishB"):
            path = self.root / (name + ".db")
            if path.exists():
                raise RuntimeError(
                    "Fixture already exists; preserve it and use a new fixture directory"
                )
            db = fixture(name)
            db.export_new_save(path)
            db.close()
        self.manager = SaveSlotManager(str(self.root))
        self.manager.set_active_db(str(self.root / "EnglishB.db"))
        self.app = Flask(__name__)
        self.app.register_blueprint(gm_api.gm_bp, url_prefix="/api/gm")
        self.app.testing = True
        self.patcher = patch(
            "server.storage.save_slot_manager.get_slot_manager",
            return_value=self.manager,
        )
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.client = self.app.test_client()

    def headers(self, name="中文A.db"):
        return {"X-Save-Name": quote(name)}

    def test_rename_preserves_slot_and_sidecars(self):
        source = self.root / "中文A.db"
        self.manager._save_registry({4: source.name}, strict=True)
        for suffix in ("-wal", "-shm", "-journal"):
            source.with_name(source.name + suffix).write_bytes(suffix.encode())
        with (
            patch(
                "server.storage.save_slot_manager.is_valid_save_db", return_value=True
            ),
            patch(
                "server.storage.save_slot_manager.extract_save_metadata",
                return_value=(UID, "中文A", 70),
            ),
            patch.object(AccountDB, "backup_save_file"),
        ):
            result = self.client.post(
                "/api/gm/saves/rename",
                headers=self.headers(),
                json={"filename": source.name, "uid": UID, "new_name": "改名"},
            ).get_json()
        self.assertEqual(result["code"], 0)
        self.assertEqual(result["data"]["filename"], "改名.db")
        self.assertEqual(self.manager._load_registry(), {4: "改名.db"})
        self.assertFalse(source.exists())
        for suffix in ("-wal", "-shm", "-journal"):
            self.assertEqual(
                (self.root / ("改名.db" + suffix)).read_bytes(), suffix.encode()
            )
        self.assertEqual(
            len(list((self.root / "archive" / "slot_registry").glob("*.json"))), 1
        )

    def test_rename_rejects_mounted_default_and_reserved_names(self):
        import shutil

        from server.storage.save_slot_manager import is_catalog_save_name

        shutil.copy2(self.root / "中文A.db", self.root / "account.db")
        for filename in ("EnglishB.db", "account.db"):
            result = self.client.post(
                "/api/gm/saves/rename",
                json={"filename": filename, "uid": UID, "new_name": "改名"},
            ).get_json()
            self.assertNotEqual(result["code"], 0)
        for name in (
            "_internal.db",
            ".hidden.db",
            "test_save.db",
            "save_bak_old.db",
            "save_backup_old.db",
            "save.sqlite",
        ):
            self.assertFalse(is_catalog_save_name(name))
        self.assertTrue(is_catalog_save_name("中文.DB"))

    def test_gm_backup_names_are_unique_within_second(self):
        import server.admin.api as gm_api

        with (
            patch.object(gm_api, "STATE_ROOT", self.root),
            patch.object(gm_api.time, "strftime", return_value="20261203_120000"),
        ):
            first = self.client.post(
                "/api/gm/server/backup_db", headers=self.headers()
            ).get_json()
            second = self.client.post(
                "/api/gm/server/backup_db", headers=self.headers()
            ).get_json()
        self.assertEqual(first["code"], 0)
        self.assertEqual(second["code"], 0)
        self.assertNotEqual(
            first["data"]["backup_filename"], second["data"]["backup_filename"]
        )
        self.assertTrue(Path(first["data"]["backup_path"]).is_file())
        self.assertTrue(Path(second["data"]["backup_path"]).is_file())

    def test_get_is_readonly_no_registry_or_schema_mutation(self):
        target = self.root / "中文A.db"
        before = hashlib.sha256(target.read_bytes()).hexdigest()
        r = self.client.get(
            "/api/gm/account/profile", headers=self.headers()
        ).get_json()
        self.assertEqual(r["code"], 0)
        self.assertEqual(r["data"]["nickname"], "中文A")
        self.assertEqual(hashlib.sha256(target.read_bytes()).hexdigest(), before)
        self.assertFalse(self.manager.registry_file.exists())

    def test_post_bound_save_and_prewrite_snapshot(self):
        original = AccountDB.backup_save_file
        calls = []

        def capture(path):
            backup = original(path)
            calls.append((path, backup))
            return backup

        with patch.object(AccountDB, "backup_save_file", side_effect=capture):
            r = self.client.post(
                "/api/gm/account/modify_basic",
                headers=self.headers(),
                json=dict(uid=UID, nickname="仅修改A"),
            ).get_json()
        self.assertEqual(r["code"], 0)
        self.assertEqual(len(calls), 1)
        old = AccountDB.open_existing(calls[0][1], readonly=True)
        other = AccountDB.open_existing(self.root / "EnglishB.db", readonly=True)
        try:
            self.assertEqual(old.get("users", UID)["nick"], "中文A")
            self.assertEqual(other.get("users", UID)["nick"], "EnglishB")
        finally:
            old.close()
            other.close()
        self.assertEqual(self.manager.get_active_db(), str(self.root / "EnglishB.db"))

    def test_parallel_requests_keep_save_selection_local(self):
        from concurrent.futures import ThreadPoolExecutor

        response = self.client.post(
            "/api/gm/aichat/apis", headers=self.headers(), json=config()
        ).get_json()
        self.assertEqual(response["code"], 0)

        def read(name):
            with self.app.test_client() as client:
                return client.get(
                    "/api/gm/aichat/apis", headers=self.headers(name)
                ).get_json()["data"]["profiles"]

        with ThreadPoolExecutor(max_workers=2) as pool:
            rows = list(pool.map(read, ["中文A.db", "EnglishB.db"] * 3))
        self.assertTrue(
            all(bool(row) == (index % 2 == 0) for index, row in enumerate(rows))
        )

    def test_traversal_missing_save_wrong_uid_rejected(self):
        for name in ("../account.db", "missing.db"):
            r = self.client.get(
                "/api/gm/aichat/apis", headers=self.headers(name)
            ).get_json()
            self.assertNotEqual(r["code"], 0)
        r = self.client.post(
            "/api/gm/account/modify_basic",
            headers=self.headers(),
            json=dict(uid=UID + 1, nick="x"),
        ).get_json()
        self.assertNotEqual(r["code"], 0)

    def test_api_roundtrip_db_scope_and_diagnostic_selection(self):
        response = self.client.post(
            "/api/gm/aichat/apis", headers=self.headers(), json=config()
        ).get_json()
        self.assertEqual(response["code"], 0)
        self.assertNotIn("fixture-secret-alpha", json.dumps(response))
        other = self.client.get(
            "/api/gm/aichat/apis", headers=self.headers("EnglishB.db")
        ).get_json()
        self.assertEqual(other["data"]["profiles"], [])
        pid = response["data"]["active_id"]
        import server.domains.ai.bot_service as ai_bot_service

        with patch.object(
            ai_bot_service,
            "test_llm_connection",
            return_value={"success": True, "provider": "deepseek"},
        ) as probe:
            r = self.client.post(
                "/api/gm/aichat/test_connection",
                headers=self.headers(),
                json=dict(profile_id=pid),
            ).get_json()
        self.assertEqual(r["code"], 0)
        self.assertEqual(
            probe.call_args.kwargs["cfg"]["providers"]["deepseek"]["api_key"],
            "fixture-secret-alpha",
        )

    def test_preview_validates_does_not_create_or_copy_credentials(self):
        data: dict[str, Any] = dict(
            name="预览",
            options=dict(level=70, skip_intro=True, clear_through=5, support_mail=True),
            preview=True,
        )
        before = set(self.root.glob("*"))
        r = self.client.post("/api/gm/saves/create", json=data).get_json()
        self.assertEqual(r["code"], 0)
        self.assertGreater(r["data"]["cleared_stages_count"], 0)
        self.assertEqual(set(self.root.glob("*")), before)
        data["options"]["level"] = 101
        self.assertNotEqual(
            self.client.post("/api/gm/saves/create", json=data).get_json()["code"], 0
        )


class SaveDeleteTests(unittest.TestCase):
    def setUp(self):
        from flask import Flask

        import server.admin.api as gm_api
        import server.storage.account_db as account_db
        import server.storage.save_slot_manager as save_slot_manager

        tempdir = tempfile.TemporaryDirectory(prefix="panel_save_delete_")
        self.addCleanup(tempdir.cleanup)
        self.root = Path(tempdir.name)
        self.manager = save_slot_manager.SaveSlotManager(str(self.root / "server"))
        self.target = self.manager.server_dir / "待删除 存档.db"
        self.mounted = self.manager.server_dir / "当前存档.db"
        self.primary = self.manager.server_dir / "account.db"
        self.registry = {
            3: self.primary.name,
            6: self.target.name,
            8: self.mounted.name,
        }
        for path in (self.target, self.mounted, self.primary):
            db = fixture(path.stem)
            db.export_new_save(path)
            db.close()
        self.manager.set_active_db(str(self.mounted))
        self.manager._save_registry(self.registry, strict=True)
        app = Flask(__name__)
        app.register_blueprint(gm_api.gm_bp, url_prefix="/api/gm")
        self.client = app.test_client()
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(
            patch.object(
                save_slot_manager, "get_slot_manager", return_value=self.manager
            )
        )
        stack.enter_context(
            patch.object(
                account_db,
                "__file__",
                str(self.manager.server_dir / "storage" / "account_db.py"),
            )
        )
        stack.enter_context(
            patch.object(account_db, "STATE_ROOT", self.manager.server_dir)
        )

    def delete(self, filename=None, uid=UID):
        return self.client.post(
            "/api/gm/saves/delete",
            json=dict(filename=filename or self.target.name, uid=uid),
        ).get_json()

    def test_delete_backs_up_and_releases_only_target_slot(self):
        import server.storage.save_slot_manager as save_slot_manager

        def recycle(paths):
            paths[0].rename(self.root / "recycled")

        with patch.object(
            save_slot_manager, "_recycle_save_files", side_effect=recycle
        ):
            response = self.delete()
        self.assertEqual(response["code"], 0, response)
        self.assertFalse(self.target.exists())
        backups = list((self.root / "db_backup").glob("*.db"))
        self.assertEqual(len(backups), 1)
        db = AccountDB.open_existing(backups[0], readonly=True)
        try:
            self.assertEqual(db.get("users", UID)["nick"], self.target.stem)
        finally:
            db.close()
        self.assertEqual(
            self.manager._load_registry(), {3: self.primary.name, 8: self.mounted.name}
        )
        rows = self.client.get("/api/gm/saves").get_json()["data"]["saves"]
        self.assertEqual(
            {row["filename"] for row in rows}, {self.mounted.name, self.primary.name}
        )
        self.assertEqual(self.manager.get_active_db(), str(self.mounted))
        self.assertNotEqual(self.delete()["code"], 0)

    def test_protected_and_stale_targets_rejected(self):
        with patch.object(AccountDB, "backup_save_file") as backup:
            self.assertNotEqual(self.delete(self.primary.name)["code"], 0)
            self.assertNotEqual(self.delete(self.mounted.name)["code"], 0)
            self.assertNotEqual(self.delete("../" + self.target.name)["code"], 0)
            self.assertNotEqual(self.delete(uid=UID + 1)["code"], 0)
            backup.assert_not_called()
        self.assertEqual(self.manager._load_registry(), self.registry)

    def test_online_and_panel_requests_block_recycle(self):
        from flask import Flask

        import server.network.server as server_net

        conn = SimpleNamespace(db=SimpleNamespace(path=str(self.target)))
        with patch.dict(server_net._online_game_conns, {UID: [conn]}, clear=True):
            self.assertIn("退出", self.delete()["msg"])

        app = Flask(__name__)
        with app.test_request_context(headers={"X-Save-Name": quote(self.target.name)}):
            gm_save_scope.bind()
            try:
                with patch.object(AccountDB, "backup_save_file") as backup:
                    self.assertIn("正在读取", self.delete()["msg"])
                    backup.assert_not_called()
            finally:
                gm_save_scope.close()
        self.assertEqual(self.manager._panel_requests, {})

    def test_unregistered_save_recycles_with_sidecars(self):
        import server.storage.save_slot_manager as save_slot_manager

        self.manager._save_registry(
            {3: self.primary.name, 8: self.mounted.name}, strict=True
        )
        sidecar = self.target.with_name(self.target.name + "-journal")
        snapshot = AccountDB.backup_save_file

        def backup_with_sidecar(path):
            result = snapshot(path)
            sidecar.write_bytes(b"journal-fixture")
            return result

        archived = []

        def recycle(paths):
            archived.extend(path.name for path in paths[0].iterdir())
            paths[0].rename(self.root / "recycled")

        with (
            patch.object(save_slot_manager, "_recycle_save_files", side_effect=recycle),
            patch.object(
                AccountDB, "backup_save_file", side_effect=backup_with_sidecar
            ),
        ):
            result = self.delete()
            self.assertEqual(result["code"], 0, result)
        if os.name != "nt":
            archived = [path.name for path in self.manager.trash_dir.glob("*/*")]
        self.assertCountEqual(archived, [self.target.name, sidecar.name])
        self.assertFalse(sidecar.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
