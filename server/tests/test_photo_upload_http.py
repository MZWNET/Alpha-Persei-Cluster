import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from flask import Flask

import server
from server.network.http.routes import register_http_routes


class PhotoUploadHttpTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.root = Path(self.tmpdir.name)
        state_patch = patch.object(server, "STATE_ROOT", self.root)
        state_patch.start()
        self.addCleanup(state_patch.stop)
        app = Flask(__name__)
        register_http_routes(
            app,
            core=None,
            material=None,
            game_port=8105,
            gw_port=8102,
            host_ip="127.0.0.1",
        )
        self.client = app.test_client()

    def test_upload_and_retrieve_images(self):
        images = (
            (b"\x89PNG\r\n\x1a\nphoto", "image/png"),
            (b"\xff\xd8\xffphoto", "image/jpeg"),
            (b"RIFF\x05\x00\x00\x00WEBPphoto", "image/webp"),
        )
        for data, mime in images:
            with self.subTest(mime=mime):
                response = self.client.put("/dorm_cover/wedding_1284.png", data=data)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    response.headers["ETag"], f'"{hashlib.md5(data).hexdigest()}"'
                )
                self.assertEqual(
                    response.get_json()["url"],
                    "https://localhost/dorm_cover/wedding_1284.png",
                )
                self.assertEqual(
                    (self.root / "uploads/dorm_cover/wedding_1284.png").read_bytes(),
                    data,
                )
                response = self.client.get("/dorm_cover/wedding_1284.png")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data, data)
                self.assertEqual(response.content_type, mime)

    def test_missing_photo(self):
        self.assertEqual(
            self.client.get("/dorm_cover/nonexistent.png").status_code, 404
        )

    def test_invalid_images(self):
        for data in (b"not an image", b""):
            with self.subTest(data=data):
                self.assertEqual(
                    self.client.put(
                        "/dorm_cover/wedding_1284.png", data=data
                    ).status_code,
                    400,
                )

    def test_path_traversal(self):
        response = self.client.put(
            "/dorm_cover/../../evil.png", data=b"\x89PNG\r\n\x1a\nphoto"
        )
        self.assertIn(response.status_code, (400, 404))
        self.assertFalse((self.root / "evil.png").exists())
