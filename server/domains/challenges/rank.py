import json
import time

from server.domains.challenges.heart_demon.service import EDITIONS, ensure_tables
from server.engine.core import Operation, operation
from server.engine.middleware import DownFrame
from server.network.protocol.codec import encode


def _resolve_player_score(db, uid, *, rank_id=0, activity_id=0, children_id=0):
    difficulty = max(1, int(children_id or 1))
    ensure_tables(db)
    edition = int(activity_id or rank_id)
    if edition in EDITIONS:
        rows = db.query(
            "SELECT max_score,difficulty FROM mult_heart_demon_state WHERE uid=? AND activity_id=? AND (?=0 OR difficulty=?) ORDER BY max_score DESC,difficulty LIMIT 1",
            (uid, edition, children_id, children_id),
        )
        return (
            (int(rows[0]["max_score"]), int(rows[0]["difficulty"]))
            if rows
            else (0, difficulty)
        )
    if activity_id:
        rows = db.query(
            "SELECT stat_json FROM hodur_progress WHERE uid=? AND activity_id=?",
            (uid, activity_id),
        )
        score = max(
            (
                int(
                    json.loads(row["stat_json"])
                    .get("challenge_v1", {})
                    .get("best_score", 0)
                )
                for row in rows
            ),
            default=0,
        )
        return score, difficulty
    return 0, difficulty


def player_entry(db, uid, score, difficulty):
    user = db.query("SELECT nick,portrait,icon_frame FROM users WHERE uid=?", (uid,))[0]
    return dict(
        user_id=uid,
        score=score,
        difficulty=difficulty,
        rank=1 if score else 0,
        nick=user["nick"] or "",
        portrait=user["portrait"] or 0,
        frame=user["icon_frame"] or 0,
        timestamp=int(time.time()),
        stage_team_list=[],
        extra_info=[],
    )


def ranking(db, uid, data, *, activity=False):
    key = "activity_id" if activity else "rank_id"
    score, difficulty = _resolve_player_score(
        db,
        uid,
        **{key: int(data.get(key, 0))},
        children_id=int(data.get("children_id", 0)),
    )
    entry = player_entry(db, uid, score, difficulty)
    payload = dict(
        result=0,
        rank_list=[entry] if score and int(data.get("start") or 1) <= 1 else [],
        total=int(score > 0),
        version=(int(data.get("version") or 0) % 1_000_000) + 1,
    )
    if score:
        payload["my_rank"] = entry
    return payload


def children(db, uid, ids, *, rank_id=0, activity_id=0):
    result = []
    for child in ids:
        score, difficulty = _resolve_player_score(
            db, uid, rank_id=rank_id, activity_id=activity_id, children_id=int(child)
        )
        result.append(
            dict(
                children_id=int(child),
                my_rank=player_entry(db, uid, score, difficulty),
                total=int(score > 0),
            )
        )
    return dict(result=0, children_rank_list=result)


class RankOperation(Operation):
    prepare_response_in_transaction = True

    def respond(self, result, data, ctx):
        return [DownFrame(self.sc, encode(f"sc_{self.sc}", result))]


@operation
class QueryCommonRankOp(RankOperation):
    cmd, sc = 69000, 69001

    def apply(self, data, ctx):
        return ranking(ctx.db, self.uid, data)


@operation
class QueryOwnCommonRankOp(RankOperation):
    cmd, sc = 69002, 69003

    def apply(self, data, ctx):
        return children(
            ctx.db,
            self.uid,
            data.get("children_id_list", []),
            rank_id=int(data.get("rank_id", 0)),
        )


@operation
class QueryActivityRankOp(RankOperation):
    cmd, sc = 69004, 69005

    def apply(self, data, ctx):
        return ranking(ctx.db, self.uid, data, activity=True)


@operation
class QueryActivityAllRankOp(RankOperation):
    cmd, sc = 69006, 69007

    def apply(self, data, ctx):
        activity = int(data.get("activity_id", 0))
        ids = (
            [d for d, _ in EDITIONS[activity]["stage_id"]]
            if activity in EDITIONS
            else [1]
        )
        return children(ctx.db, self.uid, ids, activity_id=activity)
