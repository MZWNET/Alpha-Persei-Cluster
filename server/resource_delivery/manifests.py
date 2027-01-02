"""Pinned Build 334 (v5.3.6) native manifest metadata and distribution entries"""

import copy
import hashlib
import json
import os
import re
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Any

import server.resource_delivery.cdn.integrity as integrity
from server import state_or_shipped

NATIVE_PATH = Path(__file__).resolve().parent / "data" / "native_manifest_sources.json"
PLATFORMS = ("pc", "android", "ios")
CHANNELS = {"pc": "9", "android": "7", "ios": "7"}
_LOCK = threading.RLock()
_sha_cache: OrderedDict[tuple[str, str, tuple[int, ...]], bool] = OrderedDict()


def verify_sha256(path: Path, expected_sha256: str) -> None:
    if path.is_symlink() or not re.fullmatch(r"[0-9a-f]{64}", expected_sha256):
        raise ValueError("清单来源身份无效")
    with _LOCK, path.open("rb") as handle:
        stat = os.fstat(handle.fileno())
        fingerprint = integrity._fingerprint(stat, handle)
        key = (str(path.resolve()), expected_sha256, fingerprint)
        if key in _sha_cache:
            _sha_cache.move_to_end(key)
            return
        digest = hashlib.sha256()
        while chunk := handle.read(integrity.CHUNK_SIZE):
            digest.update(chunk)
        if digest.hexdigest() != expected_sha256:
            raise ValueError("清单内容与来源登记不一致")
        integrity.validate_open_file(handle, integrity.ObjectSpec(path.name))
        if integrity._fingerprint(os.fstat(handle.fileno()), handle) != fingerprint:
            raise ValueError("校验期间清单发生变化")
        _sha_cache[key] = True
        if len(_sha_cache) > 32:
            _sha_cache.popitem(last=False)


def native_source(platform: str) -> dict[str, Any]:
    plat = integrity.platform(platform)
    with NATIVE_PATH.open("r", encoding="utf-8-sig") as handle:
        sources = json.load(handle)["sources"]
    for source in sources:
        if source["platform"] == plat:
            return copy.deepcopy(source)
    raise ValueError(f"{plat}缺少 Build 334 原生清单来源登记")


def get_platform_config(platform: str) -> dict[str, Any]:
    import server.resource_delivery.versions as versions

    integrity.platform(platform)
    return versions.get_version_config()


def get_effective_app_version(
    platform: str, client_app: str | int | None = None
) -> str | None:
    integrity.platform(platform)
    if isinstance(client_app, bool) or not isinstance(client_app, (str, int)):
        return None
    value = str(client_app).strip()
    if not re.fullmatch(r"[1-9][0-9]{0,3}", value):
        return None
    return "307" if value != "307" else None


def distribution_entries(
    platform: str, app_version: str | int | None = None
) -> list[dict[str, Any]]:
    import server.resource_delivery.versions as versions

    plat = integrity.platform(platform)
    src = native_source(plat)
    path = Path(
        state_or_shipped(
            integrity.safe_path(
                Path(versions.STATIC_RESOURCES_DIR) / plat, src["assethash"]
            )
        )
    )
    verify_sha256(path, src["sha256"])
    install_ver = get_effective_app_version(plat, app_version)
    return [
        {
            "app_version": install_ver or "307",
            "install_version": install_ver,
            "manifest_app_version": "307",
            "resource_version": "334",
            "version_name": "v5.3.6",
            "assethash": src["assethash"],
            "profile_id": src["id"],
            "selection_source": "builtin",
            "download_path": f"/{plat}/resources/",
            "source_version": "334",
        }
    ]
