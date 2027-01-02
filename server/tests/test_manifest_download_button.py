"""Offline main-manifest save/API checks; all writes stay in retained fixtures."""

import hashlib
import io
import json
import sys
import unittest
import uuid
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

import server.resource_delivery.cdn.proxy as cdn_proxy
import server.resource_delivery.versions as versions
from server.tests.support.write_guard import guard_writes

SERVER = Path(__file__).resolve().parents[2]
ROOT = (
    SERVER.parent
    / "archive/manifest_download_button_20261028"
    / ("checks_" + uuid.uuid4().hex)
)
ROOT.mkdir(parents=True)


class Response:
    status = 200

    def __init__(self, raw):
        self.body = io.BytesIO(raw)
        self.size = str(len(raw))

    def getheader(self, name):
        return self.size if name.lower() == "content-length" else None

    def read(self, size=-1):
        return self.body.read(size)


class Connection:
    def close(self):
        pass


class Checks(unittest.TestCase):
    def setUp(self):
        self.root = ROOT / self._testMethodName
        self.root.mkdir()
        guard_writes(self, self.root)
        self.raw = json.dumps(
            dict(
                appVersion=308,
                buildCode=321,
                versionName="v5.3.1",
                assetHashList=["asset.ys|" + "a" * 32 + "|7"],
            )
        ).encode()
        self.name = "assethash_308_321_" + hashlib.md5(self.raw).hexdigest() + ".bytes"
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        import server.resource_delivery.cdn.transfer_control as transfers

        self.stack.enter_context(
            patch.object(
                transfers, "gate", transfers.PriorityGate(self.root / "transfers")
            )
        )
        self.stack.enter_context(
            patch.object(versions, "STATIC_RESOURCES_DIR", str(self.root))
        )
        self.cache = self.stack.enter_context(
            patch.object(cdn_proxy, "find_cached_file", return_value=None)
        )
        self.opened = []

        def opener(host, path, *_args, **_kwargs):
            self.opened.append((host, path))
            return lambda *_: (Connection(), Response(self.raw))

        self.stack.enter_context(
            patch.object(cdn_proxy, "_upstream_opener", side_effect=opener)
        )

    def put(self, platform="ios", raw=None):
        path = self.root / platform / self.name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(self.raw if raw is None else raw)
        return path

    def test_01_same_name_skips_without_download(self):
        path = self.put()
        before = path.stat().st_mtime_ns
        result = versions.download_official_manifest("ios", self.name, "7")
        self.assertTrue(result["skipped"])
        self.assertTrue(result["valid"])
        self.cache.assert_not_called()
        self.assertEqual(self.opened, [])
        self.assertEqual(path.stat().st_mtime_ns, before)

    def test_02_invalid_existing_is_preserved(self):
        path = self.put(raw=b"bad")
        result = versions.download_official_manifest("ios", self.name, "7")
        self.assertTrue(result["skipped"])
        self.assertFalse(result["valid"])
        self.assertEqual(path.read_bytes(), b"bad")

    def test_03_each_channel_saves_only_main_manifest_through_core(self):
        for platform, channel in versions.PLATFORM_CHANNEL_IDS.items():
            result = versions.download_official_manifest(platform, self.name, channel)
            self.assertTrue(result["downloaded"])
            self.assertTrue(result["valid"])
            path = self.root / platform / self.name
            self.assertEqual(path.read_bytes(), self.raw)
            self.assertEqual(list(path.parent.glob("*.bytes")), [path])
            self.assertIn(
                ("download-eo.ys4fun.com", f"/{platform}/resources/{self.name}"),
                self.opened,
            )
        self.assertEqual(len(self.opened), 3)

    def test_04_wrong_channel_and_path_rejected(self):
        for name in ("../" + self.name, "assethash_308_321_abc.bytes"):
            with self.assertRaises(ValueError):
                versions.download_official_manifest("pc", name, "9")
        with self.assertRaises(ValueError):
            versions.download_official_manifest("pc", self.name, "7")
        self.assertEqual(self.opened, [])

    def test_05_verified_cache_copy_avoids_network(self):
        cache = self.root / "cache" / self.name
        cache.parent.mkdir()
        cache.write_bytes(self.raw)
        self.cache.return_value = str(cache)
        result = versions.download_official_manifest("android", self.name, "7")
        self.assertTrue(result["valid"])
        self.assertEqual(self.opened, [])
        self.assertEqual((self.root / "android" / self.name).read_bytes(), self.raw)

    def test_08_bad_payload_is_never_published(self):
        self.raw = b"corrupt bytes"
        with self.assertRaises(ValueError):
            versions.download_official_manifest("pc", self.name, "9")
        self.assertFalse((self.root / "pc" / self.name).exists())


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(Checks)
    )
    (ROOT / "result.json").write_text(
        json.dumps(
            dict(
                tests=result.testsRun,
                failures=len(result.failures),
                errors=len(result.errors),
            )
        ),
        encoding="utf-8",
    )
    print("Retained fixtures:", ROOT)
    sys.exit(not result.wasSuccessful())
