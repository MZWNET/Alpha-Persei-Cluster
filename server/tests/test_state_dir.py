"""AG_STATE_DIR keeps mutable files out of the source tree; probes run in subprocesses"""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from server import SERVER_ROOT
from server.admin.session_auth import load_password_config

REDIRECTS = """
import json
import server.engine.logger as logger
import server.network.certificates as certificates
import server.storage.account_db as account_db
from server.storage.save_slot_manager import SaveSlotManager

slots = SaveSlotManager()
print(json.dumps(dict(
    db=account_db.DEFAULT_DB,
    registry=str(slots.registry_file),
    certificates=certificates.DATA_DIR,
    logs=logger._LOG_DIR,
)))
"""

SHIPPED_DEFAULT = """
import json
import server.resource_delivery.storage as resource_storage

store = resource_storage.Storage()
before = store._read()
target = str(store.base / "custom_cache")
store.apply(target)
print(json.dumps(dict(
    before=before,
    after=store._read(),
    path=str(store.config),
    target=target,
)))
"""


class StateDirChecks(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.state = Path(temporary.name).resolve()
        self.env = {
            key: value for key, value in os.environ.items() if key != "ACCOUNT_DB_PATH"
        } | {"AG_STATE_DIR": str(self.state)}

    def run_python(self, *args, stdin=""):
        return subprocess.run(
            [sys.executable, "-B", *args],
            input=stdin,
            capture_output=True,
            text=True,
            cwd=SERVER_ROOT.parent,
            env=self.env,
            timeout=120,
        )

    def probe(self, code):
        result = self.run_python("-c", code)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout.strip().splitlines()[-1])

    def test_mutable_paths_land_under_state_dir(self):
        paths = self.probe(REDIRECTS)
        root = self.state / "server"
        self.assertEqual(
            paths,
            dict(
                db=str(root / "account.db"),
                registry=str(root / "data" / "slot_registry.json"),
                certificates=str(root / "network" / "data"),
                logs=str(root / "logs"),
            ),
        )

    def test_shipped_default_is_read_until_state_copy_exists(self):
        shipped = SERVER_ROOT / "resource_delivery/data/server_config.json"
        digest = hashlib.sha256(shipped.read_bytes()).hexdigest()
        result = self.probe(SHIPPED_DEFAULT)
        written = self.state / "server/resource_delivery/data/server_config.json"
        self.assertEqual(result["before"], json.loads(shipped.read_text("utf-8")))
        self.assertEqual(result["after"]["storage"]["cdn_cache_dir"], result["target"])
        self.assertEqual(result["path"], str(written))
        self.assertTrue(written.is_file())
        self.assertEqual(hashlib.sha256(shipped.read_bytes()).hexdigest(), digest)

    def test_admin_auth_output_is_accepted_by_loader(self):
        output = self.state / "auth" / "admin.json"
        command = (
            "-m",
            "server.admin.linux.manager",
            "admin-auth",
            "--origin",
            "https://panel.example.test:8443",
            "--output",
            str(output),
            "--trusted-proxy",
            "127.0.0.1/32",
        )
        rejected = self.run_python(*command, stdin="too short\n")
        self.assertNotEqual(rejected.returncode, 0)
        self.assertFalse(output.exists())
        result = self.run_python(*command, stdin="correct horse battery\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        config = load_password_config(str(output))
        self.assertTrue(config.verify("correct horse battery"))
        self.assertEqual(config.origin, "https://panel.example.test:8443")
        self.assertEqual([str(n) for n in config.trusted_proxies], ["127.0.0.1/32"])
        self.assertEqual(output.stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
