import os

os.environ["ACCOUNT_DB_PATH"] = ":memory:"

# Same bootstrap order as server.main, which breaks the engine/domain import cycles
import server.engine.core  # noqa: E402, F401
