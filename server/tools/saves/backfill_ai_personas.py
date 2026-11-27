"""Inspect and backfill reviewed AI personas in save databases."""

import argparse
import json
import sys
from pathlib import Path

from server import SERVER_ROOT
from server.domains.ai.worldbook import load_reviewed_personas
from server.storage.account_db import AccountDB


def discover_save_paths(server_dir: Path = SERVER_ROOT) -> list[Path]:
    candidates = []
    seen = set()

    def add(path):
        resolved = path.resolve()
        if resolved.is_file() and resolved not in seen:
            seen.add(resolved)
            candidates.append(resolved)

    add(server_dir / "account.db")
    registry_path = server_dir / "data" / "slot_registry.json"
    if registry_path.is_file():
        try:
            registry = json.loads(registry_path.read_text("utf-8"))
            if isinstance(registry, dict):
                for name in registry.values():
                    if isinstance(name, str) and name.strip():
                        add(server_dir / name.strip())
        except (OSError, json.JSONDecodeError):
            pass
    for path in sorted(server_dir.glob("*.db")):
        add(path)
    return candidates


def inspect_save_db(db_path: Path, reviewed: dict[int, dict]) -> dict:
    target = Path(db_path).resolve(strict=True)
    db = AccountDB.open_existing(target, readonly=True)
    try:
        table_exists = bool(
            db.query(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_characters' LIMIT 1"
            )
        )
        rows = (
            db.query("SELECT char_id, system_prompt FROM ai_characters")
            if table_exists
            else []
        )
        by_id = {
            int(row["char_id"]): str(row.get("system_prompt") or "").strip()
            for row in rows
        }
        missing_rows = sum(cid not in by_id for cid in reviewed)
        empty_rows = sum(cid in by_id and not by_id[cid] for cid in reviewed)
        ready_rows = sum(
            cid in by_id
            and bool(by_id[cid])
            and by_id[cid] == entry["system_prompt"].strip()
            for cid, entry in reviewed.items()
        )
        custom_rows = len(reviewed) - missing_rows - empty_rows - ready_rows
        return dict(
            filename=target.name,
            table_exists=table_exists,
            existing_rows=len(rows),
            missing_rows=missing_rows,
            empty_rows=empty_rows,
            custom_rows=custom_rows,
            ready_rows=ready_rows,
            pending_fill=missing_rows + empty_rows,
        )
    finally:
        db.close()


def apply_save_backfill(
    db_path: Path, reviewed: dict[int, dict], *, force: bool = False
) -> dict:
    target = Path(db_path).resolve(strict=True)
    before = inspect_save_db(target, reviewed)
    if before["pending_fill"] == 0 and not force:
        return {**before, "backup_path": "", "updated_rows": 0, "skipped": True}

    backup_path = AccountDB.backup_save_file(
        str(target), purpose="ai_personas_backfill"
    )
    db = (
        AccountDB.open_existing(target)
        if before["table_exists"]
        else AccountDB(str(target))
    )
    try:
        with db.transaction():
            db.sync_ai_characters()
            if force:
                updated = 0
                for cid, entry in reviewed.items():
                    cur = db.execute(
                        "UPDATE ai_characters SET system_prompt = ? WHERE char_id = ?",
                        (entry["system_prompt"], int(cid)),
                    )
                    updated += cur.rowcount
        integrity = db.query("PRAGMA integrity_check")[0]["integrity_check"]
        if integrity != "ok":
            raise RuntimeError(f"Integrity check failed for {target.name}: {integrity}")
    finally:
        db.close()
    after = inspect_save_db(target, reviewed)
    if not force:
        updated = before["pending_fill"] - after["pending_fill"]
    return {
        **after,
        "backup_path": str(backup_path),
        "updated_rows": updated,
        "skipped": False,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply", action="store_true", help="Write changes after creating backups"
    )
    parser.add_argument(
        "--db", action="append", default=[], help="Target database path (repeatable)"
    )
    parser.add_argument(
        "--all-saves", action="store_true", help="Target all server save databases"
    )
    parser.add_argument(
        "--force", action="store_true", help="Overwrite non-empty default prompts"
    )
    args = parser.parse_args(argv)
    reviewed = load_reviewed_personas()
    if not reviewed:
        print("ERROR: no reviewed persona cards found", file=sys.stderr)
        return 1
    if args.db:
        targets = [Path(raw).resolve() for raw in args.db]
    elif args.all_saves:
        targets = discover_save_paths()
    else:
        targets = [(SERVER_ROOT / "account.db").resolve()]
    missing = [str(path) for path in targets if not path.is_file()]
    if missing:
        print(
            f"ERROR: target database not found: {', '.join(missing)}", file=sys.stderr
        )
        return 1
    print(
        f"[{'APPLY' if args.apply else 'DRY-RUN'}] reviewed_personas={len(reviewed)} targets={len(targets)} force={bool(args.force)}"
    )
    for target in targets:
        summary = (
            apply_save_backfill(target, reviewed, force=args.force)
            if args.apply
            else inspect_save_db(target, reviewed)
        )
        if args.apply:
            backup = (
                Path(summary["backup_path"]).name if summary["backup_path"] else "none"
            )
            print(
                f"  {summary['filename']}: table={summary['table_exists']} ready={summary['ready_rows']} custom={summary['custom_rows']} pending={summary['pending_fill']} backup={backup}"
            )
        else:
            print(
                f"  {summary['filename']}: table={summary['table_exists']} existing={summary['existing_rows']} missing={summary['missing_rows']} empty={summary['empty_rows']} ready={summary['ready_rows']} custom={summary['custom_rows']} pending={summary['pending_fill']}"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
