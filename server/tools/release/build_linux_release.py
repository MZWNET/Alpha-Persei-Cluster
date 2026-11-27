"""Build a Python-source core ZIP with Linux launch and dependency files."""

import server.tools.release.build_release_package as backend


def main():
    backend.build_frontend()
    for name in (
        "admin/linux/manager.py",
        "admin/linux/nginx.py",
        "network/http/streaming.py",
        "admin/access.py",
    ):
        path = backend.V5_SERVER / name
        if not path.is_file() or not path.stat().st_size:
            raise FileNotFoundError(f"Missing Linux runtime file: {name}")
    server_script = backend.PROJECT_ROOT / "scripts" / "server.sh"
    if not server_script.is_file() or not server_script.stat().st_size:
        raise FileNotFoundError("Missing Linux runtime file: scripts/server.sh")
    if b"\r" in server_script.read_bytes():
        raise ValueError("scripts/server.sh must use LF line endings")
    for name in ("pyproject.toml", "uv.lock"):
        path = backend.PROJECT_ROOT / name
        if not path.is_file() or not path.stat().st_size:
            raise FileNotFoundError(f"Missing project root file: {name}")
    docs_linux = backend.PROJECT_ROOT / "docs" / "linux.md"
    if not docs_linux.is_file() or not docs_linux.stat().st_size:
        raise FileNotFoundError("Missing Linux runtime file: docs/linux.md")
    backend.build_release_package(
        "AetherGazer_Server_v5.0.5_Linux_Core.zip", unix_metadata=True
    )


if __name__ == "__main__":
    main()
