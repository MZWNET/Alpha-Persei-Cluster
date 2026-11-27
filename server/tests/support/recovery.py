import sqlite3


def deny_once(c, verb):
    remaining = [verb]

    def authorize(action, arg1, *args):
        if action == sqlite3.SQLITE_TRANSACTION and arg1 == remaining[0]:
            remaining[0] = None
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK

    c.set_authorizer(authorize)
