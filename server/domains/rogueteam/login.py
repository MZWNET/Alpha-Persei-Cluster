"""Prepare durable Rogue snapshots before the login-complete barrier."""

from types import SimpleNamespace

from server.domains.rogueteam.battle import required_frame
from server.network.protocol.codec import encode

OWNED_COMMANDS = frozenset(
    (88001, 88013, 88019, 88015, 88023, 88027, 88211, 88217, 88221, 88315)
)


def prepare_login_frames(
    frames, db, uid, generator, policy, *, outside_data=None, now_ts=None
):
    from server.domains.rogueteam.service import RogueTeamService

    skip_tutorial = db.get_system_config(
        "save.rogueteam_tutorial"
    ) == "skip" and db.get_system_config("save.owner_uid") == str(uid)
    played = (
        not skip_tutorial
        and policy.allows(88029)
        and db.query(
            "SELECT 1 FROM rogueteam_session WHERE uid=? AND template_id=100001 AND (in_game=1 OR run_start_ts>0)",
            (uid,),
        )
    )
    first = next(
        (i for i, row in enumerate(frames) if row[1] in (88315, 88001, 88211)), None
    )
    anchor = (
        sum(row[1] not in OWNED_COMMANDS for row in frames[:first])
        if first is not None
        else None
    )
    result = [r for r in frames if r[1] not in OWNED_COMMANDS]
    payloads = {}
    if skip_tutorial or played:
        # This only sets UpdateGuideState's boolean; it grants no access,
        # stages, clear history, assets or other feature/tutorial completion.
        payloads[88029] = required_frame(
            SimpleNamespace(codec_encode=encode),
            88029,
            dict(template_id=100001, finish_guide=1),
        ).payload
    if policy.allows(88315):
        raw = generator.gen_payload(
            88315, uid=uid, db=db, rogue_outside_data=outside_data, now_ts=now_ts
        )
        if not isinstance(raw, bytes) or not raw:
            raise ValueError("推演羁绊登录状态缺失")
        payloads[88315] = raw
    if policy.allows(88001):
        svc = RogueTeamService.get(db=db)
        with db.transaction():
            data = svc.get_session_data(uid)
            from server.domains.rogueteam.flow import row
            from server.domains.rogueteam.tactics import state_packet

            tactics = state_packet(row(svc, uid))
            if policy.allows(88211):
                payloads[88211] = required_frame(
                    SimpleNamespace(codec_encode=encode),
                    88211,
                    tactics,
                ).payload
            elif tactics["id"]:
                raise ValueError("推演登录策略缺少必要战术状态")
            if data and data.get("in_game"):
                pending = svc.pending_frames(uid)
                # 88221 only sets the flag. PathInitData in 88001 chooses the map
                # using that flag, so cold recovery must deliver the flag first.
                packets = [
                    *(item for item in pending if item[0] == 88221),
                    (88001, data),
                    (88013, dict(attr_list=data.get("attr_list", []))),
                    (88019, dict(hero_list=data.get("hero_list", []))),
                    *(item for item in pending if item[0] != 88221),
                ]
                for cmd, obj in packets:
                    # One active-run snapshot must not omit its necessary tail.
                    if not policy.allows(cmd):
                        raise ValueError("推演登录策略缺少必要状态: " + str(cmd))
                    payloads[cmd] = required_frame(
                        SimpleNamespace(codec_encode=encode), cmd, obj
                    ).payload
    marker = next((i for i, r in enumerate(result) if r[1] == 10201), len(result))
    if anchor is None:
        previous = next(
            (i for i, row in enumerate(result[:marker]) if row[1] == 83026), None
        )
        anchor = (
            previous + 1
            if previous is not None
            else next(
                (
                    i
                    for i, row in enumerate(result[:marker])
                    if row[1] in (83016, 83017)
                ),
                marker,
            )
        )
    anchor = min(marker, anchor)
    result[anchor:anchor] = [
        (0, cmd, generator.build_frame(cmd, b"")[:11], raw, 0, None)
        for cmd, raw in payloads.items()
        if cmd != 88029
    ]
    if 88029 in payloads:
        guide = (
            0,
            88029,
            generator.build_frame(88029, b"")[:11],
            payloads[88029],
            0,
            None,
        )
        index = next((i for i, row in enumerate(result) if row[1] == 88029), None)
        if index is None:
            index = next((i for i, row in enumerate(result) if row[1] == 88315), anchor)
            result.insert(index, guide)
        else:
            result[index] = guide
            result[index + 1 :] = [
                row for row in result[index + 1 :] if row[1] != 88029
            ]
    return result, payloads
