"""Regression tests for skin-draw activity exclusions and stranded task hygiene"""

import unittest

import server.domains.activities.content as content
import server.domains.gacha.skin_draw as skin_draw
import server.engine.generator as generator
import server.engine.task_listener as task_listener
import server.network.protocol.codec as codec
from server.tests.support.memory import NOW, UID, MemoryTests


class SkinDrawActivitiesTests(MemoryTests):
    def setUp(self):
        super().setUp()
        self.conn.resource_version = "334"

    def _seed_task(self, tid, *, progress=1):
        row = content.catalog("334")["tasks"][str(tid)]
        self.db.execute(
            """INSERT OR REPLACE INTO task
            (uid, task_id, name, task_type, progress, complete_flag, expired_ts, claimed_ts)
            VALUES (?, ?, ?, ?, ?, 0, 0, 0)""",
            (UID, tid, row["name"], row["type"], progress),
        )

    def test_theme44_excludes_obsolete_skin_draw_trees_and_keeps_reruns(self):
        for aid in (182211, 180048, 272211, 292211, 332211, 4042301):
            self.db.execute(
                """INSERT INTO activity
                (uid, activity_id, start_time, stop_time, state, theme, template, sub_activity_id_list)
                VALUES (?, ?, 1577836800, 4102444800, 1, 31, 221, '[]')""",
                (UID, aid),
            )

        listed = generator.get_activity_list(self.db, UID, "334", now_ts=NOW)
        decoded = codec.decode(
            generator.gen_payload(
                11001, uid=UID, db=self.db, res_version="334", special_now=NOW
            ),
            "sc_11001",
        )
        for source in (listed, decoded["activity_list"]):
            by_id = {int(row["activity_id"]): row for row in source}
            self.assertEqual(set(by_id) & skin_draw.UNAVAILABLE_ACTIVITY_IDS, set())
            for row in source:
                children = {int(child) for child in row.get("sub_activity_id_list", ())}
                self.assertEqual(
                    children & skin_draw.UNAVAILABLE_ACTIVITY_IDS,
                    set(),
                    row["activity_id"],
                )
            for aid in (
                312211,
                312221,
                312222,
                310049,
                311465,
                312231,
                312233,
                3522101,
                3722101,
                4022101,
                4122101,
                4322101,
                4342301,
                4342401,
                4342402,
            ):
                self.assertIn(aid, by_id)
                self.assertEqual(by_id[aid]["state"], 1, aid)

    def test_theme44_pools_tickets_login_packets_and_draw_ops_exclude_obsolete(self):
        pools = skin_draw.active_pools("334")
        self.assertEqual(
            set(pools),
            {
                1008,
                1009,
                1012,
                1013,
                1014,
                1015,
                1016,
                1017,
                1018,
                1021,
                1022,
                1023,
                1024,
                1025,
                1026,
            },
        )
        goods = skin_draw.ticket_goods("334")
        for gid in goods:
            self.assertFalse(
                str(gid).startswith(("300000", "301000", "303000", "309000", "313000")),
                gid,
            )

        packets = skin_draw.login_packets(self.db, UID, "334")
        emitted_activities = {payload["activity_id"] for _cmd, payload in packets}
        self.assertEqual(emitted_activities & skin_draw.UNAVAILABLE_ACTIVITY_IDS, set())
        self.assertIn(312221, emitted_activities)
        self.assertIn(312231, emitted_activities)
        self.assertIn(4342401, emitted_activities)

        for aid, pid in ((182221, 1001), (272221, 1003), (4042401, 1019)):
            cmd = 68186 if aid == 4042401 else 68152
            sc = cmd + 1
            ack, _ = self.call(cmd, {"activity_id": aid, "pool_id": pid}, sc)
            self.assertEqual(ack["result"], 2, (aid, pid))

        story_ack, _ = self.call(
            68162, {"activity_id": 182231, "story_id": 910401011}, 68163
        )
        self.assertEqual(story_ack["result"], 2)

        rerun_story_ack, rerun_story_resp = self.call(
            68162, {"activity_id": 312231, "story_id": 910401011}, 68163
        )
        self.assertEqual(rerun_story_ack["result"], 0)
        self.assertIn(68161, rerun_story_resp.scs)

    def test_theme43_preserves_original_skin_draw_pools(self):
        self.assertEqual(
            set(skin_draw.version_config("229")["mains"]), {"4322101", "4342301"}
        )
        self.assertEqual(set(skin_draw.active_pools("229")), {1023, 1024, 1025, 1026})

    def test_stranded_unavailable_tasks_hidden_ignored_and_unclaimable(self):
        content.sync_catalogs(self.db, "334")
        self.db.executemany(
            "INSERT OR REPLACE INTO item_catalog(id, type) VALUES (?, ?)",
            ((6002, 10), (53029, 10), (53142, 10)),
        )
        self.db.get_or_create_newbie_activity(UID)
        self.db.execute(
            "UPDATE newbie_activity SET trigger_time=?, completed_time=? WHERE uid=?",
            (NOW - 60, NOW + 86400, UID),
        )
        self._seed_task(185001, progress=1)
        self._seed_task(185002, progress=1)
        self._seed_task(31013001, progress=1)
        self._seed_task(31013003, progress=30)

        legacy = codec.decode(
            generator.gen_28001({}, self.db, UID, now_ts=NOW, res_version="334"),
            "sc_28001",
        )
        legacy_ids = {t["id"] for t in legacy["assignment_list"]}
        self.assertNotIn(185001, legacy_ids)
        self.assertNotIn(185002, legacy_ids)
        self.assertIn(31013001, legacy_ids)
        self.assertIn(31013003, legacy_ids)

        self.db.set_system_config("save.profile", "new_player_v1")
        self.db.set_system_config("save.owner_uid", str(UID))
        fresh = codec.decode(
            generator.gen_28001({}, self.db, UID, now_ts=NOW, res_version="334"),
            "sc_28001",
        )
        fresh_ids = {t["id"] for t in fresh["assignment_list"]}
        self.assertNotIn(185001, fresh_ids)
        self.assertNotIn(185002, fresh_ids)
        self.assertIn(31013001, fresh_ids)
        self.assertIn(31013003, fresh_ids)

        self.db.execute(
            "UPDATE task SET progress=0 WHERE uid=? AND task_id IN (185001, 31013001)",
            (UID,),
        )
        changed = task_listener._trigger_task_condition(self.db, UID, condition=1)
        changed_ids = {row["id"] for row in changed}
        self.assertNotIn(185001, changed_ids)
        self.assertIn(31013001, changed_ids)
        self.assertEqual(
            self.db.query(
                "SELECT progress FROM task WHERE uid=? AND task_id=185001", (UID,)
            )[0]["progress"],
            0,
        )

        self.db.execute(
            "UPDATE task SET progress=1 WHERE uid=? AND task_id IN (185001, 185002)",
            (UID,),
        )
        single_ack, _ = self.call(28010, {"id": 185001}, 28011)
        self.assertNotEqual(single_ack["result"], 0)
        self.assertEqual(self.balance(53029), 0)

        batch_ack, _ = self.call(28014, {"type": 3002}, 28015)
        self.assertEqual(batch_ack["result"], 0)
        self.assertEqual(self.balance(53142), 1000)
        self.assertEqual(self.balance(6002), 0)
        self.assertFalse(self.db.is_task_claimed(UID, 185002))
        self.assertTrue(self.db.is_task_claimed(UID, 31013003))


if __name__ == "__main__":
    unittest.main(verbosity=2)
