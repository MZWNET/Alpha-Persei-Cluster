from server.domains.backhome.service import BackHomeService
from server.engine.core import Operation, operation
from server.engine.middleware import DownFrame
from server.network.protocol.codec import encode


@operation
class SetIdolAttackHeroOp(Operation):
    cmd = 58176
    sc = 58177
    prepare_response_in_transaction = True

    def apply(self, data, ctx):
        BackHomeService.get_instance().set_idol_battle_hero(
            ctx,
            self.uid,
            data.get("attack_hero_id_list") or [],
            column="attack_hero_id",
        )

    def respond(self, result, data, ctx):
        payload = BackHomeService.get_instance().get_idol_trainee_overview_payload(
            self.uid, ctx.db
        )
        return [
            DownFrame(58177, encode("sc_58177", {"result": 0})),
            DownFrame(58169, payload),
        ]


@operation
class SetIdolDefendHeroOp(Operation):
    cmd = 58178
    sc = 58179
    prepare_response_in_transaction = True

    def apply(self, data, ctx):
        BackHomeService.get_instance().set_idol_battle_hero(
            ctx,
            self.uid,
            data.get("defend_hero_id_list") or [],
            column="defend_hero_id",
        )

    def respond(self, result, data, ctx):
        payload = BackHomeService.get_instance().get_idol_trainee_overview_payload(
            self.uid, ctx.db
        )
        return [
            DownFrame(58179, encode("sc_58179", {"result": 0})),
            DownFrame(58169, payload),
        ]
