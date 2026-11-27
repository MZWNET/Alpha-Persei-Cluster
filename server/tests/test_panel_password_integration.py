"""Integration verification for Linux Setup mandatory password & Web Panel lock screen."""

import unittest

import server.admin.linux.manager as lm
import server.admin.session_auth as auth


class PanelPasswordIntegrationTests(unittest.TestCase):
    def test_linux_admin_password_validation_and_origin_derivation(self):
        # 1. Test derivation of origin
        config_domain = {"custom_domain": "panel.aethergazer.io", "https_port": 18443}
        origin_proxy = lm.derive_admin_origin(config_domain, "proxy")
        self.assertEqual(origin_proxy, "https://panel.aethergazer.io")

        origin_direct = lm.derive_admin_origin(config_domain, "direct")
        self.assertEqual(origin_direct, "https://panel.aethergazer.io:18443")

        config_ip = {"host_ip": "1.2.3.4", "https_port": 18443, "custom_domain": ""}
        self.assertEqual(
            lm.derive_admin_origin(config_ip, "direct"), "https://1.2.3.4:18443"
        )
        self.assertEqual(lm.derive_admin_origin(config_ip, "proxy"), "https://1.2.3.4")

        # 2. Test password length check
        test_pwd = "MySuperSecretAdminPassword2026!"
        pwd_hash = auth.hash_password(test_pwd)
        self.assertTrue(
            isinstance(pwd_hash, str) and pwd_hash.startswith("pbkdf2_sha256$")
        )

        # < 12 characters must be rejected
        with self.assertRaises(ValueError):
            auth.hash_password("short123")

    def test_config_args_excludes_admin_auth_configured(self):
        # admin_auth_configured must never be emitted into main.py arguments
        cfg = dict(lm.DEFAULTS, admin_auth_configured=True)
        args = lm.config_args(cfg)
        self.assertNotIn("--admin-auth-configured", args)


if __name__ == "__main__":
    unittest.main()
