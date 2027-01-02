"""Platform detection for client login and HTTP requests."""

# GameToSDK: 0 Android, 1 iOS (IDFA/iOS-currency branch), 4 PC payment branch.
PLATFORM_TYPES = {"0": "android", "1": "ios", "4": "pc"}
# Only an unambiguous SDK channel may supply a missing platform. Channel 7
# is shared by Android official and iOS; game platform_type remains authoritative.
CHANNELS = {"9": "pc"}


def platform_from_login(data):
    if not isinstance(data, dict):
        return None
    kind = str(data.get("platform_type", "")).lower()
    if kind in ("pc", "android", "ios"):
        return kind
    return PLATFORM_TYPES.get(kind) or CHANNELS.get(str(data.get("channel_id", "")))


def http_platform(request, *, default="pc"):
    body = request.get_json(silent=True) if request.is_json else {}
    body = body if isinstance(body, dict) else {}
    named = str(
        request.args.get("platformType")
        or request.form.get("platformType")
        or body.get("platformType")
        or ""
    ).lower()
    if named in ("pc", "android", "ios"):
        return named
    agent = request.headers.get("User-Agent", "").lower()
    if any(
        value in agent for value in ("iphone", "ipad", "darwin", "ios", "cfnetwork")
    ):
        return "ios"
    if "android" in agent or "okhttp" in agent:
        return "android"
    if "windows" in agent:
        return "pc"
    return CHANNELS.get(
        str(
            request.args.get("channelId")
            or request.form.get("channelId")
            or body.get("channelId")
            or ""
        ),
        default,
    )
