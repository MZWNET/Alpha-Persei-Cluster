import sqlite3
import threading
from pathlib import Path

import server.storage.account_db as account_db

ROOT = Path(__file__).resolve().parents[3]


def memory_db():
    db = account_db.AccountDB.__new__(account_db.AccountDB)
    db.path = ":memory:"
    db._local = threading.local()
    db._ai_chat_lock = threading.Lock()
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    db._local.conn = conn
    conn.executescript((ROOT / "server/storage/data/db_schema.sql").read_text("utf-8"))
    conn.executescript(account_db.SCHEMA)
    for table, column, ddl in account_db._COLUMN_MIGRATIONS:
        if conn.execute(
            'SELECT 1 FROM sqlite_master WHERE type="table" AND name=?', (table,)
        ).fetchone() and column not in [
            r[1] for r in conn.execute(f"PRAGMA table_info({table})")
        ]:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
    conn.commit()
    for iid in (1, 2, 5, 12, 14, 19, 22, 24, 30, 31, 32, 35, 38, 30013):
        db.execute(
            "INSERT INTO item_catalog(id,name,type) VALUES(?,?,1)", (iid, str(iid))
        )
    for iid in (
        40102,
        40103,
        40203,
        40301,
        40501,
        40504,
        40603,
        40701,
        40802,
        40803,
        41301,
    ):
        db.execute(
            "INSERT INTO item_catalog(id,name,type) VALUES(?,?,4)", (iid, str(iid))
        )
    db.execute('INSERT INTO users(uid,nick,level) VALUES(42,"权益测试",70)')
    db.execute("INSERT INTO game_user(uid) VALUES(42)")
    return db
