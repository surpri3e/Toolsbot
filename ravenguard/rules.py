"""Pure message-inspection helpers (no Telegram calls, no state)."""
import hashlib
import re

_ZERO_WIDTH = dict.fromkeys(
    [0x200B, 0x200C, 0x200D, 0x200E, 0x200F, 0x2060, 0xFEFF, 0x0640]
    + list(range(0x202A, 0x202F)) + list(range(0x2066, 0x206A)) + list(range(0x064B, 0x0660)), None)
_MAP = {ord("ي"): "ی", ord("ك"): "ک", ord("ە"): "ه", ord("ۀ"): "ه", ord("ة"): "ه"}
for i, d in enumerate("۰۱۲۳۴۵۶۷۸۹"):
    _MAP[ord(d)] = str(i)
for i, d in enumerate("٠١٢٣٤٥٦٧٨٩"):
    _MAP[ord(d)] = str(i)
_TABLE = {**_MAP, **_ZERO_WIDTH}

_TLDS = ("com|net|org|ir|me|io|info|xyz|top|ru|co|link|site|online|app|cc|tk|ml|ga|cf|gq|shop|club|vip|live|"
         "bet|win|store|pro|biz|cloud|ink|fun|today|icu|buzz|click|world|page|dev|tv|ly|gl|gg|to|so|ws")
LINK_RE = re.compile(
    r"(?:https?://|www\.|t\.me/|telegram\.(?:me|dog)/|tg://|\b[a-z0-9][a-z0-9-]{1,62}\.(?:" + _TLDS + r")(?:/|\b))",
    re.IGNORECASE)

SERVICE_KEYS = (
    "new_chat_members", "left_chat_member", "new_chat_title", "new_chat_photo", "delete_chat_photo",
    "group_chat_created", "supergroup_chat_created", "channel_chat_created", "message_auto_delete_timer_changed",
    "pinned_message", "migrate_to_chat_id", "migrate_from_chat_id", "video_chat_scheduled", "video_chat_started",
    "video_chat_ended", "video_chat_participants_invited", "forum_topic_created", "forum_topic_closed",
    "forum_topic_reopened", "forum_topic_edited", "general_forum_topic_hidden", "general_forum_topic_unhidden",
    "boost_added", "chat_background_set", "users_shared", "chat_shared")


def normalize(text):
    """Casefold, unify Arabic/Persian letter variants and digits, strip invisible and decorative characters."""
    if not text:
        return ""
    t = text.casefold().translate(_TABLE)
    return " ".join(t.split())


def fingerprint(text, min_len=15):
    """Stable hash of the letters/digits of a message, or None if it is too short to be a copy-paste spam."""
    n = re.sub(r"[\W_]+", "", normalize(text))
    if len(n) < min_len:
        return None
    return hashlib.blake2b(n.encode(), digest_size=8).hexdigest()


def entities(msg):
    return (msg.get("entities") or []) + (msg.get("caption_entities") or [])


def has_link(msg, norm_text):
    for e in entities(msg):
        if e.get("type") in ("url", "text_link"):
            return True
    return bool(LINK_RE.search(norm_text))


def count_mentions(msg):
    return sum(1 for e in entities(msg) if e.get("type") in ("mention", "text_mention"))


def has_entity(msg, kind):
    return any(e.get("type") == kind for e in entities(msg))


def is_forward(msg):
    return bool(msg.get("forward_origin") or msg.get("forward_date") or msg.get("forward_from")
                or msg.get("forward_from_chat") or msg.get("forward_sender_name"))


def media_kinds(msg):
    kinds = set()
    if msg.get("photo"):
        kinds.add("photo")
    if msg.get("video") or msg.get("video_note"):
        kinds.add("video")
    if msg.get("voice") or msg.get("audio"):
        kinds.add("voice")
    if msg.get("sticker"):
        kinds.add("sticker")
    if msg.get("animation"):
        kinds.add("gif")
    elif msg.get("document"):
        kinds.add("document")
    if msg.get("contact"):
        kinds.add("contact")
    if msg.get("location") or msg.get("venue"):
        kinds.add("location")
    if msg.get("poll"):
        kinds.add("poll")
    return kinds


def is_service(msg):
    return any(k in msg for k in SERVICE_KEYS)


def matches_filter(norm_text, norm_words):
    for w in norm_words:
        if w and w in norm_text:
            return w
    return None


def parse_hhmm(value):
    m = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*", value or "")
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    if h > 23 or mi > 59:
        return None
    return h * 60 + mi


def in_window(now_min, start_min, end_min):
    """True if now is inside [start, end), supporting windows that wrap past midnight."""
    if start_min == end_min:
        return False
    if start_min < end_min:
        return start_min <= now_min < end_min
    return now_min >= start_min or now_min < end_min


# ---------------------------------------------------------------- smart checks
_PHONE = re.compile(r"(?<!\d)(?:\+?98|0)?9\d{9}(?!\d)|(?<!\d)\+\d{10,14}(?!\d)")
_FOREIGN = re.compile("[\u0400-\u04ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")
_TOKEN = re.compile(r"[^\s<>()\[\]«»،؛]+")


def has_phone(norm_text):
    """An Iranian mobile number or an international +number, even when written with spaces or dashes."""
    return bool(_PHONE.search(re.sub(r"(?<=\d)[\s\-.]+(?=\d)", "", norm_text)))


def has_foreign(text):
    """Three or more Cyrillic / Chinese / Japanese / Korean / Thai / Devanagari letters (typical spam scripts)."""
    return len(_FOREIGN.findall(text or "")) >= 3


def count_emoji(msg, text):
    n = sum(1 for e in entities(msg) if e.get("type") == "custom_emoji")
    for ch in text or "":
        o = ord(ch)
        if 0x1F3FB <= o <= 0x1F3FF:  # skin-tone modifiers are not separate emoji
            continue
        if 0x1F000 <= o <= 0x1FAFF or 0x2600 <= o <= 0x27BF or 0x2B00 <= o <= 0x2BFF:
            n += 1
    return n


def site_key(raw):
    """Reduce a link or domain to 'example.com' or 't.me/name' so it can be compared with the allow-list."""
    t = (raw or "").strip().casefold()
    t = re.sub(r"^[a-z][a-z0-9+.-]*://", "", t).lstrip("@")
    t = t.split("?", 1)[0].split("#", 1)[0]
    if t.startswith("www."):
        t = t[4:]
    host, _, path = t.partition("/")
    if host in ("t.me", "telegram.me", "telegram.dog"):
        first = path.split("/", 1)[0].lstrip("+")
        return "t.me/" + first if first else "t.me"
    return host


def link_keys(msg, norm_text):
    keys = set()
    for e in entities(msg):
        if e.get("type") == "text_link" and e.get("url"):
            keys.add(site_key(e["url"]))
    for tok in _TOKEN.findall(norm_text):
        if LINK_RE.search(tok):
            keys.add(site_key(tok.rstrip(".,!?:;")))
    return keys


def link_allowed(key, allowed):
    for a in allowed:
        a = site_key("t.me/" + a.strip()[1:] if a.strip().startswith("@") else a)
        if key == a or (not a.startswith("t.me") and key.endswith("." + a)):
            return True
    return False


def all_links_allowed(msg, norm_text, allowed):
    """True when the message has links and every one of them is on the allow-list."""
    keys = link_keys(msg, norm_text)
    return bool(keys) and all(link_allowed(k, allowed) for k in keys)
