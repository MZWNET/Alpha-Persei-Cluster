import hashlib
import os
import re
import tempfile
from pathlib import Path

import server

ALLOWED_PREFIXES = ("/dorm_cover/", "/oath_photo/", "/mock_oss/", "/skzy-dorm/")
MAX_PHOTO_BYTES = 10 * 1024 * 1024


def uploads_root() -> Path:
    return Path(server.STATE_ROOT) / "uploads"


def detect_image_format(data: bytes) -> tuple[str, str]:
    if 1 <= len(data) <= MAX_PHOTO_BYTES:
        if data.startswith(b"\x89PNG\r\n\x1a\n"):
            return "image/png", ".png"
        if data.startswith(b"\xff\xd8\xff"):
            return "image/jpeg", ".jpg"
        if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            return "image/webp", ".webp"
    raise ValueError("Unsupported or invalid image payload")


def normalize_photo_key(request_path: str) -> tuple[str, Path]:
    path = request_path if request_path.startswith("/") else f"/{request_path}"
    prefix = next((item for item in ALLOWED_PREFIXES if path.startswith(item)), None)
    if prefix is None:
        prefix = "/dorm_cover/"
        relative = path[1:]
    else:
        relative = path[len(prefix) :]
    parts = relative.split("/")
    if (
        not relative
        or len(parts) > 4
        or any(not part or part.startswith(".") for part in parts)
        or not re.fullmatch(r"[A-Za-z0-9._/-]+", relative)
    ):
        raise ValueError("Invalid photo path")

    root = uploads_root()
    target = root / prefix.strip("/") / relative
    root_real = root.resolve()
    target_real = target.resolve()
    if os.path.commonpath((root_real, target_real)) != str(root_real):
        raise ValueError("Invalid photo path")
    current = root
    for part in (prefix.strip("/"), *parts):
        if current.is_symlink():
            raise ValueError("Invalid photo path")
        current = current / part
    if current.is_symlink():
        raise ValueError("Invalid photo path")
    return prefix + relative, target


def store_photo(request_path: str, raw_body: bytes) -> tuple[str, str]:
    _, ext = detect_image_format(raw_body)
    md5_hex = hashlib.md5(raw_body).hexdigest()
    if request_path.endswith("/") or not request_path:
        request_path += f"{md5_hex}{ext}"
    url_path, fs_path = normalize_photo_key(request_path)
    fs_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=fs_path.parent, delete=False) as temp:
            temp_path = temp.name
            temp.write(raw_body)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp_path, fs_path)
    finally:
        if temp_path is not None and os.path.exists(temp_path):
            os.unlink(temp_path)
    return url_path, md5_hex


def load_photo(request_path: str) -> tuple[bytes, str, str] | None:
    if not request_path.startswith(ALLOWED_PREFIXES):
        return None
    try:
        _, fs_path = normalize_photo_key(request_path)
        if not fs_path.is_file() or fs_path.is_symlink():
            return None
        data = fs_path.read_bytes()
        mime, _ = detect_image_format(data)
    except ValueError:
        return None
    return data, mime, hashlib.md5(data).hexdigest()
