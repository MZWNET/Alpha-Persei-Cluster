# Same bootstrap order as server.main, which breaks the engine/domain import cycles
import server.engine.core  # noqa: F401
