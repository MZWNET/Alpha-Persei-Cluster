"""Build 334 (v5.3.6) resource metadata and official manifest download helpers"""

import copy
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Any

import server.resource_delivery.cdn.integrity as integrity
from server import STATE_ROOT, state_or_shipped

STATIC_RESOURCES_DIR = os.path.join(STATE_ROOT, "resources")

# Far-future timestamp so protocol output extends activities without mutating saves
FAR_FUTURE_TIMESTAMP = 2440962000
CURRENT_VERSION = "334"
OFFICIAL_CDN_HOST = "download-eo.ys4fun.com"
# Mix SDK production channels; Android official and iOS share channel 7
PLATFORM_CHANNEL_IDS = {"pc": "9", "android": "7", "ios": "7"}

_ASSETHASH_PATTERN = re.compile(r"assethash_\d+_\d+_[0-9a-fA-F]{32}\.bytes")

BUILD_334_CONFIG: dict[str, Any] = {
    "version": "334",
    "version_name": "v5.3.6",
    "display_name": "Build 334 (v5.3.6)",
    "matched_app_version": "307",
    "theme_id": 44,
    "battlepass_season": 33,
    "entry_activity_id": 4410001,
    "sign_activity_id": 4400101,
    "battlepass_list_id": 20033,
    "heart_demon_activity_id": 4435001,
    "core_verification_activity_id": 4443501,
    "core_verification_active_activity_ids": [4443301, 4443401, 4443501],
    "polyhedron_activity_id": 4407301,
    "suppressed_cmds": [89013],
    "deprecated_shops": [16, 18, 24, 25, 34, 35, 36, 42],
    "assethash": {
        "pc": "assethash_307_334_9511a7ad55656197cbd72ac532c867ea.bytes",
        "android": "assethash_307_334_0caabb3da445f29a6ca6446b1c6f0083.bytes",
        "ios": "assethash_307_334_8d8bb11b7248b17a32dbb406f2bc6782.bytes",
    },
    "voice_package_list": "voice_package_list_307_334.bytes",
    "voice_hashes": {
        "zh": "voice_hash_zh_30700334.bytes",
        "ja": "voice_hash_ja_30700334.bytes",
    },
}


def get_current_version() -> str:
    return CURRENT_VERSION


def get_version_config(_ver: str | None = None) -> dict[str, Any]:
    return copy.deepcopy(BUILD_334_CONFIG)


def _download_manifest_file(
    platform: str, filename: str, folder: str, expected_sha256: str | None
) -> None:
    import server.resource_delivery.cdn.proxy as cdn_proxy
    import server.resource_delivery.manifests as manifests

    if expected_sha256 is None:
        cdn_proxy.download_verified(
            platform, filename, folder, deadline=time.monotonic() + 90, max_attempts=3
        )
        return
    os.makedirs(folder, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as staging:
        downloaded = cdn_proxy.download_verified(
            platform, filename, staging, deadline=time.monotonic() + 90, max_attempts=3
        )
        manifests.verify_sha256(Path(downloaded), expected_sha256)
        integrity.copy_verified(downloaded, folder, integrity.ObjectSpec(filename))


def _matches_sha256(path: Path, expected_sha256: str) -> bool:
    import server.resource_delivery.manifests as manifests

    try:
        manifests.verify_sha256(path, expected_sha256)
        return True
    except (OSError, ValueError):
        return False


def manifest_download_status(platform: str, filename: str) -> dict[str, Any]:
    """Only the requested platform's static folder counts as saved here"""
    import server.resource_delivery.manifests as manifests

    plat = integrity.platform(platform)
    if not isinstance(filename, str) or not _ASSETHASH_PATTERN.fullmatch(filename):
        return {"present": False, "valid": False}
    path = Path(
        state_or_shipped(
            integrity.safe_path(os.path.join(STATIC_RESOURCES_DIR, plat), filename)
        )
    )
    present = os.path.lexists(path)
    valid = present and integrity.valid_file(path, integrity.ObjectSpec(filename))
    if valid:
        src = manifests.native_source(plat)
        if filename == src["assethash"]:
            valid = _matches_sha256(path, src["sha256"])
    return {"present": present, "valid": valid}


def download_official_manifest(
    platform: str, filename: str, channel_id: str | None = None
) -> dict[str, Any]:
    """Explicit main-manifest save; never changes versions or downloads assets"""
    import server.resource_delivery.cdn.proxy as cdn_proxy
    import server.resource_delivery.manifests as manifests

    plat = integrity.platform(platform)
    channel = PLATFORM_CHANNEL_IDS[plat]
    if channel_id is not None and str(channel_id) != channel:
        raise ValueError("平台与渠道不匹配")
    if not isinstance(filename, str) or not _ASSETHASH_PATTERN.fullmatch(filename):
        raise ValueError("请提供官方返回的完整资源清单文件名")
    folder = os.path.join(STATIC_RESOURCES_DIR, plat)
    path = integrity.safe_path(folder, filename)
    src = manifests.native_source(plat)
    expected_sha256 = src["sha256"] if filename == src["assethash"] else None

    def result(downloaded: bool, skipped: bool) -> dict[str, Any]:
        status = manifest_download_status(plat, filename)
        verified = bool(expected_sha256 and status["valid"])
        return {
            "platform": plat,
            "channel_id": channel,
            "filename": filename,
            "relative_path": f"resources/{plat}/{filename}",
            "downloaded": downloaded,
            "skipped": skipped,
            "official_verified": verified,
            **status,
        }

    # Existing files remain untouched, including invalid files which must not be overwritten
    if os.path.lexists(state_or_shipped(path)):
        return result(False, True)
    from server.resource_delivery.cdn.transfer_control import current_token, gate

    if current_token() is None:
        with gate.active(deadline=time.monotonic() + 120):
            return download_official_manifest(platform, filename, channel_id)
    cached = cdn_proxy.find_cached_file(filename, platform=plat)
    if cached:
        if expected_sha256 is not None:
            manifests.verify_sha256(Path(cached), expected_sha256)
        integrity.copy_verified(cached, folder, integrity.ObjectSpec(filename))
    else:
        _download_manifest_file(plat, filename, folder, expected_sha256)
    if not manifest_download_status(plat, filename)["valid"]:
        raise integrity.IntegrityError("清单保存后校验失败")
    return result(True, False)


def prepare_voice_manifests(
    platform: str,
    main_filename: str,
    languages,
    *,
    saved_main: bool = False,
) -> int:
    """Save missing companion voice indexes for the given main manifest"""
    import server.resource_delivery.manifests as manifests
    from server.resource_delivery.cdn.download_index import voice_manifest_names

    plat = integrity.platform(platform)
    if not isinstance(main_filename, str) or not _ASSETHASH_PATTERN.fullmatch(
        main_filename
    ):
        raise ValueError("请提供官方主清单文件名")
    folder = os.path.join(STATIC_RESOURCES_DIR, plat)
    package, hashes = voice_manifest_names(main_filename, languages)
    src = manifests.native_source(plat)
    voice_pins = src["voice_files"] if main_filename == src["assethash"] else {}
    missing = []
    for name in (package, *hashes.values()):
        path = Path(state_or_shipped(integrity.safe_path(folder, name)))
        if not os.path.lexists(path):
            missing.append(name)
        elif not integrity.valid_file(path, integrity.ObjectSpec(name)) or (
            name in voice_pins and not _matches_sha256(path, voice_pins[name])
        ):
            raise ValueError(f"同名语音清单校验失败：{name}")
    if (
        missing
        and saved_main
        and not manifest_download_status(plat, main_filename)["valid"]
    ):
        raise ValueError("本地主清单校验失败，无法补齐对应语音索引")
    if package in missing:
        _download_manifest_file(plat, package, folder, voice_pins.get(package))
    with open(state_or_shipped(integrity.safe_path(folder, package)), "rb") as handle:
        entries = integrity.decode_manifest(
            handle.read(integrity.MAX_MANIFEST_BYTES + 1), package
        )["infos"]
    if not set(languages).issubset(entry["name"] for entry in entries):
        raise ValueError("语音包总表缺少所选语种")
    for name in hashes.values():
        if name in missing:
            _download_manifest_file(plat, name, folder, voice_pins.get(name))
    return len(missing)
