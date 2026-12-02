from types import SimpleNamespace

import server.domains.challenges.rank  # noqa: F401
from server.domains.challenges.heart_demon import service
from server.network.protocol.codec import decode
from server.tests.support.memory import UID, MemoryTests


class HeartDemonRankTests(MemoryTests):
    def test_run_score_reset_and_local_rank(self):
        activity = 4335001
        demon = service.EDITIONS[activity]
        difficulty, stages = demon["stage_id"][0]
        hero = demon["trial_hero"][0]
        query = dict(
            activity_id=activity, children_id=difficulty, start=1, stop=10, version=0
        )
        empty, _ = self.call(69004, query, 69005)
        self.assertEqual(empty.get("rank_list", []), [])
        team, _ = self.call(
            75020,
            dict(
                activity_id=activity,
                difficulty=difficulty,
                hero_id_list=[hero],
                hero_max_hp=[dict(hero_id=hero, hero_max_hp=12000)],
            ),
            75021,
        )
        self.assertEqual(team["result"], 0)
        sync, _ = self.call(75028, dict(stage_id=stages[0], boss_hp_rate=750), 75029)
        self.assertEqual(sync["result"], 0)
        row = self.db.query(
            "SELECT boss_hp FROM mult_heart_demon_stage WHERE uid=? AND activity_id=? AND stage_id=?",
            (UID, activity, stages[0]),
        )[0]
        self.assertEqual(row["boss_hp"], 750)
        frames = service.settle(
            SimpleNamespace(db=self.db),
            UID,
            dict(dest=stages[0], activity_id=activity),
            1,
            dict(battle_time=30000, total_hitted_num=2),
        )
        self.assertEqual([frame.cmd for frame in frames], [75025, 75017])
        score = decode(frames[0].payload, "sc_75025")["score"]
        self.assertEqual(score, 2130000)
        reset, _ = self.call(
            75026, dict(activity_id=activity, difficulty=difficulty), 75027
        )
        self.assertEqual(reset["result"], 0)
        payload = service.build_75017_payload(self.db, UID, edition_override=activity)
        self.assertEqual(payload["max_score_list"][0]["max_score"], score)
        self.assertTrue(
            all(
                stage["challenge_state"] == 0
                for stage in payload["info_list"][0]["stage_info_list"]
            )
        )
        ranked, _ = self.call(69004, query, 69005)
        self.assertEqual(ranked["rank_list"][0]["user_id"], UID)
        self.assertEqual(ranked["rank_list"][0]["rank"], 1)
        self.assertEqual(ranked["rank_list"][0]["score"], score)
        all_ranks, _ = self.call(69006, dict(activity_id=activity), 69007)
        own = next(
            row
            for row in all_ranks["children_rank_list"]
            if row["children_id"] == difficulty
        )
        self.assertEqual(own["my_rank"]["score"], score)
        self.assertEqual(own["my_rank"]["rank"], 1)
