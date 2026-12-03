import unittest

from server.storage.gm_reader import _server_build_version
from server.storage.gm_service_modules import (
    SERVICE_MODULES,
    kernel_module_runtime,
    service_module_rows,
)


class ServiceModuleTests(unittest.TestCase):
    def test_catalog_points_at_existing_unique_modules(self):
        available = set(kernel_module_runtime()["available"])
        self.assertEqual(
            len({row["id"] for row in SERVICE_MODULES}), len(SERVICE_MODULES)
        )
        self.assertEqual(
            len({row["module"] for row in SERVICE_MODULES}), len(SERVICE_MODULES)
        )
        self.assertEqual(
            [
                row["module"]
                for row in SERVICE_MODULES
                if f"server.{row['module']}" not in available
            ],
            [],
        )
        self.assertIn("server.storage", available)

    def test_rows_report_listener_and_load_state(self):
        runtime = kernel_module_runtime()
        self.assertIn("server.storage.gm_reader", runtime["loaded"])
        rows = {
            row["id"]: row
            for row in service_module_rows(
                runtime,
                sdk_state="error",
                battle_port=0,
                sdk_desc="8102 网关",
                game_desc="8105 TCP",
            )
        }
        self.assertEqual(rows["https_sdk"]["runtime_state"], "error")
        self.assertEqual(rows["battle_server"]["runtime_state"], "disabled")
        self.assertEqual(rows["gm_reader"]["runtime_state"], "loaded")
        self.assertEqual(rows["server_net"]["desc"], "8102 网关")
        self.assertEqual(rows["gm_reader"]["name"], "storage.gm_reader")
        rows = {
            row["id"]: row
            for row in service_module_rows(
                runtime, sdk_state="ready", battle_port=6105, sdk_desc="", game_desc=""
            )
        }
        self.assertEqual(rows["https_sdk"]["runtime_state"], "serving")

    def test_build_version_comes_from_pyproject(self):
        self.assertRegex(_server_build_version(), r"^v\d+\.\d+\.\d+")


if __name__ == "__main__":
    unittest.main()
