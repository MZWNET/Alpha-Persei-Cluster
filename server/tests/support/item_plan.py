import time

from server.tests.support.item import ItemFixture
from server.tests.support.memory import UID


class PlanFixture(ItemFixture):
    def setUp(self):
        super().setUp()
        for iid, kind in ((99999991, 4), (41101, 6), (90001, 20), (20013, 4)):
            self.db.execute(
                "INSERT INTO item_catalog(id,type) VALUES(?,?)", (iid, kind)
            )
            self.db.execute(
                "INSERT INTO material(uid,id,num) VALUES(?,?,2)", (UID, iid)
            )
        self.db.execute(
            "INSERT INTO mythic_final_progress(uid,now_difficulty,can_choose_list,receive_reward_list,clear_list,challenge_info_json,update_ts) VALUES(?,10,'[1,2]','[1]','[1]','[{\"team_id\":1,\"clear_state\":1,\"use_time\":45}]',?)",
            (UID, int(time.time())),
        )
        self.db.execute(
            "INSERT INTO mythic_progress_reward(uid,reward_id) VALUES(?,1)", (UID,)
        )
        self.db.execute(
            "INSERT INTO mythic_progress_partition(uid,partition_id,star) VALUES(?,1,3)",
            (UID,),
        )

    def state(self):
        data = super().state()
        for table in (
            "mythic_final_progress",
            "mythic_progress_reward",
            "mythic_progress_partition",
        ):
            data[table] = self.db.query("SELECT * FROM " + table + " ORDER BY rowid")
        return data

    def preflight_reject(self, items):
        self.reject(items, 2)
