"""Bounded packaging regressions. All fixture outputs stay in system TEMP."""

import copy
import json
import shutil
import sqlite3
import tempfile
import unittest
import uuid
import zipfile
from contextlib import ExitStack
from pathlib import Path
from typing import Any
from unittest.mock import patch

import server.tools.release.build_all_distributions as full
import server.tools.release.build_release_package as backend
import server.tools.release.package_contract as pc
from server.tools.release.package_lifecycle import recycle_or_raise


def fixture_database(root):
    path = root / ("package_fixture_" + uuid.uuid4().hex + ".db")
    conn = sqlite3.connect(path)
    try:
        conn.execute(
            "CREATE TABLE server_global_config(key TEXT PRIMARY KEY,value TEXT)"
        )
    finally:
        conn.close()
    return path.read_bytes()


class PackageContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sandbox = Path(tempfile.mkdtemp(prefix="V5PkgTests_"))

    @classmethod
    def tearDownClass(cls):
        # Project rule: no physical deletion, including temporary test files.
        recycle_or_raise(cls.sandbox)

    def setUp(self):
        self.root = self.sandbox / uuid.uuid4().hex[:8]
        self.source = self.root / "server"
        protocol = self.source / "network" / "protocol"
        (protocol / "data").mkdir(parents=True)
        (self.source / "data").mkdir()
        (protocol / "codec.py").write_text('CONFIG = "cfg.json"\n', encoding="utf-8")
        (protocol / "data" / "cfg.json").write_text(
            '{"enabled": true}', encoding="utf-8"
        )
        (protocol / "data" / "lua_proto_messages.json").write_text(
            '{"messages": [{"name": "sc_10039", "fields": []}]}', encoding="utf-8"
        )
        (self.source / "data/config.json").write_text("{}", encoding="utf-8")
        # Not a SQLite database: a static sentinel detects accidental copying.
        (self.source / "data/account_test.db").write_bytes(b"must-not-ship")
        (self.source / "account.db").write_bytes(fixture_database(self.root))
        (self.source / ".env").write_text("DO_NOT_SHIP=fixture", encoding="utf-8")
        (self.source / "scratch_probe.json").write_text("{}", encoding="utf-8")
        (self.root / "scripts").mkdir()
        (self.root / "scripts/run-server.bat").write_text("fixture", encoding="utf-8")
        (self.root / "scripts/run-server.sh").write_text("fixture", encoding="utf-8")
        self.contract: dict[str, Any] = {
            "version": 1,
            "source_trees": [
                {
                    "source": "server/network",
                    "target": "server/network",
                    "recursive": True,
                    "patterns": ["*"],
                },
                {
                    "source": "server/data",
                    "target": "server/data",
                    "recursive": True,
                    "patterns": ["*"],
                },
                {
                    "source": "scripts",
                    "target": "scripts",
                    "recursive": False,
                    "patterns": ["run-server.bat", "run-server.sh"],
                },
            ],
            "required_files": [
                "server/network/protocol/codec.py",
                "server/network/protocol/data/cfg.json",
                "server/network/protocol/data/lua_proto_messages.json",
                "server/data/config.json",
                "scripts/run-server.bat",
                "scripts/run-server.sh",
            ],
            "required_groups": {"server/data/*.json": 1},
            "exclude_names": ["*.db", "scratch_*", "*.before*", "*.pyc"],
            "optional_dependencies": {},
        }

    def plan(self):
        return pc.collect_runtime_assets(self.root, self.contract)

    def stage(self, prefix=""):
        target = self.root / "payload" / prefix
        plan = self.plan()
        pc.stage_runtime_assets(target, plan)
        (target / "server" / "account.db").write_bytes(fixture_database(self.root))
        with patch.object(pc, "probe_runtime", return_value={"fixture": True}):
            inventory = pc.seal_runtime(target, plan)
        return target, plan, inventory

    def archive(self, target, *, drop=None, replace=None):
        path = self.root / (
            "bundle" + str(len(list(self.root.glob("bundle*.zip")))) + ".zip"
        )
        with zipfile.ZipFile(path, "w") as archive:
            for file in target.rglob("*"):
                if not file.is_file():
                    continue
                name = file.relative_to(target).as_posix()
                if name != drop:
                    archive.writestr(name, (replace or {}).get(name, file.read_bytes()))
        return path

    def test_missing_catalog_and_path_boundary(self):
        self.contract["source_trees"].append(
            {
                "source": "missing/catalog",
                "target": "vendor",
                "recursive": False,
                "patterns": ["*.json"],
            }
        )
        with self.assertRaises(pc.PackageContractError):
            self.plan()
        self.contract["source_trees"][-1]["source"] = "../outside"
        with self.assertRaises(pc.PackageContractError):
            self.plan()

    def test_host_slot_registry_is_not_a_release_asset(self):
        (self.source / "data/slot_registry.json").write_text(
            '{"3":"private-test-save.db"}', encoding="utf-8"
        )
        self.contract["exclude_names"] = pc.load_contract()["exclude_names"]
        self.assertNotIn("server/data/slot_registry.json", self.plan())

    def test_generated_certificate_material_never_ships(self):
        data = self.source / "network" / "data"
        data.mkdir(parents=True, exist_ok=True)
        names = [
            "AetherGazer.mobileconfig",
            "sdk_ca.crt",
            "sdk_ca.key",
            "sdk_ca.mobileconfig",
            "sdk_cert.cer",
            "sdk_cert.crt",
            "sdk_cert.pem",
            "sdk_key.pem",
        ]
        for name in names:
            (data / name).write_text("fixture", encoding="utf-8")
        production = pc.load_contract()
        self.contract["exclude_names"] = production["exclude_names"]
        plan = self.plan()
        for name in names:
            self.assertNotIn(f"server/network/data/{name}", plan)
            self.assertNotIn(
                f"server/network/data/{name}", production["required_files"]
            )

    def test_additional_saves_must_be_explicit_and_each_is_key_free(self):
        target = self.root / "multi-save"
        plan = self.plan()
        pc.stage_runtime_assets(target, plan)
        for name in ("server/account.db", "server/预设_开荒.db"):
            (target / name).parent.mkdir(parents=True, exist_ok=True)
            (target / name).write_bytes(fixture_database(self.root))
        with patch.object(pc, "probe_runtime", return_value={"fixture": True}):
            with self.assertRaisesRegex(pc.PackageContractError, "未指定数据库"):
                pc.seal_runtime(target, plan)
            conn = sqlite3.connect(target / "server" / "预设_开荒.db")
            conn.execute(
                "INSERT INTO server_global_config VALUES(?,?)",
                (
                    "ai.api_profiles.v1",
                    json.dumps(
                        dict(version=1, active_id="x", profiles={"x": {}}, routes={})
                    ),
                ),
            )
            conn.commit()
            conn.close()
            with self.assertRaisesRegex(pc.PackageContractError, "凭据"):
                pc.seal_runtime(target, plan, additional_saves=("预设_开荒.db",))
            conn = sqlite3.connect(target / "server" / "预设_开荒.db")
            conn.execute("DELETE FROM server_global_config")
            conn.commit()
            conn.close()
            inventory = pc.seal_runtime(
                target, plan, additional_saves=("预设_开荒.db",)
            )
        self.assertEqual(
            inventory["save_files"], ["server/account.db", "server/预设_开荒.db"]
        )
        pc.validate_archive(self.archive(target), inventory)

    def test_source_missing_schema_is_fatal_even_with_analysis_fallback(self):
        schema = (
            self.source / "network" / "protocol" / "data" / "lua_proto_messages.json"
        )
        schema.rename(schema.with_name("schema.before"))
        analysis = self.root / "analysis_scripts/协议分析"
        analysis.mkdir(parents=True)
        (analysis / "lua_proto_messages.json").write_text(
            '{"messages": [{}]}', encoding="utf-8"
        )
        with self.assertRaisesRegex(pc.PackageContractError, "lua_proto_messages.json"):
            self.plan()

    def test_missing_nested_config_and_invalid_json_are_fatal(self):
        (self.source / "data/config.json").rename(self.source / "data/config.before")
        with self.assertRaisesRegex(pc.PackageContractError, "server/data/config.json"):
            self.plan()
        (self.source / "data/config.json").write_text("{broken", encoding="utf-8")
        with self.assertRaisesRegex(pc.PackageContractError, "JSON"):
            self.plan()

    def test_archived_mail_templates_are_required_and_kept_at_runtime_path(self):
        production = pc.load_contract()
        name = "server/domains/mail/data/mail_templates.json"
        self.assertIn(name, production["required_files"])
        self.assertNotIn("mail_templates.json", production["optional_dependencies"])
        rule = next(
            r for r in production["source_trees"] if r["source"] == "server/domains"
        )
        self.contract["source_trees"].append(copy.deepcopy(rule))
        self.contract["required_files"].append(name)
        source = self.source / "domains" / "mail" / "data" / "mail_templates.json"
        source.parent.mkdir(parents=True)
        source.write_text(
            '[{"id":1007,"title":"资源包（剩余%s天）"}]', encoding="utf-8"
        )
        target, plan, inventory = self.stage()
        self.assertEqual((target / name).read_bytes(), source.read_bytes())
        pc.validate_archive(self.archive(target), inventory)
        with self.assertRaisesRegex(
            pc.PackageContractError, "server/domains/mail/data/mail_templates.json"
        ):
            pc.validate_archive(self.archive(target, drop=name), inventory)
        source.rename(source.with_suffix(".before"))
        with self.assertRaisesRegex(
            pc.PackageContractError, "server/domains/mail/data/mail_templates.json"
        ):
            self.plan()

    def test_new_dependencies_are_collected_or_blocked(self):
        (self.source / "network" / "protocol" / "codec.py").write_text(
            'CONFIG = "new_feature.toml"', encoding="utf-8"
        )
        with self.assertRaisesRegex(pc.PackageContractError, "new_feature.toml"):
            self.plan()
        (self.source / "network" / "protocol" / "data" / "new_feature.toml").write_text(
            "enabled = true", encoding="utf-8"
        )
        self.assertIn("server/network/protocol/data/new_feature.toml", self.plan())
        (self.source / "network" / "protocol" / "data" / "db_schema.sql").write_text(
            "CREATE TABLE fixture(id);", encoding="utf-8"
        )
        self.assertIn("server/network/protocol/data/db_schema.sql", self.plan())

    def test_test_databases_private_env_and_scratch_are_excluded(self):
        plan = self.plan()
        self.assertNotIn("server/data/account_test.db", plan)
        self.assertNotIn("server/scratch_probe.json", plan)
        self.assertNotIn("server/.env", plan)
        self.assertNotIn("server/account.db", plan)

    def test_missing_or_changed_staged_files_fail(self):
        target, plan, inventory = self.stage()
        (target / "server/network/protocol/data/cfg.json").rename(target / "cfg.before")
        with self.assertRaises(pc.PackageContractError):
            pc.validate_staged_assets(target, plan)
        with self.assertRaises(pc.PackageContractError):
            pc.validate_inventory(target, inventory)

    def test_valid_backend_and_portable_archives_match_inventory(self):
        target, plan, inventory = self.stage()
        pc.validate_archive(self.archive(target), inventory)
        (target / "LocalServer.exe").write_bytes(b"fixture-shell")
        (target / "runtime" / "python").mkdir(parents=True)
        (target / "runtime" / "python" / "python.exe").write_bytes(b"fixture-python")
        recycle_or_raise(target / pc.INVENTORY_NAME)
        with patch.object(pc, "probe_runtime", return_value={"fixture": True}):
            inventory = pc.seal_runtime(target, plan)
        pc.validate_archive(self.archive(target), inventory)
        pc.validate_inventory(target, inventory)

    def test_crc_valid_archive_missing_or_changed_config_is_rejected(self):
        target, _, inventory = self.stage()
        missing = self.archive(
            target, drop="server/network/protocol/data/lua_proto_messages.json"
        )
        with zipfile.ZipFile(missing) as z:
            self.assertIsNone(z.testzip())
        with self.assertRaisesRegex(pc.PackageContractError, "lua_proto_messages.json"):
            pc.validate_archive(missing, inventory)
        changed = self.archive(
            target,
            replace={"server/network/protocol/data/cfg.json": b'{"enabled":false}'},
        )
        with self.assertRaisesRegex(pc.PackageContractError, "cfg.json"):
            pc.validate_archive(changed, inventory)

    def test_rewritten_internal_inventory_cannot_hide_missing_asset(self):
        target, _, inventory = self.stage()
        tampered = copy.deepcopy(inventory)
        tampered["files"].pop("server/network/protocol/data/cfg.json")
        path = self.archive(
            target,
            drop="server/network/protocol/data/cfg.json",
            replace={pc.INVENTORY_NAME: json.dumps(tampered).encode()},
        )
        with self.assertRaises(pc.PackageContractError):
            pc.validate_archive(path, inventory)

    def test_probe_failure_prevents_sealing(self):
        target = self.root / "payload"
        plan = self.plan()
        pc.stage_runtime_assets(target, plan)
        (target / "server" / "account.db").write_bytes(fixture_database(self.root))
        with (
            patch.object(
                pc, "probe_runtime", side_effect=pc.PackageContractError("probe failed")
            ),
            self.assertRaisesRegex(pc.PackageContractError, "probe failed"),
        ):
            pc.seal_runtime(target, plan)
        self.assertFalse((target / pc.INVENTORY_NAME).exists())

    def test_both_entrypoints_preflight_before_database_or_publication(self):
        for builder, entry in (
            (backend, backend.build_release_package),
            (full, full.main),
        ):
            with self.subTest(builder=builder.__name__), ExitStack() as stack:
                stack.enter_context(
                    patch.object(
                        builder,
                        "collect_runtime_assets",
                        side_effect=pc.PackageContractError("missing"),
                    )
                )
                vacuum = stack.enter_context(patch.object(builder, "vacuum_database"))
                publish = stack.enter_context(
                    patch.object(builder, "publish_package_to_debug_output")
                )
                with self.assertRaises(pc.PackageContractError):
                    entry()
                vacuum.assert_not_called()
                publish.assert_not_called()

    def test_backend_zip_validation_failure_preserves_published_output(self):
        with ExitStack() as stack:
            stack.enter_context(patch.object(backend, "PROJECT_ROOT", self.root))
            stack.enter_context(patch.object(backend, "V5_SERVER", self.source))
            stack.enter_context(patch.object(backend, "DIST_DIR", self.root / "build"))
            stack.enter_context(
                patch.object(backend, "TEMP_STAGE", self.root / "build/stage")
            )
            stack.enter_context(
                patch.object(
                    backend, "collect_runtime_assets", return_value=self.plan()
                )
            )
            stack.enter_context(
                patch.object(backend, "vacuum_database", side_effect=shutil.copy2)
            )
            stack.enter_context(
                patch.object(pc, "probe_runtime", return_value={"fixture": True})
            )
            stack.enter_context(
                patch.object(
                    backend,
                    "validate_archive",
                    side_effect=pc.PackageContractError("missing asset"),
                )
            )
            publish = stack.enter_context(
                patch.object(backend, "publish_package_to_debug_output")
            )
            with self.assertRaisesRegex(pc.PackageContractError, "missing asset"):
                backend.build_release_package()
            publish.assert_not_called()

    def test_full_server_stage_uses_same_resource_plan(self):
        target = self.root / "portable"
        with (
            patch.object(full, "V5_SERVER", self.source),
            patch.object(full, "vacuum_database", side_effect=shutil.copy2),
            patch.object(pc, "probe_runtime", return_value={"fixture": True}),
        ):
            inventory = full.stage_clean_server(target, self.plan())
        pc.validate_inventory(target, inventory)
        self.assertIn(
            "server/network/protocol/data/lua_proto_messages.json", inventory["files"]
        )
        self.assertNotIn("server/data/account_test.db", inventory["files"])

    def test_portable_stage_rejects_incomplete_shell_or_python(self):
        shell = self.root / "shell"
        python = self.root / "python"
        shell.mkdir()
        python.mkdir()
        for name in pc.WINDOWS_SHELL_FILES:
            path = shell / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"fixture")
        with patch.object(full, "EMBEDDED_PYTHON_DIR", python):
            with self.assertRaisesRegex(pc.PackageContractError, "python.exe"):
                full.stage_shell_and_runtime(self.root / "portable", shell)
            (python / "python.exe").write_bytes(b"fixture")
            (shell / "MainPage.xbf").unlink()
            with self.assertRaisesRegex(pc.PackageContractError, "MainPage.xbf"):
                full.stage_shell_and_runtime(self.root / "portable", shell)

    def test_installer_template_must_include_nested_runtime_resources(self):
        template = full.TEMPLATE_ISS_FILE.read_text(encoding="utf-8")
        pc.validate_installer_template(template)
        with self.assertRaises(pc.PackageContractError):
            pc.validate_installer_template(template.replace("recursesubdirs", ""))
        with self.assertRaises(pc.PackageContractError):
            pc.validate_installer_template(
                template.replace(
                    r"{app}\runtime\python\python.exe",
                    r"{app}\runtime\python\missing.exe",
                )
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
