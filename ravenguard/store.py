"""Per-group settings. No database: a JSON file kept in memory and mirrored to a private GitHub repo."""
import base64
import copy
import json
import logging
import threading
import time
import urllib.error
import urllib.request

log = logging.getLogger("ravenguard.store")

LOCKS = [
    ("link", "لینک"), ("forward", "فوروارد"), ("mention", "منشن"), ("hashtag", "هشتگ"),
    ("photo", "عکس"), ("video", "ویدیو"), ("voice", "ویس"), ("sticker", "استیکر"),
    ("gif", "گیف"), ("document", "فایل"), ("contact", "مخاطب"), ("location", "مکان"),
    ("command", "دستور"), ("long", "طولانی"), ("mass_mention", "انبوه‌منشن"),
    ("bot_add", "ورود ربات"), ("service", "پیام سرویس"),
    ("phone", "شماره تلفن"), ("emoji", "ایموجی انبوه"), ("foreign", "زبان خارجی"), ("poll", "نظرسنجی"),
]
LOCK_ALIASES = {"ویس و آهنگ": "voice", "آهنگ": "voice", "صدا": "voice", "دستورات": "command", "پیام طولانی": "long",
                "منشن های زیاد": "mass_mention", "منشن‌های زیاد": "mass_mention", "افزودن ربات": "bot_add",
                "ربات": "bot_add", "سرویس": "service", "پیام های سرویس": "service", "پیام‌های سرویس": "service",
                "تصویر": "photo", "فیلم": "video", "پیوند": "link"}
LOCK_KEYS = [k for k, _ in LOCKS]
LOCK_LABEL = dict(LOCKS)

STAT_KEYS = ("joins", "deleted", "warned", "muted", "banned", "waves", "captcha_pass", "captcha_fail", "raids")

DEFAULTS = {
    "locks": {k: False for k in LOCK_KEYS},
    "max_len": 1500, "max_mentions": 5, "max_emoji": 10,
    "warn_on_lock": False, "max_warns": 3, "warn_action": "mute", "mute_minutes": 60,
    "flood": False, "flood_count": 6, "flood_secs": 5, "flood_mute": 10,
    "wave": True,
    "newbie": True, "newbie_minutes": 10,
    "captcha": False, "captcha_secs": 120, "captcha_mode": "button", "profile": False,
    "link_allow": [], "replies": [], "schedules": [],
    "raid": True, "raid_joins": 15, "raid_secs": 60,
    "welcome": False, "welcome_text": "سلام {name} 👋 به {group} خوش اومدی!", "rules": "",
    "filters": [], "force_channel": "", "log_chat": 0,
    "night": False, "night_start": "23:30", "night_end": "07:30", "night_active": False, "tz_min": 210,
    "trusted": [], "saved_perms": None, "lockdown": False,
    "stats": {k: 0 for k in STAT_KEYS},
}

NUM_LIMITS = {
    "max_warns": (1, 10), "mute_minutes": (1, 10080), "flood_count": (3, 20), "flood_secs": (2, 30),
    "flood_mute": (1, 1440), "newbie_minutes": (1, 1440), "captcha_secs": (30, 600),
    "raid_joins": (5, 200), "raid_secs": (10, 600), "max_len": (200, 4000), "max_mentions": (2, 30),
    "max_emoji": (3, 50),
}
BOOL_KEYS = ("warn_on_lock", "flood", "wave", "newbie", "captcha", "raid", "welcome", "night", "profile")
MAX_REPLIES = 50
MAX_SCHEDULES = 10
MAX_LINK_ALLOW = 50
CAPTCHA_MODES = ("button", "math", "emoji")
MAX_FILTERS = 500
MAX_TRUSTED = 2000


def merged(saved):
    d = copy.deepcopy(DEFAULTS)
    for k, v in (saved or {}).items():
        if k in ("locks", "stats") and isinstance(v, dict):
            d[k].update(v)
        elif k in d:
            d[k] = v
    return d


class GitHubBackend:
    API = "https://api.github.com"

    def __init__(self, token, repo, path="settings.json", timeout=20):
        self.token, self.repo, self.path, self.timeout = token, repo, path, timeout

    def _request(self, method, body=None):
        url = f"{self.API}/repos/{self.repo}/contents/{self.path}"
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json",
            "User-Agent": "ravenguard", "X-GitHub-Api-Version": "2022-11-28"})
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            return json.load(resp)

    def read(self):
        try:
            info = self._request("GET")
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return {}, None
            raise
        raw = info.get("content") or ""
        if info.get("encoding") != "base64" or not raw:
            raise ValueError("unexpected GitHub contents response")
        return json.loads(base64.b64decode(raw).decode()), info["sha"]

    def write(self, data, sha):
        body = {"message": "update settings", "content": base64.b64encode(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()).decode()}
        if sha:
            body["sha"] = sha
        return self._request("PUT", body)["content"]["sha"]


class Store:
    def __init__(self, backend=None, clock=time.time):
        self.backend, self.clock = backend, clock
        self._chats, self._sha = {}, None
        self._lock = threading.RLock()
        self._dirty = False
        self.loaded = backend is None  # memory-only mode needs no load
        self._next_try = 0

    def ensure_loaded(self):
        if self.loaded:
            return True
        now = self.clock()
        with self._lock:
            if self.loaded:
                return True
            if now < self._next_try:
                return False
            self._next_try = now + 20
            try:
                data, sha = self.backend.read()
            except Exception as exc:
                log.error("settings load failed (%s); will retry, nothing will be overwritten", type(exc).__name__)
                return False
            for k, v in (data.get("chats") or {}).items():
                self._chats[k] = merged(v)
            self._sha, self.loaded = sha, True
            log.info("loaded settings for %d chats", len(self._chats))
            return True

    def get(self, chat_id):
        key = str(chat_id)
        with self._lock:
            s = self._chats.get(key)
            if s is None:
                s = self._chats[key] = merged({})
            return s

    def chat_ids(self):
        with self._lock:
            return [int(k) for k in self._chats]

    def touch(self):
        self._dirty = True

    def flush(self, force=False):
        if not self.backend or not self.loaded or not (self._dirty or force):
            return False
        with self._lock:
            snapshot = {"v": 2, "chats": copy.deepcopy(self._chats)}
            self._dirty = False
            sha = self._sha
        for attempt in range(2):
            try:
                new_sha = self.backend.write(snapshot, sha)
                with self._lock:
                    self._sha = new_sha
                return True
            except urllib.error.HTTPError as exc:
                if exc.code in (409, 422) and attempt == 0:
                    try:
                        _, sha = self.backend.read()
                        continue
                    except Exception:
                        pass
                log.error("settings save failed: HTTP %s", exc.code)
                break
            except Exception as exc:
                log.error("settings save failed: %s", type(exc).__name__)
                break
        self._dirty = True
        return False
