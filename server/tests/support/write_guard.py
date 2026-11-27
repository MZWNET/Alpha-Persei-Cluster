import os
import sys
from pathlib import Path

_root = None


def _audit(event, args):
    root = _root
    if root is None:
        return

    def inside(path):
        resolved = os.path.normcase(
            str(Path(os.fsdecode(path)).resolve()).removeprefix("\\\\?\\")
        )
        return Path(resolved).is_relative_to(root)

    if event == "open":
        path, _, flags = args
        if (
            isinstance(path, (str, bytes, os.PathLike))
            and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC)
            and not inside(path)
        ):
            raise PermissionError("Probe refuses writes outside fixtures")
    if event in ("os.remove", "os.rmdir", "socket.connect", "socket.bind"):
        raise PermissionError("Probe forbids deletion and network")
    if event in ("os.rename", "shutil.copyfile") and any(
        not inside(p) for p in args[:2]
    ):
        raise PermissionError("Probe refuses mutation outside fixtures")


sys.addaudithook(_audit)


def guard_writes(test, root):
    global _root
    _root = Path(os.path.normcase(str(root.resolve()).removeprefix("\\\\?\\")))
    test.addCleanup(_clear)


def _clear():
    global _root
    _root = None
