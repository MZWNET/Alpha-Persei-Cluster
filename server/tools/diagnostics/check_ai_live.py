"""H1-4 gated live LLM verification using per-save ai_api_profiles.

Reads credentials strictly from the explicitly provided save database via
``ai_api_profiles.resolve`` (no ``.env`` or global environment keys), runs on an
isolated temporary copy of that database, and skips cleanly unless both
``--live`` and ``--db <path>`` with configured credentials are supplied.
"""

from __future__ import annotations

import argparse
import datetime
import json
import shutil
import tempfile
from contextlib import closing
from pathlib import Path

from server.domains.ai import api_profiles as ai_api_profiles
from server.domains.ai import bot_service as ai_bot_service
from server.domains.ai import calendar as ai_calendar
from server.domains.ai import context_builder as ai_context_builder
from server.domains.ai import translator as ai_translator
from server.storage.account_db import AccountDB

TEST_ROLES = [
    (90001001, "最近有没有遇到什么视骸波动？"),
    (90001004, "四方院最近天通引擎稳定吗？"),
    (90001006, "今天训练结束后一起去食堂休息吧。"),
]
FOLLOW_UPS = [
    "辛苦了，忙完记得注意休息。",
    "下次行动需要我这边配合什么吗？",
]
LEAK_PHRASES = ("作为AI", "作为人工智能", "我很抱歉，但是", "```", "标题：")
MAX_CALLS = 30


def _resolve_uid(db: AccountDB, explicit_uid: int | None) -> int:
    if explicit_uid:
        return int(explicit_uid)
    raw = db.get_system_config("save.owner_uid")
    if raw and str(raw).isdigit():
        return int(raw)
    rows = db.query("SELECT uid FROM users ORDER BY uid ASC LIMIT 1")
    if not rows:
        raise RuntimeError("Target save contains no user rows")
    return int(rows[0]["uid"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Gated live LLM check via per-save ai_api_profiles."
    )
    parser.add_argument(
        "--live", action="store_true", help="Actually invoke configured LLM endpoints."
    )
    parser.add_argument(
        "--db",
        default="",
        help="Path to an isolated save database with ai_api_profiles configured.",
    )
    parser.add_argument(
        "--uid",
        type=int,
        default=0,
        help="Optional UID override (defaults to save owner).",
    )
    parser.add_argument(
        "--profile-id",
        default="",
        help="Optional profile ID override in ai_api_profiles.",
    )
    args = parser.parse_args(argv)

    if not args.live:
        print(
            "SKIP: pass --live and --db <isolated_save.db> to invoke real LLM APIs (no .env keys are read)."
        )
        return 0
    if not args.db:
        print(
            "SKIP: --db <isolated_save.db> is required; credentials live per-save in ai_api_profiles."
        )
        return 0

    source_db = Path(args.db).resolve()
    if not source_db.is_file():
        print(f"SKIP: save database not found: {source_db}")
        return 0

    with tempfile.TemporaryDirectory(prefix="m4-ai-live-") as tmp:
        temp_db = Path(tmp) / source_db.name
        shutil.copy2(source_db, temp_db)
        for suffix in ("-wal", "-shm"):
            sidecar = Path(str(source_db) + suffix)
            if sidecar.is_file():
                shutil.copy2(sidecar, Path(str(temp_db) + suffix))

        with closing(AccountDB.open_existing(temp_db, readonly=False)) as db:
            if args.profile_id:
                ai_api_profiles.update(
                    db, {"action": "activate", "id": args.profile_id}
                )
            cfg = ai_api_profiles.resolve(db, profile_id=args.profile_id or None)
            provider = cfg.get("provider", "")
            p_info = cfg.get("providers", {}).get(provider, {})
            has_auth = bool(p_info.get("api_key") or provider == "ollama")
            if not cfg.get("api_profile_id") or not has_auth:
                print(
                    f"SKIP: save '{source_db.name}' has no active ai_api_profiles credentials "
                    f"(provider={provider or 'unset'}). Configure an API profile in the GM panel first."
                )
                return 0

            uid = _resolve_uid(db, args.uid or None)
            diag = ai_bot_service.test_llm_connection(provider, cfg=cfg)
            print(
                "[DIAG]",
                json.dumps(
                    {
                        k: diag.get(k)
                        for k in ("success", "provider", "model", "latency_ms", "error")
                    },
                    ensure_ascii=False,
                ),
            )
            if not diag.get("success"):
                return 1

            calls = 1
            failures = 0
            for cid, starter in TEST_ROLES:
                char_row = db.get_ai_character(cid) or {"char_id": cid}
                for msg in (starter, *FOLLOW_UPS):
                    calls += 1
                    assert calls <= MAX_CALLS, "Call budget exceeded"
                    ctx = ai_context_builder.get_context_builder().build(
                        uid, char_row, db=db, current_text=msg, scope="chat"
                    )
                    res = ai_bot_service.chat_sync(uid, cid, msg, db, cfg=cfg)
                    text = res.get("reply_text") or ""
                    hits = [h["id"] for h in ctx.get("worldbook_hits", [])]
                    print(
                        f"[CHAT] cid={cid} hits={hits} fallback={res.get('is_fallback')} "
                        f"lat={res.get('latency_ms')}ms len={len(text)} | reply={text}"
                    )
                    if res.get("is_fallback") or not text.strip():
                        failures += 1
                    for bad in LEAK_PHRASES:
                        if bad in text:
                            print(f"  LEAK detected ({bad})")
                            failures += 1

            target_date = None
            for offset in range(30):
                day = datetime.date.today() + datetime.timedelta(days=offset)
                if ai_calendar.get_calendar_events(day, uid=uid, db=db).get("events"):
                    target_date = day
                    break
            if target_date is not None:
                before_mail = db.query(
                    "SELECT COUNT(*) AS c FROM mail WHERE uid=?", (uid,)
                )[0]["c"]
                before_mem = db.query(
                    "SELECT COUNT(*) AS c FROM ai_chat_memory WHERE uid=?", (uid,)
                )[0]["c"]
                res_mail = ai_translator.AITranslator.get_instance(
                    db=db
                ).check_daily_greetings(uid, db, cur_date=target_date, force=True)
                after_mail = db.query(
                    "SELECT COUNT(*) AS c FROM mail WHERE uid=?", (uid,)
                )[0]["c"]
                after_mem = db.query(
                    "SELECT COUNT(*) AS c FROM ai_chat_memory WHERE uid=?", (uid,)
                )[0]["c"]
                print(
                    f"[MAIL] date={target_date.isoformat()} count={before_mail}->{after_mail} "
                    f"dispatched={res_mail.get('dispatched_count')}"
                )
                if after_mail <= before_mail or after_mem != before_mem:
                    failures += 1

            if failures:
                print(f"FAIL: {failures} live check issues detected")
                return 1

    print("m4_ai_live_check: ALL PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
