"""Gateway-only save actions, coalesced packets and deletion failure boundaries."""

import unittest
from contextlib import ExitStack
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import server.tests.support.slot as base
from server.storage.account_db import AccountDB

slots = base.slots
HOST = base.HOST
SERVER = base.SERVER


class GatewayActions(base.SlotFixture, unittest.TestCase):
    def test_toggle_reply_closes_before_coalesced_login_or_second_toggle(self):
        sock, frames = self.exchange(8103)
        self.assertEqual([cmd for cmd, _ in frames], [10039])
        self.assertEqual(frames[0][1]["result"], 1005)
        self.assertEqual(self.manager.get_session_state(HOST), slots.STATE_DELETE_MODE)
        self.assertEqual(sock.reads, 1)

    def test_delete_success_and_failure_never_enter_kernel(self):
        for success in (True, False):
            with self.subTest(success=success):
                self.manager.reset_session(HOST)
                self.manager.toggle_delete_mode(HOST)
                with patch.object(
                    self.manager,
                    "delete_slot_save",
                    return_value=(success, "isolated delete result"),
                ) as delete:
                    sock, frames = self.exchange(8106)
                delete.assert_called_once_with(4, HOST)
                self.assertEqual(sock.reads, 1)
                self.assertEqual([cmd for cmd, _ in frames], [10039])
                self.assertNotEqual(frames[0][1]["result"], 0)
                self.assertFalse(frames[0][1].get("gstoken"))
                self.assertFalse(frames[0][1].get("ip"))

    def test_new_control_also_ends_connection(self):
        sock, frames = self.exchange(8102)
        self.assertEqual(sock.reads, 1)
        self.assertEqual([cmd for cmd, _ in frames], [10039])
        self.assertNotEqual(frames[0][1]["result"], 0)

    def test_game_login_without_successful_gateway_login_is_rejected(self):
        sock, frames = self.exchange(8103, commands=(10042, 10038))
        self.assertEqual(sock.reads, 1)
        self.assertEqual([cmd for cmd, _ in frames], [10043])
        self.assertNotEqual(frames[0][1]["result"], 0)
        self.assertEqual(self.manager.get_session_state(HOST), slots.STATE_NORMAL)

    def test_normal_gateway_and_legacy_login_remain_available(self):
        mapping = self.manager.get_slot_mapping()
        mapping[3] = replace(mapping[3], db_path=str(SERVER / "account.db"))
        with (
            patch.object(
                self.manager, "get_active_db", return_value=str(SERVER / "account.db")
            ),
            patch.object(slots.os.path, "isfile", return_value=True),
            patch.object(slots.os.path, "exists", return_value=True),
            patch.object(slots.os.path, "samefile", return_value=True),
            patch(
                "server.domains.new_player.service.gateway_new_player",
                return_value=False,
            ),
        ):
            sock, frames = self.exchange(8104, commands=(10038, 10042))
        self.assertEqual([cmd for cmd, _ in frames], [10039, 10043])
        self.assertTrue(all(packet["result"] == 0 for _, packet in frames))
        self.assertEqual(frames[0][1]["port"], 8105)
        self.assertEqual(sock.reads, 2)


class DeleteBoundaries(base.SlotFixture):
    def setUp(self):
        super().setUp()
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.manager.server_dir = Path(directory.name)
        self.manager.trash_dir = self.manager.server_dir / "Trash"
        self.manager.trash_dir.mkdir(parents=True)
        self.manager.registry_file = self.manager.server_dir / "slot_registry.json"
        self.manager.registry_file.write_text("{}", encoding="utf-8")
        self.manager._panel_requests = {}
        self.target = self.manager.server_dir / "待删 存档.db"
        self.target.write_bytes(b"fixture")
        mapping = self.manager.get_slot_mapping()
        mapping[4] = replace(mapping[4], db_path=str(self.target))

    def file_fixture(self, backup_error=None, recycle_error=None, active=False):
        stack = ExitStack()
        self.addCleanup(stack.close)
        order = []
        stack.enter_context(
            patch.object(
                self.manager,
                "get_active_db",
                return_value=str(self.manager.server_dir / "account.db"),
            )
        )
        stack.enter_context(
            patch.object(slots.os.path, "samefile", return_value=active)
        )
        stack.enter_context(patch.object(slots, "is_valid_save_db", return_value=True))
        stack.enter_context(
            patch.object(slots, "extract_save_metadata", return_value=(42, "探针", 1))
        )
        stack.enter_context(
            patch.object(
                self.manager,
                "_load_registry",
                return_value={3: "account.db", 4: self.target.name, 5: "other.db"},
            )
        )
        save = stack.enter_context(patch.object(self.manager, "_save_registry"))

        def backup(path):
            order.append("backup")
            if backup_error:
                raise backup_error
            return "isolated-backup"

        rename = Path.rename

        def recycle(path, destination):
            order.append("recycle")
            if recycle_error:
                raise recycle_error
            return rename(path, destination)

        snap = stack.enter_context(
            patch.object(AccountDB, "backup_save_file", side_effect=backup)
        )
        recycle_mock = stack.enter_context(
            patch.object(Path, "rename", autospec=True, side_effect=recycle)
        )
        return order, save, snap, recycle_mock

    def test_mode_is_required_and_expiry_cannot_remove_a_save(self):
        with patch.object(
            self.manager,
            "get_slot_mapping",
            side_effect=AssertionError("must stop before files"),
        ):
            self.assertFalse(self.manager.delete_slot_save(4, HOST)[0])
            self.manager.toggle_delete_mode(HOST)
            with patch.object(slots.time, "time", return_value=base.NOW + 61):
                self.assertFalse(self.manager.delete_slot_save(4, HOST)[0])

    def test_active_save_is_rejected_before_backup_or_recycle(self):
        self.manager.toggle_delete_mode(HOST)
        order, save, backup, recycle = self.file_fixture(active=True)
        self.assertFalse(self.manager.delete_slot_save(4, HOST)[0])
        self.assertEqual(order, [])
        save.assert_not_called()

    def test_backup_then_recycle_then_release_slot(self):
        self.manager.toggle_delete_mode(HOST)
        order, save, backup, recycle = self.file_fixture()
        result, msg = self.manager.delete_slot_save(4, HOST)
        self.assertTrue(result, msg)
        self.assertEqual(order, ["backup", "recycle"])
        save.assert_called_once_with({3: "account.db", 5: "other.db"}, strict=True)
        self.assertEqual(self.manager.get_session_state(HOST), slots.STATE_NORMAL)

    def test_backup_failure_never_recycles_or_releases_slot(self):
        self.manager.toggle_delete_mode(HOST)
        order, save, backup, recycle = self.file_fixture(
            backup_error=OSError("isolated backup failure")
        )
        self.assertFalse(self.manager.delete_slot_save(4, HOST)[0])
        self.assertEqual(order, ["backup"])
        recycle.assert_not_called()
        save.assert_not_called()
        self.assertEqual(self.manager.get_session_state(HOST), slots.STATE_DELETE_MODE)

    def test_locked_file_failure_preserves_slot_and_delete_mode(self):
        self.manager.toggle_delete_mode(HOST)
        order, save, backup, recycle = self.file_fixture(
            recycle_error=PermissionError("isolated file in use")
        )
        self.assertFalse(self.manager.delete_slot_save(4, HOST)[0])
        self.assertEqual(order, ["backup", "recycle"])
        save.assert_not_called()
        self.assertEqual(self.target.read_bytes(), b"fixture")
        self.assertEqual(self.manager.get_session_state(HOST), slots.STATE_DELETE_MODE)


if __name__ == "__main__":
    unittest.main(verbosity=2)
