"""Platform detection tests for login payloads and HTTP requests."""

import unittest

from flask import Flask, request

import server.network.client_version as client_version


class PlatformDetectionTests(unittest.TestCase):
    def test_platform_fields_and_sdk_channel_are_distinct(self):
        for enum, channel, platform in ((0, 7, "android"), (1, 7, "ios"), (4, 9, "pc")):
            self.assertEqual(
                client_version.platform_from_login(
                    {"platform_type": enum, "channel_id": 9}
                ),
                platform,
            )
            self.assertEqual(
                client_version.platform_from_login(
                    {"platform_type": enum, "channel_id": channel}
                ),
                platform,
            )
        self.assertEqual(client_version.platform_from_login({"channel_id": 9}), "pc")
        self.assertIsNone(client_version.platform_from_login({"channel_id": 7}))
        app = Flask(__name__)
        for agent, channel, expected in (
            ("iPhone", 9, "ios"),
            ("CFNetwork", 7, "ios"),
            ("Android", 9, "android"),
            ("okhttp/3.10.0", 7, "android"),
            ("Windows", 7, "pc"),
        ):
            with app.test_request_context(
                "/config?appid=1f3be58a7b7e432a8fa78fa466ec1049&channelId="
                + str(channel),
                headers={"User-Agent": agent},
            ):
                self.assertEqual(client_version.http_platform(request), expected)
        with app.test_request_context(
            "/?platformType=android&channelId=7", headers={"User-Agent": "iPhone"}
        ):
            self.assertEqual(client_version.http_platform(request), "android")
