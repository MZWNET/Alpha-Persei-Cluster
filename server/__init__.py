import os
from pathlib import Path

SERVER_ROOT = Path(__file__).resolve().parent
# AG_STATE_DIR stands in for the checkout: server state under its server/, checkout-level backups beside it
STATE_ROOT = (
    Path(os.environ["AG_STATE_DIR"]).resolve() / "server"
    if os.environ.get("AG_STATE_DIR")
    else SERVER_ROOT
)


def shipped(path: str | os.PathLike[str]) -> Path:
    """Source-tree counterpart of a path under STATE_ROOT"""
    path = Path(path)
    if not path.is_relative_to(STATE_ROOT):
        return path
    return SERVER_ROOT / path.relative_to(STATE_ROOT)


def state_or_shipped(path: str | os.PathLike[str]) -> Path:
    """State copy once written, else the shipped default it overrides"""
    return Path(path) if os.path.lexists(path) else shipped(path)
