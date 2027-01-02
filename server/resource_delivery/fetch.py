"""Build 334 (v5.3.6) per-platform manifest preparation tool"""

import contextlib
import http.client
import os
import sys

import server.resource_delivery.cdn.integrity as integrity
import server.resource_delivery.cdn.proxy as cdn_proxy
from server import STATE_ROOT, state_or_shipped

DEFAULT_RES_DIR = os.path.join(STATE_ROOT, "resources")
HOST = "download-eo.ys4fun.com"

PLATFORM_MANIFESTS = {
    "pc": [
        "assethash_307_334_9511a7ad55656197cbd72ac532c867ea.bytes",
        "voice_package_list_307_334.bytes",
        "voice_hash_zh_30700334.bytes",
        "voice_hash_ja_30700334.bytes",
    ],
    "ios": [
        "assethash_307_334_8d8bb11b7248b17a32dbb406f2bc6782.bytes",
        "voice_package_list_307_334.bytes",
        "voice_hash_zh_30700334.bytes",
        "voice_hash_ja_30700334.bytes",
    ],
    "android": [
        "assethash_307_334_0caabb3da445f29a6ca6446b1c6f0083.bytes",
        "voice_package_list_307_334.bytes",
        "voice_hash_zh_30700334.bytes",
        "voice_hash_ja_30700334.bytes",
    ],
}


def download_single_manifest(platform, fn, output_path, log=print):
    """Use the common validated publication path, including TLS verification"""
    try:
        if os.path.basename(output_path) != fn:
            raise integrity.IntegrityError("Manifest target identity mismatch")
        cdn_proxy.download_verified(
            platform, fn, os.path.dirname(os.path.abspath(output_path))
        )
        return True
    except (OSError, ValueError, http.client.HTTPException) as error:
        log(f"[WARN] [{platform}] 清单校验/下载失败: {fn} ({type(error).__name__})")
        return False


def _copy_manifest(source, destination):
    if os.path.basename(source) != os.path.basename(destination):
        raise integrity.IntegrityError("Manifest copy identity mismatch")
    return integrity.copy_verified(
        source,
        os.path.dirname(os.path.abspath(destination)),
        integrity.ObjectSpec(os.path.basename(source)),
    )


def prepare_manifests(res_dir=None, force_download=False, log=print):
    """Prefer per-platform local manifests; missing Android files only warn"""
    res_dir = res_dir or DEFAULT_RES_DIR
    os.makedirs(res_dir, exist_ok=True)
    total = 0
    ready = 0
    android_missing = 0

    for plat, fns in PLATFORM_MANIFESTS.items():
        plat_dir = os.path.join(res_dir, plat)
        os.makedirs(plat_dir, exist_ok=True)
        data_dir = cdn_proxy.get_data_dir(plat)

        for fn in fns:
            total += 1
            target_static = os.path.join(plat_dir, fn)
            source_static = state_or_shipped(target_static)
            target_data = os.path.join(data_dir, fn)

            use_local = not force_download or plat == "android"
            if use_local and integrity.valid_file(
                source_static, integrity.ObjectSpec(fn)
            ):
                ready += 1
                if not integrity.valid_file(target_data, integrity.ObjectSpec(fn)):
                    with contextlib.suppress(Exception):
                        _copy_manifest(source_static, target_data)
                continue

            if use_local:
                candidates = (
                    target_data,
                    os.path.join(STATE_ROOT, "cdn_cache", plat, fn),
                )
                cached = next(
                    (
                        path
                        for path in candidates
                        if integrity.valid_file(path, integrity.ObjectSpec(fn))
                    ),
                    None,
                )
                if cached:
                    try:
                        _copy_manifest(cached, target_static)
                    except OSError as error:
                        log(
                            f"[WARN] 复用 [{plat.upper()}] 本地清单失败: {fn} ({error})"
                        )
                    else:
                        ready += 1
                        if not integrity.valid_file(
                            target_data, integrity.ObjectSpec(fn)
                        ):
                            try:
                                _copy_manifest(target_static, target_data)
                            except OSError as error:
                                log(
                                    f"[WARN] 同步 [{plat.upper()}] 清单到专属目录失败: {fn} ({error})"
                                )
                        log(f"[Manifest] 复用 [{plat.upper()}] 本地清单: {fn}")
                        continue

            if plat == "android":
                android_missing += 1
                log(
                    f"[WARN] 未能准备 [ANDROID] 本地清单文件: {fn}（仅告警，不下载；该版本清单未就绪）"
                )
                continue

            ok = download_single_manifest(plat, fn, target_static, log=log)
            if ok:
                ready += 1
                with contextlib.suppress(Exception):
                    _copy_manifest(target_static, target_data)
            else:
                log(f"[WARN] 未能准备 [{plat.upper()}] 清单文件: {fn}")

    log(
        f"[Manifest] 官方资源清单多平台物理隔离准备完毕: {ready}/{total} 个就绪；"
        f"Android 缺失 {android_missing} 个（仅告警，不下载）"
    )
    return ready == total


if __name__ == "__main__":
    force = "--force" in sys.argv
    prepare_manifests(force_download=force)
