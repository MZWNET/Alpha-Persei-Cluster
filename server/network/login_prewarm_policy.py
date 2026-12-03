import os
import sys
from pathlib import Path, PurePosixPath
from typing import NamedTuple


class LoginPrewarmPlan(NamedTuple):
    target_count: int
    worker_count: int


def _windows_affinity_cpu_count():
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32")
    get_process = kernel.GetCurrentProcess
    get_process.argtypes = []
    get_process.restype = wintypes.HANDLE
    get_affinity = kernel.GetProcessAffinityMask
    mask_pointer = ctypes.POINTER(ctypes.c_size_t)
    get_affinity.argtypes = [wintypes.HANDLE, mask_pointer, mask_pointer]
    get_affinity.restype = wintypes.BOOL
    process_mask = ctypes.c_size_t()
    system_mask = ctypes.c_size_t()
    if not get_affinity(
        get_process(), ctypes.byref(process_mask), ctypes.byref(system_mask)
    ):
        return None
    if process_mask.value == system_mask.value:
        # An unrestricted mask on a multi-group host only describes the primary group
        group_count = kernel.GetActiveProcessorGroupCount
        group_count.argtypes = []
        group_count.restype = wintypes.WORD
        if group_count() > 1:
            return None
    return process_mask.value.bit_count() or None


def _linux_cpu_quota():
    root = Path("/sys/fs/cgroup")
    current = root
    try:
        entries = (
            Path("/proc/self/cgroup")
            .read_text("utf-8", errors="surrogateescape")
            .splitlines()
        )
        for entry in entries:
            if entry.startswith("0::"):
                group = PurePosixPath(entry[3:])
                if group.is_absolute() and ".." not in group.parts:
                    current = root.joinpath(*group.parts[1:])
                break
    except OSError:
        pass

    budget = None
    for group in (current, *current.parents):
        try:
            quota, period = (group / "cpu.max").read_text("ascii").split()
            if quota != "max":
                quota, period = int(quota), int(period)
                if quota > 0 and period > 0:
                    cores = max(1, quota // period)
                    budget = cores if budget is None else min(budget, cores)
        except (OSError, ValueError):
            pass
        if group == root:
            break
    return budget


def available_cpu_count():
    process_cpu_count = getattr(os, "process_cpu_count", None)
    count = process_cpu_count() if process_cpu_count is not None else None
    if not count:
        try:
            count = (
                len(os.sched_getaffinity(0))
                if sys.platform == "linux"
                else os.cpu_count()
            )
        except (AttributeError, OSError):
            count = os.cpu_count()
    count = max(1, count or 1)
    if sys.platform == "win32":
        affinity = _windows_affinity_cpu_count()
        if affinity is not None:
            count = min(count, affinity)
    if sys.platform.startswith("linux"):
        quota = _linux_cpu_quota()
        if quota is not None:
            count = min(count, quota)
    return count


def plan_login_prewarm(save_count):
    cpus = available_cpu_count()
    targets = max(0, save_count)
    if cpus <= 2:
        targets = min(1, targets)
    # About five saves per worker, at most four workers, with CPU left for the server
    workers = min(4, max(1, cpus - 1), (targets + 4) // 5)
    return LoginPrewarmPlan(targets, workers)
