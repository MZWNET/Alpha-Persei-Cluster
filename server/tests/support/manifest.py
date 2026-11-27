import hashlib
import json

import server.resource_delivery.manifests as manager


def fixture(root):
    """A tiny real manifest/voice group per native platform/build."""
    sources = []
    for platform in manager.PLATFORMS:
        for build in ("229", "321") + (("311",) if platform == "pc" else ()):
            folder = root / "resources" / platform
            folder.mkdir(parents=True, exist_ok=True)
            version = "30700" + build
            voice_files = {}
            for lang in ("ja", "zh"):
                name = f"voice_hash_{lang}_{version}.bytes"
                payload = f"{platform}-{build}-{lang}".encode()
                raw = manager._json_bytes(
                    dict(
                        version=int(version),
                        versionName="native",
                        assetHashList=[
                            f"voice/{lang}|{hashlib.md5(payload).hexdigest()}|{len(payload)}"
                        ],
                    )
                )
                (folder / name).write_bytes(raw)
                voice_files[name] = hashlib.sha256(raw).hexdigest()
            name = f"voice_package_list_307_{build}.bytes"
            voice_raw = manager._json_bytes(
                dict(
                    infos=[
                        dict(name=lang, version=int(version), size=100)
                        for lang in ("ja", "zh")
                    ]
                )
            )
            (folder / name).write_bytes(voice_raw)
            voice_files[name] = hashlib.sha256(voice_raw).hexdigest()
            payload = f"{platform}-{build}-asset".encode()
            data = dict(
                appVersion=307,
                buildCode=int(build),
                versionName="v5.2.1" if build == "229" else "v5.3.1",
                channel=0,
                assetHashList=[
                    f"voice_package_list.bytes|{hashlib.md5(voice_raw).hexdigest()}|{len(voice_raw)}",
                    f"asset.ys|{hashlib.md5(payload).hexdigest()}|{len(payload)}",
                ],
                assetPendDict={"keep": ["unchanged"]},
            )
            raw = manager._json_bytes(data)
            digest = hashlib.md5(raw).hexdigest()
            filename = f"assethash_307_{build}_{digest}.bytes"
            (folder / filename).write_bytes(raw)
            sources.append(
                dict(
                    id=f"native-{platform}-{digest[:12]}",
                    platform=platform,
                    channel_id=manager.CHANNELS[platform],
                    app_version="307",
                    resource_version=build,
                    version_name=data["versionName"],
                    assethash=filename,
                    sha256=hashlib.sha256(raw).hexdigest(),
                    voice_files=voice_files,
                    provenance="bundled-official",
                )
            )
    (root / "native_manifest_sources.json").write_text(
        json.dumps({"version": 1, "sources": sources}), encoding="utf-8"
    )
    return sources
