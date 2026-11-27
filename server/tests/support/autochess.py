import server.domains.autochess.service as ac
from server.tests.support.memory import UID, MemoryTests


class AutoChessFixture(MemoryTests):
    def setUp(self):
        super().setUp()
        self.db.execute(
            "INSERT INTO item_catalog(id,type,category) VALUES(80,1,?)", ("currency",)
        )
        self.svc = ac.AutoChessService.get_instance(self.db)

    def state(self):
        return {
            t: self.db.query("SELECT * FROM " + t + " ORDER BY rowid")
            for t in (
                "autochess_session",
                "ops_common",
                "autochess_stage",
                "autochess_medal",
                "task",
            )
        }

    def op(self, cmd, **data):
        return self.call(cmd, dict(game_type=0, **data), cmd + 1)

    def start(self):
        self.assertEqual(self.op(89116, other_param=101)[0]["result"], 0)

    def edit(self, **values):
        session = self.svc.get_session(UID)
        session.update(values)
        self.svc.save_session(UID)
        return session

    def cold(self):
        self.db._autochess_service = ac.AutoChessService(self.db)
        self.svc = ac.AutoChessService.get_instance(self.db)
        session = self.svc.get_session(UID)
        assert session is not None
        return session

    def pending(self, win=False, hp=None):
        self.start()
        if win:
            self.edit(
                board_chess=[
                    dict(
                        unique_id=100500,
                        chess_id=101,
                        index=1,
                        star=1,
                        exp=1,
                        atk=10000,
                        hp=10000,
                    )
                ]
            )
        if hp is not None:
            self.edit(hp=hp)
        self.assertEqual(self.op(89144)[0]["result"], 0)
        packet, response = self.op(89108)
        self.assertEqual(packet["result"], 0)
        return packet, response
