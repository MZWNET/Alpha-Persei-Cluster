from __future__ import annotations

import json
import os
import threading
from collections.abc import Iterable

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_WORLDBOOK_PATH = os.path.join(BASE_DIR, "data", "ai_worldbook.json")
DEFAULT_PERSONAS_DIR = os.path.join(BASE_DIR, "data", "ai_personas")
DEFAULT_ROSTER_PATH = os.path.join(BASE_DIR, "data", "ai_characters_roster.json")
DEFAULT_HEROES_PATH = os.path.join(
    BASE_DIR, "..", "heroes", "data", "heroes_catalog.json"
)
DEFAULT_BIRTHDAYS_PATH = os.path.join(BASE_DIR, "data", "ai_hero_birthdays.json")

_IGNORED_META_TAGS = {"", "同服", "无", "未知", "深空之眼"}

_cache_lock = threading.Lock()
_worldbook_cache: dict[str, dict] = {}
_roster_cache: dict[str, dict[int, dict]] = {}
_hero_race_cache: dict[int, str] | None = None
_org_cache: dict[int, str] | None = None


def _load_json(path: str):
    with open(path, encoding="utf-8") as stream:
        return json.load(stream)


def load_worldbook(worldbook_path: str | None = DEFAULT_WORLDBOOK_PATH) -> dict:
    if not worldbook_path:
        return {}
    key = os.path.abspath(worldbook_path)
    with _cache_lock:
        cached = _worldbook_cache.get(key)
        if cached is not None:
            return cached
        data = _load_json(key)
        _worldbook_cache[key] = data
        return data


def _load_roster_map(roster_path: str = DEFAULT_ROSTER_PATH) -> dict[int, dict]:
    key = os.path.abspath(roster_path)
    with _cache_lock:
        cached = _roster_cache.get(key)
        if cached is not None:
            return cached
        rows = _load_json(key)
        mapping = {int(row["char_id"]): row for row in rows}
        _roster_cache[key] = mapping
        return mapping


def _load_hero_races() -> dict[int, str]:
    global _hero_race_cache
    with _cache_lock:
        if _hero_race_cache is not None:
            return _hero_race_cache
        rows = _load_json(DEFAULT_HEROES_PATH)
        mapping: dict[int, str] = {}
        for row in rows:
            race = (row.get("race_name") or "").strip()
            if race:
                mapping[int(row["id"])] = race
        _hero_race_cache = mapping
        return mapping


def _load_hero_orgs() -> dict[int, str]:
    global _org_cache
    with _cache_lock:
        if _org_cache is not None:
            return _org_cache
        data = _load_json(DEFAULT_BIRTHDAYS_PATH)
        mapping: dict[int, str] = {}
        for info in data.values():
            org = (info.get("organization") or "").strip()
            if not org or org in _IGNORED_META_TAGS:
                continue
            for hid in info.get("hero_ids") or []:
                mapping[int(hid)] = org
        _org_cache = mapping
        return mapping


def render_persona_card(card: dict, char_name: str) -> str:
    parts = [f"你是《深空之眼》的修正者【{char_name}】。"]
    identity = (card.get("identity") or "").strip()
    if identity:
        parts.append(f"【身份】{identity}")
    personality = (card.get("personality") or "").strip()
    relationship = (card.get("relationship") or "").strip()
    pr_text = " ".join(x for x in (personality, relationship) if x)
    if pr_text:
        parts.append(f"【性格与关系】{pr_text}")
    speech = (card.get("speech_style") or "").strip()
    if speech:
        parts.append(f"【说话习惯】{speech}")
    examples = [item.strip() for item in (card.get("examples") or []) if item.strip()]
    if examples:
        parts.append("【口吻示例】\n" + "\n".join(examples))
    return "\n".join(parts)


def load_persona_card(
    char_id: int, personas_dir: str = DEFAULT_PERSONAS_DIR
) -> dict | None:
    path = os.path.join(personas_dir, f"{char_id}.json")
    if not os.path.isfile(path):
        return None
    return _load_json(path)


def load_reviewed_personas(
    personas_dir: str = DEFAULT_PERSONAS_DIR,
    roster_path: str = DEFAULT_ROSTER_PATH,
) -> dict[int, dict]:
    roster = _load_roster_map(roster_path)
    result: dict[int, dict] = {}
    for name in sorted(os.listdir(personas_dir)):
        if not name.endswith(".json"):
            continue
        stem = os.path.splitext(name)[0]
        if not stem.isdigit():
            continue
        data = _load_json(os.path.join(personas_dir, name))
        if data.get("reviewed") is not True:
            continue
        cid = int(data["char_id"])
        if cid != int(stem) or cid not in roster:
            continue
        if data.get("char_name") != roster[cid].get("char_name"):
            continue
        prompt = (data.get("system_prompt") or "").strip()
        if not prompt:
            continue
        result[cid] = data
    return result


def collect_character_tags(
    char_info: dict | None = None,
    worldbook_tags: Iterable[str] | None = None,
    personas_dir: str = DEFAULT_PERSONAS_DIR,
) -> set[str]:
    tags: set[str] = set()
    for token in worldbook_tags or ():
        text = token.strip()
        if text and text not in _IGNORED_META_TAGS:
            tags.add(text)

    if char_info is None:
        return tags

    for field in ("worldbook_tags", "tags"):
        for token in char_info.get(field) or ():
            text = token.strip()
            if text and text not in _IGNORED_META_TAGS:
                tags.add(text)

    for field in ("ip_location", "location", "organization", "race_name"):
        text = str(char_info.get(field) or "").strip()
        if text and text not in _IGNORED_META_TAGS:
            tags.add(text)

    char_id = char_info.get("char_id")
    if char_id is not None:
        card = load_persona_card(char_id, personas_dir=personas_dir)
        if card:
            for token in card.get("worldbook_tags") or ():
                text = token.strip()
                if text and text not in _IGNORED_META_TAGS:
                    tags.add(text)

    hero_races = _load_hero_races()
    hero_orgs = _load_hero_orgs()
    raw_hids = str(char_info.get("hero_ids") or "")
    for token in raw_hids.split(","):
        token = token.strip()
        if not token.isdigit():
            continue
        hid = int(token)
        if hid in hero_races:
            tags.add(hero_races[hid])
        if hid in hero_orgs:
            for part in hero_orgs[hid].split("/"):
                part = part.strip()
                if part and part not in _IGNORED_META_TAGS:
                    tags.add(part)

    return tags


def match_worldbook(
    char_info: dict | None = None,
    history: Iterable[dict] | None = None,
    current_text: str | None = None,
    extra_texts: Iterable[str] | None = None,
    scope: str = "chat",
    worldbook_tags: Iterable[str] | None = None,
    worldbook_path: str | None = DEFAULT_WORLDBOOK_PATH,
    personas_dir: str = DEFAULT_PERSONAS_DIR,
    max_entries: int | None = None,
    max_chars: int | None = None,
) -> dict:
    data = load_worldbook(worldbook_path)
    entries = data.get("entries")
    if not entries:
        return {
            "lines": [],
            "hits": [],
            "version": int(data.get("version", 0) or 0),
        }

    defaults = data.get("defaults", {})
    scan_limit = max(0, int(defaults.get("scan_messages", 4) or 4))
    entry_limit = int(
        max_entries
        if max_entries is not None
        else defaults.get(f"{scope}_max_entries", defaults.get("chat_max_entries", 4))
        or 4
    )
    char_limit = int(
        max_chars
        if max_chars is not None
        else defaults.get(f"{scope}_max_chars", defaults.get("chat_max_chars", 450))
        or 450
    )
    entry_limit = max(0, entry_limit)
    char_limit = max(0, char_limit)

    char_tags = collect_character_tags(
        char_info, worldbook_tags=worldbook_tags, personas_dir=personas_dir
    )

    scan_parts: list[str] = []
    if history and scan_limit > 0:
        valid_hist = [
            str(item.get("content") or "")
            for item in history
            if item.get("role") in ("user", "assistant") and item.get("content")
        ]
        scan_parts.extend(valid_hist[-scan_limit:])
    if current_text:
        scan_parts.append(current_text)
    for text in extra_texts or ():
        if text:
            scan_parts.append(text)
    scan_blob = "\n".join(scan_parts).lower()

    candidates = []
    for idx, entry in enumerate(entries):
        if not entry.get("enabled", True):
            continue
        scopes = entry.get("scopes") or ["chat"]
        if scope not in scopes:
            continue
        content = (entry.get("content") or "").strip()
        if not content:
            continue

        mode = (entry.get("mode") or "keyword").strip().lower()
        entry_tags = {t.strip() for t in (entry.get("tags") or []) if t.strip()}
        entry_keys = [k.strip() for k in (entry.get("keys") or []) if k.strip()]

        reason = None
        if mode == "constant":
            reason = "constant"
        elif mode == "tag":
            if char_tags & entry_tags:
                reason = "tag"
            elif scan_blob and any(k.lower() in scan_blob for k in entry_keys):
                reason = "keyword"
        elif (
            mode == "keyword"
            and scan_blob
            and any(k.lower() in scan_blob for k in entry_keys)
        ):
            reason = "keyword"

        if reason is None:
            continue

        priority = int(entry.get("priority", 0) or 0)
        candidates.append((priority, -idx, entry, reason, content))

    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)

    lines: list[str] = []
    hits: list[dict] = []
    used_chars = 0
    for _, _, entry, reason, content in candidates:
        if len(lines) >= entry_limit or char_limit == 0:
            break
        if lines and used_chars + len(content) > char_limit:
            continue
        if not lines and char_limit > 0 and len(content) > char_limit:
            continue
        lines.append(content)
        used_chars += len(content)
        hits.append(
            {
                "id": entry.get("id") or "",
                "name": entry.get("name") or "",
                "reason": reason,
            }
        )

    return {
        "lines": lines,
        "hits": hits,
        "version": int(data.get("version", 0) or 0),
    }
