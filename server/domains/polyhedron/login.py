"""Restore account-owned Polyhedron state and terminal receipt before 10201."""

from types import SimpleNamespace

from server.domains.challenges.weekly import get_polyhedron_data
from server.domains.polyhedron.flow import cold_settlement, frame
from server.network.protocol.codec import encode

OWNED_COMMANDS = frozenset((18001, 18003, 18005))


def prepare_login_frames(
    frames, db, uid, generator, policy, res_version=None, *, now_ts=None
):
    prerequisite = max(
        (i for i, row in enumerate(frames) if row[1] == 11001), default=-1
    )
    first = next(
        (i for i, row in enumerate(frames) if i > prerequisite and row[1] == 18001),
        None,
    )
    anchor = (
        sum(row[1] not in OWNED_COMMANDS for row in frames[:first])
        if first is not None
        else None
    )
    result = [row for row in frames if row[1] not in OWNED_COMMANDS]
    payloads = {}
    if policy.allows(18001):
        ctx = SimpleNamespace(db=db, codec_encode=encode)
        with db.transaction():
            packets = [
                frame(
                    ctx,
                    18001,
                    get_polyhedron_data(
                        uid, db, res_version=res_version, now_ts=now_ts
                    ),
                )
            ]
            packets += cold_settlement(ctx, uid)
            for packet in packets:
                if not policy.allows(packet.cmd):
                    raise ValueError("多维登录策略缺少必要状态: " + str(packet.cmd))
                payloads[packet.cmd] = packet.payload
    marker = next((i for i, row in enumerate(result) if row[1] == 10201), len(result))
    if anchor is None:
        anchor = next(
            (i for i, row in enumerate(result[:marker]) if row[1] == 67001), marker
        )
        prerequisite = max(
            (i for i, row in enumerate(result[:marker]) if row[1] in (11001, 11003)),
            default=-1,
        )
        anchor = max(anchor, prerequisite + 1)
    anchor = min(marker, anchor)
    result[anchor:anchor] = [
        (0, cmd, generator.build_frame(cmd, b"")[:11], raw, 0, None)
        for cmd, raw in payloads.items()
    ]
    return result, payloads
