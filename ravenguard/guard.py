"""RavenGuard core: event handling and moderation actions."""
import hashlib
import hmac
import html
import logging
import os
import random
import threading
import time
from collections import deque

from . import panel, podcast, rules
from .store import (BOOL_KEYS, CAPTCHA_MODES, LOCK_ALIASES, LOCK_KEYS, LOCK_LABEL, MAX_FILTERS, MAX_LINK_ALLOW,
                    MAX_REPLIES, MAX_SCHEDULES, MAX_TRUSTED, NUM_LIMITS)
from .tg import TGError
from .util import TTLCache

log = logging.getLogger("ravenguard.guard")

_PERM_KEYS = ("can_send_messages", "can_send_audios", "can_send_documents", "can_send_photos", "can_send_videos",
              "can_send_video_notes", "can_send_voice_notes", "can_send_polls", "can_send_other_messages",
              "can_add_web_page_previews")
NO_PERMS = {k: False for k in _PERM_KEYS + ("can_change_info", "can_invite_users", "can_pin_messages", "can_manage_topics")}
FULL_PERMS = {**{k: True for k in _PERM_KEYS}, "can_change_info": False, "can_invite_users": True,
              "can_pin_messages": False, "can_manage_topics": False}

GROUP_TYPES = ("group", "supergroup")
PRESETS = {  # level -> (locks on, settings, captcha mode)
    "low": ((), {"wave": True, "raid": True, "flood": False, "captcha": False, "newbie": False, "profile": False,
                 "warn_on_lock": False}, "button"),
    "mid": (("bot_add", "phone", "foreign"), {"wave": True, "raid": True, "flood": True, "captcha": True, "newbie": True,
                                              "profile": False, "warn_on_lock": False}, "button"),
    "high": (("link", "forward", "bot_add", "phone", "foreign", "service", "emoji"),
             {"wave": True, "raid": True, "flood": True, "captcha": True, "newbie": True, "profile": True,
              "warn_on_lock": True}, "math"),
}
EMOJI = (("🐱", "گربه"), ("🐶", "سگ"), ("🍎", "سیب"), ("🚗", "ماشین"), ("⚽", "توپ"), ("🌙", "ماه"), ("🔥", "آتش"),
         ("⭐", "ستاره"), ("🎈", "بادکنک"), ("🍕", "پیتزا"), ("🌹", "گل"), ("🎁", "هدیه"))
ANON_ADMIN_BOT, TG_SERVICE = 1087968824, 777000
CMDS = (
    ("پنل", "panel"), ("پنل مدیریت", "panel"), ("مدیریت گروه", "panel"),
    ("راهنما", "help"), ("کمک", "help"),
    ("مدیریت", "user"), ("کاربر", "user"), ("اطلاعات", "info"),
    ("اخطار", "warn"), ("حذف اخطار", "unwarn"), ("بخشش", "unwarn"),
    ("سکوت", "mute"), ("رفع سکوت", "unmute"), ("آزاد", "unmute"),
    ("بن", "ban"), ("رفع بن", "unban"), ("اخراج", "kick"),
    ("حذف", "del"), ("پاکسازی", "purge"),
    ("قفل گروه", "lockdown"), ("بازکردن گروه", "unlockdown"), ("باز کردن گروه", "unlockdown"),
    ("قفل", "lock"), ("بازکردن", "unlock"), ("باز کردن", "unlock"), ("باز", "unlock"),
    ("افزودن فیلتر", "filter"), ("حذف فیلتر", "unfilter"), ("فیلترها", "filters"),
    ("تنظیم خوشامد", "setwelcome"), ("تنظیم قوانین", "setrules"), ("قوانین", "rules"),
    ("تنظیم کانال", "setchannel"), ("تنظیم لاگ", "setlog"),
    ("حالت شب", "night"), ("ضدحمله", "raid"), ("سقف اخطار", "setwarn"),
    ("اعتماد", "trust"), ("حذف اعتماد", "untrust"),
    ("آمار", "stats"), ("شناسه", "id"), ("آیدی", "id"), ("گزارش", "report"),
    ("افزودن پاسخ", "addreply"), ("حذف پاسخ", "delreply"), ("پاسخ‌ها", "replies"),
    ("افزودن زمانبندی", "addsched"), ("حذف زمانبندی", "delsched"), ("زمانبندی‌ها", "scheds"),
    ("لینک مجاز", "allowlink"), ("حذف لینک مجاز", "unallowlink"), ("لینک‌های مجاز", "allowlinks"),
    ("حالت کپچا", "captchamode"), ("سطح امنیت", "preset"),
)
_PHRASES = sorted(((tuple(rules.normalize(p).split()), k) for p, k in CMDS), key=lambda x: -len(x[0]))
TARGET = {"warn", "unwarn", "mute", "unmute", "ban", "unban", "kick", "del", "purge", "trust", "untrust", "user",
          "info", "report"}  # Persian triggers need a reply
NOARG = {"unwarn", "unmute", "ban", "unban", "kick", "del", "purge", "trust", "untrust", "user", "info"}
EXACT = {"panel", "help", "stats", "id", "rules", "filters", "lockdown", "unlockdown", "replies", "scheds", "allowlinks"}
PUBLIC_CMDS = {"report", "rules", "help", "id", "start"}
MENU_OF = {
    "warn_on_lock": "warn", "max_warns": "warn", "mute_minutes": "warn", "warn_action": "warn",
    "flood": "flood", "flood_count": "flood", "flood_secs": "flood", "flood_mute": "flood", "wave": "flood",
    "newbie": "new", "newbie_minutes": "new", "captcha": "new", "captcha_secs": "new", "raid": "new",
    "raid_joins": "new", "raid_secs": "new", "welcome": "welcome", "night": "night",
    "max_len": "locks", "max_mentions": "locks", "profile": "smart", "max_emoji": "smart", "captcha_mode": "smart",
}


def mention(u):
    name = ((u.get("first_name") or "") + (" " + u["last_name"] if u.get("last_name") else "")).strip()
    return f'<a href="tg://user?id={u["id"]}">{html.escape(name or str(u["id"]))}</a>'


def ctl(kind, uid):
    """One-tap undo button shown under a punishment."""
    label, act, style = {"warn": ("↩️ لغو اخطار", "uw", None), "mute": ("🔊 رفع سکوت", "um", "success"),
                         "ban": ("♻️ رفع بن", "ub", "success")}[kind]
    return {"inline_keyboard": [[panel.btn(label, f"u:{act}:{uid}:0", style)]]}


class Guard:
    def __init__(self, tg, store, scheduler, clock=time.time, secret=b"ravenguard"):
        self.tg, self.store, self.sched, self.clock = tg, store, scheduler, clock
        self.secret = secret if isinstance(secret, bytes) else secret.encode()
        self.me_id, self.username = 0, ""
        self._stripes = [threading.RLock() for _ in range(64)]
        self.admins = TTLCache(5000, 120, clock)
        self.defaults = TTLCache(5000, 600, clock)
        self.tries = TTLCache(100000, 900, clock)
        self.reply_at = TTLCache(100000, 30, clock)
        self.members = TTLCache(300000, 300, clock)
        self.flood = TTLCache(300000, 60, clock)
        self.fp = TTLCache(50000, 60, clock)
        self.bad_fp = TTLCache(50000, 300, clock)
        self.joins = TTLCache(5000, 600, clock)
        self.recent_join = TTLCache(200000, 20, clock)
        self.newbies = TTLCache(400000, 3600, clock)
        self.warns = TTLCache(300000, 7 * 86400, clock)
        self.pending = TTLCache(100000, 900, clock)
        self.notice_at = TTLCache(5000, 5, clock)
        self.welcome_at = TTLCache(5000, 5, clock)
        self.fj_notice = TTLCache(100000, 30, clock)
        self.night_fail = TTLCache(5000, 600, clock)
        self.raid_until = {}
        self._norm = {}
        self.notice_gap = 2.0

    # ---------------------------------------------------------------- lifecycle
    games_url = os.getenv("MINIAPP_URL", "https://ravenguard-games.onrender.com")

    def start(self):
        me = self.tg.call("getMe")
        self.me_id, self.username = me["id"], me.get("username", "")
        if self.games_url:
            # the round "play" button next to the message box in the bot's private chat
            self._try("setChatMenuButton", menu_button={"type": "web_app", "text": "🎮 بازی", "web_app": {"url": self.games_url}})
        return me

    def sweep(self):
        for c in (self.admins, self.members, self.flood, self.fp, self.bad_fp, self.joins, self.recent_join,
                  self.newbies, self.warns, self.pending, self.notice_at, self.welcome_at, self.fj_notice, self.defaults, self.tries,
                  self.reply_at):
            c.purge()

    # ---------------------------------------------------------------- dispatch
    def handle_update(self, u):
        try:
            if "message" in u:
                self._locked(u["message"]["chat"], self.on_message, u["message"], False)
            elif "edited_message" in u:
                self._locked(u["edited_message"]["chat"], self.on_message, u["edited_message"], True)
            elif "callback_query" in u:
                cq = u["callback_query"]
                self._locked((cq.get("message") or {}).get("chat") or {}, self.on_callback, cq)
            elif "chat_member" in u:
                self._locked(u["chat_member"]["chat"], self.on_chat_member, u["chat_member"])
            elif "my_chat_member" in u:
                self.on_my_chat_member(u["my_chat_member"])
        except TGError as exc:
            log.warning("telegram error: %s", exc)
        except Exception:
            log.exception("update failed")

    def _locked(self, chat, fn, *args):
        lock = self._stripes[abs(chat.get("id", 0)) % len(self._stripes)]
        with lock:
            fn(*args)

    def settings(self, cid):
        self.store.ensure_loaded()
        return self.store.get(cid)

    # ---------------------------------------------------------------- helpers
    def stat(self, s, key, n=1):
        s["stats"][key] = s["stats"].get(key, 0) + n

    def is_admin(self, cid, uid):
        ids = self.admins.get(cid)
        if ids is None:
            try:
                res = self.tg.call("getChatAdministrators", chat_id=cid)
            except TGError as exc:
                log.warning("cannot list admins of %s: %s", cid, exc)
                return True  # fail safe: never punish when unsure
            ids = frozenset(a["user"]["id"] for a in res)
            self.admins.set(cid, ids)
        return uid in ids

    def exempt(self, cid, uid, s):
        return uid in s["trusted"] or self.is_admin(cid, uid)

    def _try(self, method, **params):
        try:
            return True, self.tg.call(method, **params)
        except TGError as exc:
            log.info("%s failed: %s", method, exc.description)
            return False, exc.description

    def delete(self, cid, mid, s=None):
        ok, _ = self._try("deleteMessage", chat_id=cid, message_id=mid)
        if ok and s is not None:
            self.stat(s, "deleted")
        return ok

    def delete_many(self, cid, ids, s=None):
        ids = list(ids)
        for i in range(0, len(ids), 100):
            chunk = ids[i:i + 100]
            ok, _ = self._try("deleteMessages", chat_id=cid, message_ids=chunk)
            if not ok:
                for mid in chunk:
                    self._try("deleteMessage", chat_id=cid, message_id=mid)
        if s is not None:
            self.stat(s, "deleted", len(ids))

    def mute(self, cid, uid, minutes, s=None):
        ok, err = self._try("restrictChatMember", chat_id=cid, user_id=uid, permissions=NO_PERMS,
                            until_date=int(self.clock() + minutes * 60))
        if ok and s is not None:
            self.stat(s, "muted")
        return ok, err

    def chat_perms(self, cid):
        """The group's own default permissions (what a normal member may do); used when un-muting."""
        s = self.store.get(cid)
        if s.get("saved_perms"):
            return s["saved_perms"]
        cached = self.defaults.get(cid)
        if cached is not None:
            return cached
        ok, chat = self._try("getChat", chat_id=cid)
        raw = chat.get("permissions") if ok and isinstance(chat, dict) else None
        perms = {k: bool(raw.get(k, False)) for k in NO_PERMS} if isinstance(raw, dict) and raw else None
        self.defaults.set(cid, perms or FULL_PERMS, ttl=600 if perms else 60)
        return perms or FULL_PERMS

    def unmute(self, cid, uid):
        return self._try("restrictChatMember", chat_id=cid, user_id=uid, permissions=self.chat_perms(cid))

    def lock_chat(self, cid, s):
        """Close the whole group, remembering the original permissions so they can be restored exactly."""
        had = s.get("saved_perms") is not None
        if not had:
            s["saved_perms"] = dict(self.chat_perms(cid))
        ok, err = self._try("setChatPermissions", chat_id=cid, permissions=NO_PERMS)
        if ok:
            self.defaults.delete(cid)
            self.store.touch()
        elif not had:
            s["saved_perms"] = None
        return ok, err

    def unlock_chat(self, cid, s):
        saved = s.get("saved_perms")
        if saved is None:
            return True, None  # nothing was locked by us: never overwrite the group's permissions
        ok, err = self._try("setChatPermissions", chat_id=cid, permissions=saved)
        if ok:
            s["saved_perms"] = None
            self.defaults.delete(cid)
            self.store.touch()
        return ok, err

    def ban(self, cid, uid, s=None):
        ok, err = self._try("banChatMember", chat_id=cid, user_id=uid)
        if ok and s is not None:
            self.stat(s, "banned")
        return ok, err

    def kick(self, cid, uid):
        ok, err = self._try("banChatMember", chat_id=cid, user_id=uid)
        if ok:
            self._try("unbanChatMember", chat_id=cid, user_id=uid, only_if_banned=True)
        return ok, err

    def notice(self, cid, text, ttl=15, markup=None, force=False):
        now = self.clock()
        last = self.notice_at.get(cid)
        if not force and last is not None and now - last < self.notice_gap:
            return None
        self.notice_at.set(cid, now)
        ok, m = self._try("sendMessage", chat_id=cid, text=text, parse_mode="HTML", reply_markup=markup,
                          disable_web_page_preview=True)
        if not ok:
            return None
        if ttl:
            self.sched.call_later(ttl, self.delete, cid, m["message_id"])
        return m

    def log_event(self, s, text):
        if s["log_chat"]:
            self._try("sendMessage", chat_id=s["log_chat"], text=text, parse_mode="HTML", disable_web_page_preview=True)

    def warn(self, cid, user, s, reason, force=False):
        key = (cid, user["id"])
        markup = None
        n = (self.warns.get(key) or 0) + 1
        self.stat(s, "warned")
        if n >= s["max_warns"]:
            self.warns.delete(key)
            if s["warn_action"] == "ban":
                ok, err = self.ban(cid, user["id"], s)
                what = "بن شد"
            else:
                ok, err = self.mute(cid, user["id"], s["mute_minutes"], s)
                what = f"{s['mute_minutes']} دقیقه ساکت شد"
            text = (f"⛔️ {mention(user)} به سقف اخطار رسید و {what}." if ok
                    else f"⚠️ {mention(user)} به سقف اخطار رسید ولی ربات دسترسی کافی ندارد.")
            markup = ctl("ban" if s["warn_action"] == "ban" else "mute", user["id"]) if ok else None
            self.log_event(s, f"⛔️ {mention(user)} ({user['id']}) — {what}. دلیل: {html.escape(reason)}")
        else:
            self.warns.set(key, n)
            text = f"⚠️ {mention(user)} اخطار {n}/{s['max_warns']} — {html.escape(reason)}"
            markup = ctl("warn", user["id"])
        self.notice(cid, text, force=force, markup=markup, ttl=60 if markup else 15)
        return n

    # ---------------------------------------------------------------- messages
    def on_message(self, m, edited):
        chat = m["chat"]
        if chat.get("type") == "private":
            return None if edited else self.on_private(m)
        if chat.get("type") not in GROUP_TYPES:
            return None
        cid = chat["id"]
        s = self.settings(cid)
        if m.get("new_chat_members"):
            for member in m["new_chat_members"]:
                self.join(cid, member, m.get("from"), chat.get("title") or "", s)
            if s["locks"]["service"]:
                self.delete(cid, m["message_id"], s)
            return None
        if rules.is_service(m):
            if s["locks"]["service"]:
                self.delete(cid, m["message_id"], s)
            return None
        user = m.get("from") or {}
        uid = user.get("id")
        if uid is None or uid in (TG_SERVICE, ANON_ADMIN_BOT, self.me_id) or user.get("is_bot") and uid == self.me_id:
            return None
        sc = m.get("sender_chat")
        if m.get("is_automatic_forward") or (sc and sc.get("id") == cid):
            return None
        text = m.get("text") or ""
        if not edited and text:
            cmd, arg, strict = self.parse_cmd(text, bool(m.get("reply_to_message")))
            if cmd:
                admin = self.exempt(cid, uid, s)
                if admin or cmd in PUBLIC_CMDS:
                    if self.run_command(cmd, m, s, arg, admin, strict):
                        return None
        if not self.exempt(cid, uid, s) and self.enforce(m, s, user, edited):
            return None
        if not edited and s["replies"]:
            self.auto_reply(m, s, user, rules.normalize(m.get("text") or m.get("caption") or ""))
        return None

    def auto_reply(self, m, s, user, norm):
        if not norm:
            return
        for i, entry in enumerate(s["replies"]):
            kw = rules.normalize(entry["k"])
            if kw and kw in norm and not self.reply_at.get((m["chat"]["id"], i)):
                self.reply_at.set((m["chat"]["id"], i), True)
                text = html.escape(entry["r"]).replace("{name}", mention(user))
                self._try("sendMessage", chat_id=m["chat"]["id"], text=text, parse_mode="HTML",
                          disable_web_page_preview=True,
                          reply_parameters={"message_id": m["message_id"], "allow_sending_without_reply": True})
                return

    def parse_cmd(self, text, is_reply=False):
        """Returns (command, argument, strict). Persian words work without a slash; they are only treated as commands
        when they clearly are (replies for user actions, exact words for the rest), so normal chat is never swallowed."""
        t = text.strip()
        if not t:
            return None, "", False
        if t.startswith("/"):
            first, _, rest = t.partition(" ")
            name, _, bot = first[1:].partition("@")
            if bot and bot.lower() != self.username.lower():
                return None, "", False
            if name.isascii():
                return name.lower(), rest.strip(), True
            t = t[1:]
        words = t.split()
        head = tuple(rules.normalize(w) for w in words[:3])
        for toks, key in _PHRASES:
            if head[:len(toks)] != toks:
                continue
            arg = " ".join(words[len(toks):])
            if key in TARGET and not is_reply:
                return None, "", False
            if (key in NOARG or key in EXACT) and arg:
                return None, "", False
            if key == "mute" and arg and not rules.normalize(arg).split()[0].isdigit():
                return None, "", False
            return key, arg, len(toks) > 1
        return None, "", False

    # ---------------------------------------------------------------- enforcement
    def _filters_norm(self, cid, s):
        cached = self._norm.get(cid)
        if cached is None or cached[0] != s["filters"]:
            cached = (list(s["filters"]), [rules.normalize(w) for w in s["filters"]])
            self._norm[cid] = cached
        return cached[1]

    def is_newbie(self, cid, uid, s):
        joined = self.newbies.get((cid, uid))
        return joined is not None and self.clock() - joined < s["newbie_minutes"] * 60

    def find_violation(self, m, s, user, text, norm):
        cid, L = m["chat"]["id"], s["locks"]
        link = rules.has_link(m, norm)
        fwd = rules.is_forward(m)
        mentions = rules.count_mentions(m)
        if L["link"] and link and not (s["link_allow"] and rules.all_links_allowed(m, norm, s["link_allow"])):
            return "link"
        if L["forward"] and fwd:
            return "forward"
        if L["mention"] and mentions:
            return "mention"
        if L["mass_mention"] and mentions > s["max_mentions"]:
            return "mass_mention"
        if L["hashtag"] and rules.has_entity(m, "hashtag"):
            return "hashtag"
        if L["command"] and rules.has_entity(m, "bot_command"):
            return "command"
        if L["long"] and len(text) > s["max_len"]:
            return "long"
        if L["phone"] and rules.has_phone(norm):
            return "phone"
        if L["foreign"] and rules.has_foreign(text):
            return "foreign"
        if L["emoji"] and rules.count_emoji(m, text) > s["max_emoji"]:
            return "emoji"
        kinds = rules.media_kinds(m)
        for k in kinds:
            if L.get(k):
                return k
        if s["newbie"] and self.is_newbie(cid, user["id"], s) and (link or fwd or kinds - {"sticker"}):
            return "newbie"
        if s["filters"]:
            w = rules.matches_filter(norm, self._filters_norm(cid, s))
            if w:
                return "filter"
        return None

    def enforce(self, m, s, user, edited):
        cid, uid, mid = m["chat"]["id"], user["id"], m["message_id"]
        text = m.get("text") or m.get("caption") or ""
        norm = rules.normalize(text)
        kind = self.find_violation(m, s, user, text, norm)
        if kind:
            self.delete(cid, mid, s)
            if kind == "filter":
                if s["warn_on_lock"]:
                    self.warn(cid, user, s, "کلمه‌ی ممنوع")
                else:
                    self.notice(cid, f"🚫 {mention(user)}، پیام شما شامل کلمه‌ی ممنوع بود.")
            elif s["warn_on_lock"]:
                self.warn(cid, user, s, f"قفل {LOCK_LABEL.get(kind, 'تازه‌وارد')}")
            return True
        if edited:
            return False
        if s["wave"] and self.check_wave(cid, uid, mid, text, s):
            return True
        if s["flood"] and self.check_flood(cid, user, mid, s):
            return True
        ch = s["force_channel"]
        if ch and not self.in_channel(ch, uid):
            self.delete(cid, mid, s)
            if not self.fj_notice.get((cid, uid)):
                self.fj_notice.set((cid, uid), True)
                self.notice(cid, f"📢 {mention(user)}، برای پیام دادن اول عضو کانال {html.escape(ch)} شو.", ttl=20,
                            markup={"inline_keyboard": [[panel.btn("📢 عضویت در کانال", url=f"https://t.me/{ch.lstrip('@')}",
                                                                   style="success")]]})
            return True
        return False

    def check_flood(self, cid, user, mid, s):
        dq = self.flood.get_or_create((cid, user["id"]), deque, ttl=s["flood_secs"] * 2 + 5)
        now = self.clock()
        dq.append(now)
        while dq and now - dq[0] > s["flood_secs"]:
            dq.popleft()
        if len(dq) <= s["flood_count"]:
            return False
        dq.clear()
        self.delete(cid, mid, s)
        ok, _ = self.mute(cid, user["id"], s["flood_mute"], s)
        self.notice(cid, f"🌊 {mention(user)} به‌خاطر ارسال بیش از حد پیام {s['flood_mute']} دقیقه ساکت شد."
                    if ok else f"🌊 {mention(user)} پیام‌های پشت‌سرهم می‌فرستد (ربات دسترسی محدودسازی ندارد).",
                    markup=ctl("mute", user["id"]) if ok else None, ttl=45 if ok else 15)
        return True

    def check_wave(self, cid, uid, mid, text, s):
        fp = rules.fingerprint(text)
        if not fp:
            return False
        key = (cid, fp)
        if self.bad_fp.get(key):
            self.delete(cid, mid, s)
            self.mute(cid, uid, 1440, s)
            return True
        entries = self.fp.get_or_create(key, list, ttl=60)
        now = self.clock()
        entries[:] = [e for e in entries if now - e[2] <= 60]
        entries.append((uid, mid, now))
        users = {e[0] for e in entries}
        if len(users) < 3:
            return False
        self.fp.delete(key)
        self.bad_fp.set(key, True)
        self.delete_many(cid, [e[1] for e in entries], s)
        for u in users:
            self.mute(cid, u, 1440, s)
        self.stat(s, "waves")
        self.log_event(s, f"🌊 موج اسپم: {len(users)} حساب، {len(entries)} پیام پاک شد و حساب‌ها ۲۴ ساعت ساکت شدند.")
        self.notice(cid, f"🧹 یک موج اسپم هماهنگ ({len(users)} حساب) شناسایی و پاک شد.")
        return True

    def in_channel(self, ch, uid):
        key = (ch, uid)
        v = self.members.get(key)
        if v is not None:
            return v
        ok, res = self._try("getChatMember", chat_id=ch, user_id=uid)
        if not ok:
            return True  # channel misconfigured: never punish members for it
        st = res.get("status")
        member = st in ("member", "administrator", "creator") or (st == "restricted" and bool(res.get("is_member")))
        self.members.set(key, member, ttl=300 if member else 20)
        return member

    # ---------------------------------------------------------------- joins, captcha, raids
    def in_raid(self, cid):
        return self.raid_until.get(cid, 0) > self.clock()

    def join(self, cid, user, adder, title, s):
        uid = user["id"]
        if uid == self.me_id or self.recent_join.get((cid, uid)):
            return
        self.recent_join.set((cid, uid), True)
        now = self.clock()
        self.stat(s, "joins")
        dq = self.joins.get_or_create(cid, deque)
        dq.append(now)
        while dq and now - dq[0] > s["raid_secs"]:
            dq.popleft()
        if s["raid"] and len(dq) >= s["raid_joins"] and not self.in_raid(cid):
            self.raid_until[cid] = now + 600
            self.stat(s, "raids")
            self.log_event(s, f"🚨 حمله‌ی عضو‌گیری: {len(dq)} عضو در {s['raid_secs']} ثانیه. کپچا ۱۰ دقیقه برای همه فعال شد.")
            self.notice(cid, "🚨 ورود ناگهانی اعضا شناسایی شد. تا ۱۰ دقیقه‌ی آینده تأیید «ربات نیستم» لازم است.", ttl=60)
        if user.get("is_bot"):
            if s["locks"]["bot_add"] and not (adder and self.exempt(cid, adder["id"], s)):
                ok, _ = self.kick(cid, uid)
                if ok:
                    self.notice(cid, "🤖 افزودن ربات توسط اعضا ممنوع است و ربات حذف شد.")
            return
        if uid in s["trusted"]:
            return
        if s["profile"] and self.bad_profile(user, s):
            if self.kick(cid, uid)[0]:
                self.notice(cid, f"🕵️ {mention(user)} به‌خاطر نام تبلیغاتی یا لینک‌دار از گروه اخراج شد.", ttl=30)
                self.log_event(s, f"🕵️ {mention(user)} ({uid}) به‌خاطر نام مشکوک اخراج شد.")
            return
        self.newbies.set((cid, uid), now)
        if s["captcha"] or self.in_raid(cid):
            self.start_captcha(cid, user, title, s)
        elif s["welcome"]:
            self.send_welcome(cid, user, title, s)

    def bad_profile(self, user, s):
        name = " ".join(filter(None, (user.get("first_name"), user.get("last_name"), user.get("username"))))
        norm = rules.normalize(name)
        if rules.has_link({}, norm) or "t.me" in norm or rules.has_phone(norm):
            return True
        return bool(s["filters"] and rules.matches_filter(norm, [rules.normalize(w) for w in s["filters"]]))

    def sign(self, cid, uid, ts, tag=""):
        return hmac.new(self.secret, f"{cid}:{uid}:{ts}{tag}".encode(), hashlib.sha256).hexdigest()[:12]

    def challenge(self, cid, uid, ts, mode):
        """Build the captcha question and its buttons. Every button carries a signed tag («ok»/«no» + answer) so the
        server can judge a click without remembering anything, and a bot cannot tell the right button from the wrong."""
        rnd = random.SystemRandom()
        if mode == "math":
            a, b = rnd.randint(2, 9), rnd.randint(2, 9)
            options = {a + b}
            while len(options) < 4:
                options.add(rnd.randint(3, 18))
            answers = [(panel.fa(v), str(v), v == a + b) for v in options]
            question = f"{panel.fa(a)} + {panel.fa(b)} = ؟"
        else:
            pairs = rnd.sample(range(len(EMOJI)), 4)
            right = rnd.choice(pairs)
            answers = [(EMOJI[i][0], str(i), i == right) for i in pairs]
            question = f"روی «{EMOJI[right][1]}» بزنید"
        rnd.shuffle(answers)
        row = [panel.btn(label, f"v:{uid}:{ts}:{self.sign(cid, uid, ts, ('ok' if ok else 'no') + ans)}:{ans}", "primary")
               for label, ans, ok in answers]
        return question, [row]

    def start_captcha(self, cid, user, title, s):
        uid = user["id"]
        ok, _ = self._try("restrictChatMember", chat_id=cid, user_id=uid, permissions=NO_PERMS)
        if not ok:
            return
        ts = int(self.clock())
        secs = s["captcha_secs"]
        mode = s["captcha_mode"] if s["captcha_mode"] in CAPTCHA_MODES else "button"
        if mode == "button":
            text = f"👋 {mention(user)}، برای اینکه ربات نیستی، دکمه‌ی زیر را در {secs} ثانیه بزن."
            rows = [[panel.btn("✅ من ربات نیستم", f"v:{uid}:{ts}:{self.sign(cid, uid, ts)}", "success")]]
        else:
            question, rows = self.challenge(cid, uid, ts, mode)
            text = f"👋 {mention(user)}، برای تأیید انسان بودن در {secs} ثانیه جواب بده:\n<b>{question}</b>"
        m = self.notice(cid, text, ttl=0, force=True, markup={"inline_keyboard": rows})
        mid = m["message_id"] if m else None
        self.pending.set((cid, uid), mid or 0, ttl=secs + 120)
        self.sched.call_later(secs, self.captcha_timeout, cid, uid, mid)

    def captcha_timeout(self, cid, uid, mid):
        with self._stripes[abs(cid) % len(self._stripes)]:
            if self.pending.get((cid, uid)) is None:
                return
            self.pending.delete((cid, uid))
            s = self.settings(cid)
            self.kick(cid, uid)
            if mid:
                self.delete(cid, mid)
            self.stat(s, "captcha_fail")

    def on_captcha(self, cq):
        user, msg = cq["from"], cq.get("message") or {}
        cid = (msg.get("chat") or {}).get("id")
        parts = (cq.get("data") or "").split(":")
        try:
            uid, ts, sig = int(parts[1]), int(parts[2]), parts[3]
            ans = parts[4] if len(parts) == 5 else None
            if len(parts) not in (4, 5):
                raise ValueError
        except (ValueError, IndexError):
            return self.answer(cq, "درخواست نامعتبر.", True)
        if user["id"] != uid:
            return self.answer(cq, "این دکمه برای شما نیست.", True)
        if cid is None or self.clock() - ts > 86400:
            return self.answer(cq, "این تأیید منقضی شده است.", True)
        correct = False
        if ans is None:
            if not hmac.compare_digest(sig, self.sign(cid, uid, ts)):
                return self.answer(cq, "این تأیید منقضی شده است.", True)
            correct = True
        elif hmac.compare_digest(sig, self.sign(cid, uid, ts, "ok" + ans)):
            correct = True
        elif not hmac.compare_digest(sig, self.sign(cid, uid, ts, "no" + ans)):
            return self.answer(cq, "این تأیید منقضی شده است.", True)
        s = self.settings(cid)
        if not correct:
            tries = (self.tries.get((cid, uid)) or 0) + 1
            if tries < 2:
                self.tries.set((cid, uid), tries)
                return self.answer(cq, "❌ اشتباه بود. یک فرصت دیگر داری.", True)
            self.tries.delete((cid, uid))
            self.pending.delete((cid, uid))
            self.kick(cid, uid)
            if msg.get("message_id"):
                self.delete(cid, msg["message_id"])
            self.stat(s, "captcha_fail")
            return self.answer(cq, "❌ پاسخ اشتباه بود.", True)
        self.unmute(cid, uid)
        self.pending.delete((cid, uid))
        self.tries.delete((cid, uid))
        if msg.get("message_id"):
            self.delete(cid, msg["message_id"])
        self.stat(s, "captcha_pass")
        self.answer(cq, "✅ تأیید شد. خوش آمدی!")
        if s["welcome"]:
            self.send_welcome(cid, user, msg["chat"].get("title") or "", s)
        return None

    def send_welcome(self, cid, user, title, s):
        if self.welcome_at.get(cid):
            return
        self.welcome_at.set(cid, True)
        text = html.escape(s["welcome_text"]).replace("{name}", mention(user)).replace("{group}", html.escape(title))
        self.notice(cid, text, ttl=90, force=True)

    def on_chat_member(self, cm):
        if cm["chat"].get("type") not in GROUP_TYPES:
            return
        actor, old, new = cm.get("from") or {}, cm["old_chat_member"], cm["new_chat_member"]
        if actor.get("id") == self.me_id:
            return

        def inside(c):
            return c["status"] in ("member", "administrator", "creator") or (c["status"] == "restricted" and c.get("is_member"))
        if not inside(old) and inside(new):
            user = new["user"]
            adder = actor if actor.get("id") and actor["id"] != user["id"] else None
            self.join(cm["chat"]["id"], user, adder, cm["chat"].get("title") or "", self.settings(cm["chat"]["id"]))

    def on_my_chat_member(self, cm):
        chat = cm["chat"]
        if chat.get("type") not in GROUP_TYPES:
            return
        if cm["old_chat_member"]["status"] in ("left", "kicked") and cm["new_chat_member"]["status"] in ("member", "administrator"):
            self.notice(chat["id"], "🛡 <b>ریون‌گارد</b> وارد گروه شد.\nبرای کار کردن، ربات را ادمین کنید "
                        "(حذف پیام + محدود کردن کاربران) و بعد بنویسید: <code>پنل</code>\nراهنما: <code>راهنما</code>", ttl=0, force=True,
                        markup={"inline_keyboard": [[panel.btn("📖 راهنما", "h:main", "primary")]]})

    # ---------------------------------------------------------------- private chat
    hub = None

    # ---- podcast splitter (admin only, all inside the bot chat)
    POD_CHIPS = (5, 10, 15, 20, 30, 45)
    pod_pending = None

    def pod_is_admin(self, uid):
        return bool(self.hub and uid is not None and self.hub.is_admin(uid))

    def pod_incoming(self, m):
        """Admin sent an audio/music/podcast file in private chat → show the cut settings."""
        a = m.get("audio") or m.get("document") or m.get("voice")
        if not a:
            return False
        name = a.get("file_name") or ""
        mime = a.get("mime_type") or ""
        cid, uid = m["chat"]["id"], m["from"]["id"]
        if m.get("document") and not (mime.startswith("audio/") or name.lower().endswith((".mp3", ".m4a", ".ogg", ".wav"))):
            return False
        if not (mime == "audio/mpeg" or name.lower().endswith(".mp3")):
            self._try("sendMessage", chat_id=cid, reply_to_message_id=m["message_id"],
                      text="⚠️ فعلاً فقط فایل MP3 قابل تقطیع است (m4a / ogg / ویس نه).")
            return True
        size = a.get("file_size") or 0
        if size > 20_000_000:
            self._try("sendMessage", chat_id=cid, reply_to_message_id=m["message_id"], parse_mode="HTML",
                      text=f"⚠️ این فایل <b>{size / 1048576:.0f} مگابایت</b> است و ربات‌های تلگرام فقط فایل تا <b>۲۰ مگابایت</b> را می‌توانند دریافت کنند؛ "
                           "برای فایل بزرگ‌تر، <b>لینک مستقیم MP3</b> را بفرست.")
            return True
        title = (a.get("title") or name.rsplit(".", 1)[0] or "پادکست")[:60]
        self.pod_menu(cid, title, m["message_id"], file_id=a["file_id"], performer=a.get("performer") or "")
        return True

    def pod_run(self, cid, uid, minutes):
        import mmap, tempfile
        job = (self.pod_pending or {}).pop(uid, None)
        if not job:
            return
        mid, tmp = None, tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp.close()
        try:
            ok, r = self._try("sendMessage", chat_id=cid, text="⏳ در حال دریافت فایل…")
            mid = r.get("message_id") if ok and isinstance(r, dict) else None
            if job.get("url"):
                podcast.fetch_url(job["url"], tmp.name)
            else:
                with open(tmp.name, "wb") as f:
                    f.write(self.tg.download(job["file_id"]))
            with open(tmp.name, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
                cuts = podcast.cut_mp3(data, minutes * 60)
                big = max(b - a for a, b, _ in cuts)
                if big > podcast.MAX_PART:
                    kbps = big * 8 / (minutes * 60) / 1000
                    return self._try("editMessageText", chat_id=cid, message_id=mid,
                                     text=f"⚠️ قطعه‌های {minutes} دقیقه‌ای بزرگ‌تر از ۴۸ مگابایت می‌شوند (حد تلگرام). برای این فایل حداکثر {podcast.max_minutes(kbps)} دقیقه بزن.")
                n = len(cuts)
                self._try("editMessageText", chat_id=cid, message_id=mid, text=f"✂️ {n} قطعه آماده شد؛ در حال ارسال…")
                for i, (a, b, dur) in enumerate(cuts, 1):
                    self.tg.send_file("sendAudio", "audio", f"{job['title']}-{i:02d}.mp3", data[a:b], "audio/mpeg", chat_id=cid,
                                      title=f"{job['title']} ({i}/{n})", performer=job["performer"] or None, duration=int(dur))
                    self._try("editMessageText", chat_id=cid, message_id=mid, text=f"✂️ ارسال شد: {i} از {n}")
            self._try("editMessageText", chat_id=cid, message_id=mid, text=f"✅ تمام شد؛ {n} قطعه ارسال شد.")
        except ValueError as exc:
            self._try("sendMessage", chat_id=cid, text="❌ حجم لینک بیش از حد است." if "too-big" in str(exc) else "❌ این فایل MP3 معتبر نیست.")
        except TGError as exc:
            self._try("sendMessage", chat_id=cid, text=f"❌ خطا: {exc.description or exc}")
        except Exception:
            log.exception("podcast split failed")
            self._try("sendMessage", chat_id=cid, text="❌ تقطیع ناموفق بود (لینک مستقیم MP3 نبود؟).")
        finally:
            try:
                os.unlink(tmp.name)
            except OSError:
                pass

    POD_HELP = ("✂️ <b>تقطیع پادکست / موزیک</b>\n\n• فایل MP3 (تا ۲۰ مگابایت) را همین‌جا بفرست؛\n"
                "• یا <b>لینک مستقیم MP3</b> را بفرست (تا ۶۰۰ مگابایت، بدون محدودیت ۲۰ مگ).\n"
                "بعد با دکمه‌ها طول هر قطعه را انتخاب کن؛ قطعه‌ها همین‌جا تحویل می‌شوند.")

    def pod_menu(self, cid, title, reply_to=None, **job):
        if self.pod_pending is None:
            self.pod_pending = {}
        uid = cid
        self.pod_pending[uid] = dict(job, title=title, **{"await": False})
        rows = [[panel.btn(f"{v} دقیقه", f"pc:{v}") for v in self.POD_CHIPS[i:i + 3]] for i in (0, 3)]
        rows.append([panel.btn("✏️ عدد دلخواه", "pc:custom"), panel.btn("✖️ لغو", "pc:x", "danger")])
        self._try("sendMessage", chat_id=cid, reply_to_message_id=reply_to, parse_mode="HTML",
                  text=f"✂️ <b>تقطیع «{html.escape(title)}»</b>\nهر قطعه چند دقیقه باشد؟ قطعهٔ آخر ممکن است کوتاه‌تر شود.",
                  reply_markup={"inline_keyboard": rows})

    def pod_start(self, cid, uid, minutes):
        threading.Thread(target=self.pod_run, args=(cid, uid, max(1, min(int(minutes), 180))), daemon=True).start()

    def on_private(self, m):
        text = (m.get("text") or "").strip()
        uid = (m.get("from") or {}).get("id")
        if self.pod_is_admin(uid):
            if self.pod_pending and (self.pod_pending.get(uid) or {}).get("await") and text.isdigit():
                return self.pod_start(m["chat"]["id"], uid, int(text))
            if text.startswith("/podcast") or rules.normalize(text) in ("تقطیع پادکست", "تقطیع"):
                return self._try("sendMessage", chat_id=m["chat"]["id"], parse_mode="HTML", text=self.POD_HELP)
            import re as _re
            url = _re.search(r"https?://\S+", text)
            if url and not text.startswith("/"):
                u = url.group(0)
                return self.pod_menu(m["chat"]["id"], (u.rsplit("/", 1)[-1].split("?")[0].rsplit(".", 1)[0] or "پادکست")[:60], m["message_id"], url=u, performer="")
            if self.pod_incoming(m):
                return None
        if self.hub and m.get("from") and not m["from"].get("is_bot"):
            try:
                ref = self.hub.parse_ref(text.split(" ", 1)[1]) if text.startswith("/start ") else None
                self.hub.touch(m["from"], "bot", ref)
            except Exception as exc:
                log.warning("hub touch failed: %s", exc)
        if self.games_url and (text.startswith("/play") or rules.normalize(text) in ("بازی", "بازی ها", "بازی‌ها", "بازی خانه")):
            return self._try("sendMessage", chat_id=m["chat"]["id"], text="🎮 بازی‌خانه ریون؛ منچ، چهار در ردیف، دوز و نقطه‌جعبه با ربات",
                             reply_markup={"inline_keyboard": [[panel.btn("🎲 شروع بازی", web_app=self.games_url, style="success")]]})
        if text.startswith(("/start", "/help")) or rules.normalize(text) in ("راهنما", "کمک", "شروع", "start"):
            intro, markup = panel.render_help("main")
            rows = [[panel.btn("➕ افزودن به گروه", url=f"https://t.me/{self.username}?startgroup=true", style="success")]]
            if self.pod_is_admin(m["from"]["id"]):
                rows.insert(1, [panel.btn("✂️ تقطیع پادکست و موزیک", "pc:help", style="primary")])
            if self.games_url:
                rows.insert(1, [panel.btn("🎮 بازی‌خانه (بازی با ربات)", web_app=self.games_url, style="primary")])
            rows += markup["inline_keyboard"][:-1] + [[panel.btn("✖️ بستن", "h:close", "danger")]]
            self._try("sendMessage", chat_id=m["chat"]["id"], parse_mode="HTML", reply_markup={"inline_keyboard": rows},
                      text="🛡 <b>ریون‌گارد</b> — نگهبان گروه شما\n\nقفل‌ها، اخطار، کپچا، ضدفلود، ضداسپم هماهنگ، حالت شب، "
                           "عضویت اجباری و گزارش مدیران؛ همه با دکمه و دستور فارسی.\n"
                           "ربات را به گروه اضافه کنید، ادمینش کنید و بنویسید <code>پنل</code>.\n\n" + intro.split("\n\n", 1)[1])

    # ---------------------------------------------------------------- callbacks (panel)
    def answer(self, cq, text=None, alert=False):
        self._try("answerCallbackQuery", callback_query_id=cq["id"], text=text, show_alert=alert or None)

    def edit_panel(self, cid, mid, text, markup):
        self._try("editMessageText", chat_id=cid, message_id=mid, text=text, parse_mode="HTML",
                  reply_markup=markup, disable_web_page_preview=True)

    def on_callback(self, cq):
        data = cq.get("data") or ""
        if data.startswith("v:"):
            return self.on_captcha(cq)
        if data == "noop":
            return self.answer(cq)
        if data.startswith("pc:"):
            uid, rest = cq["from"]["id"], data[3:]
            if not self.pod_is_admin(uid):
                return self.answer(cq, "فقط ادمین", True)
            job = (self.pod_pending or {}).get(uid)
            cid = (cq.get("message") or {}).get("chat", {}).get("id")
            if rest == "help":
                self.answer(cq)
                return self._try("sendMessage", chat_id=cid, parse_mode="HTML", text=self.POD_HELP)
            if not job:
                return self.answer(cq, "فایل منقضی شد؛ دوباره بفرست", True)
            if rest == "x":
                self.pod_pending.pop(uid, None)
                self.delete(cid, cq["message"]["message_id"])
                return self.answer(cq)
            if rest == "custom":
                job["await"] = True
                self.answer(cq)
                return self._try("sendMessage", chat_id=cid, text="عدد دقیقه را بفرست (مثلاً 25)")
            if rest.isdigit():
                self.delete(cid, cq["message"]["message_id"])
                self.answer(cq)
                return self.pod_start(cid, uid, int(rest))
            return self.answer(cq)
        msg = cq.get("message") or {}
        chat = msg.get("chat") or {}
        cid = chat.get("id")
        kind, _, rest = data.partition(":")
        if kind == "r":
            return self.on_report_action(cq, rest)
        if kind == "h":  # help pages are open to everyone
            if cid is None:
                return self.answer(cq)
            if rest == "close":
                if chat.get("type") in GROUP_TYPES and not self.is_admin(cid, cq["from"]["id"]):
                    return self.answer(cq, "فقط ادمین‌ها می‌توانند این پیام را ببندند.", True)
                self.delete(cid, msg["message_id"])
                return self.answer(cq)
            text, markup = panel.render_help(rest)
            if chat.get("type") == "private" and rest == "main":
                markup["inline_keyboard"][-1] = [panel.btn("✖️ بستن", "h:close", "danger")]
            self.edit_panel(cid, msg["message_id"], text, markup)
            return self.answer(cq)
        if chat.get("type") not in GROUP_TYPES:
            return self.answer(cq)
        if not self.is_admin(cid, cq["from"]["id"]):
            return self.answer(cq, "فقط ادمین‌ها می‌توانند تنظیمات را تغییر دهند.", True)
        s = self.settings(cid)
        if kind == "u":
            return self.on_user_action(cq, cid, s, rest)
        menu, toast = "main", None
        if kind == "p":
            if rest == "close":
                self.delete(cid, msg["message_id"])
                return self.answer(cq)
            if rest == "help":
                text, markup = panel.render_help("main")
                self.edit_panel(cid, msg["message_id"], text, markup)
                return self.answer(cq)
            menu = rest
        elif kind == "t" and rest in s["locks"]:
            s["locks"][rest] = not s["locks"][rest]
            self.store.touch()
            menu = "locks"
        elif kind == "b" and rest in BOOL_KEYS:
            s[rest] = not s[rest]
            self.store.touch()
            menu = MENU_OF.get(rest, "main")
        elif kind == "a" and rest == "warn_action":
            s["warn_action"] = "ban" if s["warn_action"] == "mute" else "mute"
            self.store.touch()
            menu = "warn"
        elif kind == "a" and rest == "captcha_mode":
            i = CAPTCHA_MODES.index(s["captcha_mode"]) if s["captcha_mode"] in CAPTCHA_MODES else 0
            s["captcha_mode"] = CAPTCHA_MODES[(i + 1) % len(CAPTCHA_MODES)]
            self.store.touch()
            menu = "smart"
        elif kind == "d":
            what, _, idx = rest.partition(":")
            key = {"r": "replies", "s": "schedules", "f": "filters", "l": "link_allow"}.get(what)
            if key and idx.isdigit() and int(idx) < len(s[key]):
                del s[key][int(idx)]
                self.store.touch()
                toast = "🗑 حذف شد."
            menu = {"r": "replies", "s": "schedule", "f": "filters", "l": "smart"}.get(what, "main")
        elif kind == "n":
            try:
                key, delta = rest.rsplit(":", 1)
                if key in NUM_LIMITS:
                    s[key] = panel.clamp(key, int(s[key]) + int(delta))
                    self.store.touch()
                    menu = MENU_OF.get(key, "main")
            except ValueError:
                pass
        elif kind == "x":
            if rest in ("lockall", "lockno"):
                for k in LOCK_KEYS:
                    s["locks"][k] = rest == "lockall"
                self.store.touch()
                menu = "locks"
            elif rest == "lockdown":
                s["lockdown"] = True
                ok, err = self.lock_chat(cid, s)
                s["lockdown"] = ok
                toast = "🚨 گروه قفل شد." if ok else f"انجام نشد: {err}"
                if ok:
                    self.log_event(s, "🚨 قفل اضطراری گروه فعال شد.")
            elif rest.startswith("preset_"):
                level = rest[7:]
                if level in PRESETS:
                    self.apply_preset(s, level)
                    toast = f"🛡 سطح امنیت «{panel.PRESET_NAMES[level]}» اعمال شد."
            elif rest == "unlock":
                s["lockdown"] = False
                ok, err = self.unlock_chat(cid, s)
                toast = "✅ گروه باز شد." if ok else f"انجام نشد: {err}"
        text, markup = panel.render(menu, s)
        self.edit_panel(cid, msg["message_id"], text, markup)
        return self.answer(cq, toast)

    def get_user(self, cid, uid):
        ok, res = self._try("getChatMember", chat_id=cid, user_id=uid)
        if ok and isinstance(res, dict) and res.get("user"):
            return res["user"]
        return {"id": uid, "first_name": str(uid)}

    def purge(self, cid, lo, hi, s):
        lo = max(lo, hi - 199)
        self.delete_many(cid, range(lo, hi + 1), s)

    def on_user_action(self, cq, cid, s, rest):
        try:
            act, uid, mid = rest.split(":")
            uid, mid = int(uid), int(mid)
        except ValueError:
            return self.answer(cq)
        msg = cq.get("message") or {}
        guarded = act in ("w", "m1", "m2", "b", "k", "t", "d", "p")
        if guarded and (uid == self.me_id or self.exempt(cid, uid, s)):
            return self.answer(cq, "روی ادمین‌ها و کاربران مورداعتماد ممکن نیست.", True)
        user = self.get_user(cid, uid)
        toast, err, ok = "✅ انجام شد.", None, True
        if act == "w":
            n = self.warn(cid, user, s, "تصمیم مدیر", force=True)
            toast = f"⚠️ اخطار ثبت شد ({n})."
        elif act == "uw":
            n = max(0, (self.warns.get((cid, uid)) or 0) - 1)
            self.warns.set((cid, uid), n) if n else self.warns.delete((cid, uid))
            toast = "↩️ یک اخطار برداشته شد."
        elif act in ("m1", "m2"):
            minutes = 60 if act == "m1" else 1440
            ok, err = self.mute(cid, uid, minutes, s)
            if ok:
                self.notice(cid, f"🔇 {mention(user)} به مدت {minutes // 60} ساعت ساکت شد.", ttl=45, force=True,
                            markup=ctl("mute", uid))
                self.log_event(s, f"🔇 {mention(user)} ({uid}) {minutes} دقیقه ساکت شد.")
        elif act == "um":
            ok, err = self.unmute(cid, uid)
            toast = "🔊 آزاد شد."
        elif act == "b":
            ok, err = self.ban(cid, uid, s)
            if ok:
                self.notice(cid, f"⛔️ {mention(user)} بن شد.", ttl=45, force=True, markup=ctl("ban", uid))
                self.log_event(s, f"⛔️ {mention(user)} ({uid}) بن شد.")
        elif act == "ub":
            ok, err = self._try("unbanChatMember", chat_id=cid, user_id=uid, only_if_banned=True)
            toast = "♻️ از بن خارج شد."
        elif act == "k":
            ok, err = self.kick(cid, uid)
            toast = "👢 اخراج شد."
        elif act in ("t", "ut"):
            ok, err = True, None
            if act == "t" and uid not in s["trusted"] and len(s["trusted"]) < MAX_TRUSTED:
                s["trusted"].append(uid)
            elif act == "ut" and uid in s["trusted"]:
                s["trusted"].remove(uid)
            self.store.touch()
            toast = "🤝 مورداعتماد شد." if act == "t" else "لغو اعتماد شد."
        elif act == "d":
            ok = self.delete(cid, mid, s) if mid else False
            err = None if ok else "پیام پیدا نشد"
            toast = "🗑 پیام پاک شد."
        elif act == "p" and mid and msg.get("message_id"):
            self.purge(cid, mid, msg["message_id"], s)
            ok = True
            toast = "🧹 پاکسازی شد."
        else:
            ok = True
        return self.answer(cq, toast if ok else f"انجام نشد: {err}", not ok)

    def on_report_action(self, cq, rest):
        try:
            act, gid, uid, mid = rest.split(":")
            gid, uid, mid = int(gid), int(uid), int(mid)
        except ValueError:
            return self.answer(cq)
        msg = cq.get("message") or {}
        if not self.is_admin(gid, cq["from"]["id"]):
            return self.answer(cq, "فقط ادمین‌های گروه می‌توانند.", True)
        s = self.settings(gid)
        if act == "x":
            if msg.get("message_id"):
                self.delete((msg.get("chat") or {}).get("id"), msg["message_id"])
            return self.answer(cq, "گزارش بسته شد.")
        if uid and (uid == self.me_id or self.exempt(gid, uid, s)) and act in ("m", "b"):
            return self.answer(cq, "روی ادمین‌ها ممکن نیست.", True)
        ok, err = True, None
        if act == "d":
            ok = self.delete(gid, mid, s)
            err = None if ok else "پیام پیدا نشد"
        elif act == "m" and uid:
            ok, err = self.mute(gid, uid, 1440, s)
        elif act == "b" and uid:
            ok, err = self.ban(gid, uid, s)
        if ok and msg.get("message_id"):
            self._try("editMessageReplyMarkup", chat_id=(msg.get("chat") or {}).get("id"), message_id=msg["message_id"],
                      reply_markup={"inline_keyboard": []})
        return self.answer(cq, "✅ انجام شد." if ok else f"انجام نشد: {err}", not ok)

    # ---------------------------------------------------------------- commands
    def target(self, m, arg):
        r = m.get("reply_to_message")
        if r and r.get("from") and not r.get("sender_chat"):
            return r["from"], arg
        first, _, rest = arg.partition(" ")
        if first.lstrip("-").isdigit():
            return {"id": int(first), "first_name": first}, rest.strip()
        return None, arg

    def run_command(self, cmd, m, s, arg, admin, strict=True):
        fn = getattr(self, "cmd_" + cmd, None)
        if fn is None:
            return False
        if not admin and cmd not in PUBLIC_CMDS:
            return False
        if not strict:  # a bare Persian word: act only when the rest clearly makes it a command
            if cmd in ("lock", "unlock") and arg.strip() not in ("all", "همه") and not self._lock_key(arg):
                return False
            if cmd == "raid" and rules.normalize(arg) not in ("on", "off", "روشن", "خاموش"):
                return False
        fn(m, s, arg)
        if cmd in ("warn", "unwarn", "mute", "unmute", "ban", "unban", "kick", "del", "purge", "lockdown", "unlockdown",
                   "user", "trust", "untrust"):
            self.delete(m["chat"]["id"], m["message_id"])
        return True

    def _need_target(self, m, s, arg):
        cid = m["chat"]["id"]
        user, rest = self.target(m, arg)
        if user is None:
            self.notice(cid, "روی پیام کاربر ریپلای کنید (یا شناسه‌ی عددی بدهید).", force=True)
            return None, rest
        if user["id"] == self.me_id or self.exempt(cid, user["id"], s):
            self.notice(cid, "روی ادمین‌ها و کاربران مورداعتماد این کار ممکن نیست.", force=True)
            return None, rest
        return user, rest

    def cmd_panel(self, m, s, arg):
        cid = m["chat"]["id"]
        self.admins.delete(cid)
        text, markup = panel.render("main", s)
        ok, sent = self._try("sendMessage", chat_id=cid, text=text, parse_mode="HTML", reply_markup=markup)
        if ok:
            self.sched.call_later(1800, self.delete, cid, sent["message_id"])
        self.delete(cid, m["message_id"])

    def cmd_help(self, m, s, arg):
        text, markup = panel.render_help("main")
        self.notice(m["chat"]["id"], text, ttl=900, force=True, markup=markup)

    def cmd_start(self, m, s, arg):
        self.cmd_help(m, s, arg)

    def cmd_id(self, m, s, arg):
        r = m.get("reply_to_message")
        u = (r or m).get("from") or {}
        self.notice(m["chat"]["id"], f"شناسه: <code>{u.get('id')}</code>\nشناسه‌ی گروه: <code>{m['chat']['id']}</code>", ttl=30, force=True)

    def cmd_warn(self, m, s, arg):
        user, reason = self._need_target(m, s, arg)
        if user:
            self.warn(m["chat"]["id"], user, s, reason or "تصمیم مدیر", force=True)

    def cmd_unwarn(self, m, s, arg):
        user, _ = self._need_target(m, s, arg)
        if user:
            key = (m["chat"]["id"], user["id"])
            n = max(0, (self.warns.get(key) or 0) - 1)
            self.warns.set(key, n) if n else self.warns.delete(key)
            self.notice(m["chat"]["id"], f"✅ یک اخطار از {mention(user)} برداشته شد ({n}/{s['max_warns']}).", force=True)

    def cmd_mute(self, m, s, arg):
        user, rest = self._need_target(m, s, arg)
        if not user:
            return
        cid = m["chat"]["id"]
        parts = rules.normalize(rest).split()
        minutes = int(parts[0]) if parts and parts[0].isdigit() else s["mute_minutes"]
        minutes = max(1, min(minutes, 525600))
        ok, err = self.mute(cid, user["id"], minutes, s)
        self.notice(cid, f"🔇 {mention(user)} به مدت {minutes} دقیقه ساکت شد." if ok else f"⚠️ انجام نشد: {html.escape(err or '')}",
                    force=True, markup=ctl("mute", user["id"]) if ok else None, ttl=45 if ok else 15)
        if ok:
            self.log_event(s, f"🔇 {mention(user)} ({user['id']}) {minutes} دقیقه ساکت شد.")

    def cmd_unmute(self, m, s, arg):
        user, _ = self._need_target(m, s, arg)
        if user:
            ok, err = self.unmute(m["chat"]["id"], user["id"])
            self.notice(m["chat"]["id"], f"🔊 {mention(user)} آزاد شد." if ok else f"⚠️ انجام نشد: {html.escape(err or '')}", force=True)

    def cmd_ban(self, m, s, arg):
        user, _ = self._need_target(m, s, arg)
        if user:
            ok, err = self.ban(m["chat"]["id"], user["id"], s)
            self.notice(m["chat"]["id"], f"⛔️ {mention(user)} بن شد." if ok else f"⚠️ انجام نشد: {html.escape(err or '')}",
                        force=True, markup=ctl("ban", user["id"]) if ok else None, ttl=45 if ok else 15)
            if ok:
                self.log_event(s, f"⛔️ {mention(user)} ({user['id']}) بن شد.")

    def cmd_unban(self, m, s, arg):
        user, _ = self.target(m, arg)
        if user:
            ok, err = self._try("unbanChatMember", chat_id=m["chat"]["id"], user_id=user["id"], only_if_banned=True)
            self.notice(m["chat"]["id"], "✅ از لیست بن خارج شد." if ok else f"⚠️ انجام نشد: {html.escape(err or '')}", force=True)

    def cmd_del(self, m, s, arg):
        r = m.get("reply_to_message")
        if r:
            self.delete(m["chat"]["id"], r["message_id"], s)

    def cmd_kick(self, m, s, arg):
        user, _ = self._need_target(m, s, arg)
        if user:
            ok, err = self.kick(m["chat"]["id"], user["id"])
            self.notice(m["chat"]["id"], f"👢 {mention(user)} از گروه اخراج شد (می‌تواند دوباره بیاید)." if ok
                        else f"⚠️ انجام نشد: {html.escape(err or '')}", force=True)

    def cmd_purge(self, m, s, arg):
        r = m.get("reply_to_message")
        if not r:
            return self.notice(m["chat"]["id"], "روی اولین پیامی که می‌خواهید پاک شود ریپلای کنید.", force=True)
        self.purge(m["chat"]["id"], r["message_id"], m["message_id"], s)
        return self.notice(m["chat"]["id"], "🧹 پاکسازی انجام شد.", ttl=8, force=True)

    def cmd_user(self, m, s, arg):
        cid = m["chat"]["id"]
        user, _ = self._need_target(m, s, arg)
        if not user:
            return
        r = m.get("reply_to_message") or {}
        text, markup = panel.render_user(mention(user), user["id"], self.warns.get((cid, user["id"])) or 0,
                                         s["max_warns"], user["id"] in s["trusted"], r.get("message_id") or 0)
        ok, sent = self._try("sendMessage", chat_id=cid, text=text, parse_mode="HTML", reply_markup=markup)
        if ok:
            self.sched.call_later(600, self.delete, cid, sent["message_id"])

    def cmd_info(self, m, s, arg):
        cid = m["chat"]["id"]
        r = m.get("reply_to_message") or {}
        user = r.get("from")
        if not user:
            return self.notice(cid, "روی پیام کاربر ریپلای کنید.", force=True)
        ok, res = self._try("getChatMember", chat_id=cid, user_id=user["id"])
        status = {"creator": "مالک", "administrator": "ادمین", "member": "عضو", "restricted": "محدودشده",
                  "left": "خارج‌شده", "kicked": "بن‌شده"}.get(res.get("status") if ok else "", "نامشخص")
        return self.notice(cid, f"👤 {mention(user)}\nشناسه: <code>{user['id']}</code>\nوضعیت: {status}\n"
                           f"اخطار: {self.warns.get((cid, user['id'])) or 0}/{s['max_warns']}"
                           + ("\n🤝 مورداعتماد" if user["id"] in s["trusted"] else ""), ttl=30, force=True)

    def _lock_key(self, word):
        w = rules.normalize(word)
        for k in LOCK_KEYS:
            if w == k or w == rules.normalize(LOCK_LABEL[k]):
                return k
        for alias, k in LOCK_ALIASES.items():
            if w == rules.normalize(alias):
                return k
        return None

    def _set_lock(self, m, s, arg, value):
        cid = m["chat"]["id"]
        if rules.normalize(arg) in ("all", "همه"):
            for k in LOCK_KEYS:
                s["locks"][k] = value
            self.store.touch()
            return self.notice(cid, "🔒 همه‌ی قفل‌ها " + ("روشن" if value else "خاموش") + " شد.", force=True)
        key = self._lock_key(arg)
        if not key:
            return self.notice(cid, "نام قفل را بنویسید. نمونه: <code>قفل لینک</code> یا <code>قفل همه</code>", force=True)
        s["locks"][key] = value
        self.store.touch()
        return self.notice(cid, f"{'🔒' if value else '🔓'} قفل {LOCK_LABEL[key]} " + ("روشن" if value else "خاموش") + " شد.", force=True)

    def cmd_lock(self, m, s, arg):
        self._set_lock(m, s, arg, True)

    def cmd_unlock(self, m, s, arg):
        self._set_lock(m, s, arg, False)

    def cmd_lockdown(self, m, s, arg):
        cid = m["chat"]["id"]
        s["lockdown"] = True
        ok, err = self.lock_chat(cid, s)
        s["lockdown"] = ok
        self.notice(cid, "🚨 قفل اضطراری فعال شد؛ فقط ادمین‌ها پیام می‌دهند.\nبرای باز کردن: <code>بازکردن گروه</code>"
                    if ok else f"⚠️ انجام نشد: {html.escape(err or '')}", ttl=0, force=True,
                    markup={"inline_keyboard": [[panel.btn("✅ بازکردن گروه", "x:unlock", "success")]]} if ok else None)
        if ok:
            self.log_event(s, "🚨 قفل اضطراری گروه فعال شد.")

    def cmd_unlockdown(self, m, s, arg):
        s["lockdown"] = False
        ok, err = self.unlock_chat(m["chat"]["id"], s)
        self.notice(m["chat"]["id"], "✅ گروه باز شد." if ok else f"⚠️ انجام نشد: {html.escape(err or '')}", ttl=0, force=True)

    def apply_preset(self, s, level):
        locks, flags, mode = PRESETS[level]
        for k in LOCK_KEYS:
            s["locks"][k] = k in locks
        s.update(flags)
        s["captcha_mode"] = mode
        self.store.touch()

    def cmd_preset(self, m, s, arg):
        names = {"ملایم": "low", "متوسط": "mid", "سخت": "high", "low": "low", "mid": "mid", "high": "high"}
        level = names.get(rules.normalize(arg))
        if not level:
            return self.notice(m["chat"]["id"], "نمونه: <code>سطح امنیت ملایم</code> یا <code>سطح امنیت متوسط</code> "
                               "یا <code>سطح امنیت سخت</code>", force=True)
        self.apply_preset(s, level)
        return self.notice(m["chat"]["id"], f"🛡 سطح امنیت «{panel.PRESET_NAMES[level]}» اعمال شد. جزئیات در <code>پنل</code>.",
                           ttl=30, force=True)

    def cmd_captchamode(self, m, s, arg):
        names = {"دکمه": "button", "ریاضی": "math", "ایموجی": "emoji", "button": "button", "math": "math", "emoji": "emoji"}
        mode = names.get(rules.normalize(arg))
        if not mode:
            return self.notice(m["chat"]["id"], "نمونه: <code>حالت کپچا دکمه</code> یا <code>ریاضی</code> یا <code>ایموجی</code>", force=True)
        s["captcha_mode"] = mode
        self.store.touch()
        return self.notice(m["chat"]["id"], f"🧩 نوع کپچا: {panel.CAPTCHA_NAMES[mode]}. (برای کار کردن، کپچا را از «پنل ← ورودی‌ها» روشن کنید.)",
                           ttl=30, force=True)

    @staticmethod
    def _allow_key(arg):
        raw = arg.split()[0] if arg.split() else ""
        return ("t.me/" + raw[1:].casefold()) if raw.startswith("@") and len(raw) > 1 else rules.site_key(raw)

    def cmd_allowlink(self, m, s, arg):
        key = self._allow_key(arg)
        if not key or "." not in key and not key.startswith("t.me"):
            return self.notice(m["chat"]["id"], "نمونه: <code>لینک مجاز example.com</code> یا <code>لینک مجاز @mychannel</code>", force=True)
        if key not in s["link_allow"] and len(s["link_allow"]) < MAX_LINK_ALLOW:
            s["link_allow"].append(key)
            self.store.touch()
        return self.notice(m["chat"]["id"], f"🔗 «{html.escape(key)}» به لینک‌های مجاز اضافه شد (با قفل لینک هم پاک نمی‌شود).", force=True)

    def cmd_unallowlink(self, m, s, arg):
        key = self._allow_key(arg)
        if key in s["link_allow"]:
            s["link_allow"].remove(key)
            self.store.touch()
            return self.notice(m["chat"]["id"], "✅ از لینک‌های مجاز حذف شد.", force=True)
        return self.notice(m["chat"]["id"], "این لینک در فهرست نبود.", force=True)

    def cmd_allowlinks(self, m, s, arg):
        words = "\n".join("• " + html.escape(k) for k in s["link_allow"]) or "فهرست خالی است."
        self.notice(m["chat"]["id"], f"🔗 <b>لینک‌های مجاز</b>\n{words}", ttl=60, force=True)

    def cmd_addreply(self, m, s, arg):
        cid = m["chat"]["id"]
        if "=" in arg:
            kw, _, resp = arg.partition("=")
        else:
            kw, _, resp = arg.partition(" ")
        kw, resp = " ".join(kw.split()), resp.strip()
        if len(rules.normalize(kw)) < 2 or not resp:
            return self.notice(cid, "نمونه: <code>افزودن پاسخ قیمت = قیمت‌ها در کانال است</code>\n"
                               "در متن پاسخ می‌توانید <code>{name}</code> بنویسید.", force=True)
        norm = rules.normalize(kw)
        s["replies"] = [e for e in s["replies"] if rules.normalize(e["k"]) != norm]
        if len(s["replies"]) >= MAX_REPLIES:
            return self.notice(cid, f"حداکثر {MAX_REPLIES} پاسخ مجاز است.", force=True)
        s["replies"].append({"k": kw[:40], "r": resp[:800]})
        self.store.touch()
        return self.notice(cid, f"💬 هر پیامی که «{html.escape(kw)}» داشته باشد، این پاسخ را می‌گیرد.", force=True)

    def _index_or_text(self, items, arg, key):
        arg = rules.normalize(arg)
        if arg.isdigit() and 1 <= int(arg) <= len(items):
            return int(arg) - 1
        for i, e in enumerate(items):
            if rules.normalize(e[key]) == arg:
                return i
        return None

    def cmd_delreply(self, m, s, arg):
        i = self._index_or_text(s["replies"], arg, "k")
        if i is None:
            return self.notice(m["chat"]["id"], "کلمه یا شماره‌ی پاسخ را بنویسید. فهرست: <code>پاسخ‌ها</code>", force=True)
        del s["replies"][i]
        self.store.touch()
        return self.notice(m["chat"]["id"], "✅ پاسخ حذف شد.", force=True)

    def cmd_replies(self, m, s, arg):
        lines = [f"{n}. <b>{html.escape(e['k'])}</b> ← {html.escape(e['r'][:60])}" for n, e in enumerate(s["replies"], 1)]
        self.notice(m["chat"]["id"], "💬 <b>پاسخ‌های خودکار</b>\n" + ("\n".join(lines) or "هنوز چیزی ثبت نشده."), ttl=60, force=True)

    def cmd_addsched(self, m, s, arg):
        cid = m["chat"]["id"]
        head, _, text = arg.strip().partition(" ")
        norm = rules.normalize(head)
        if rules.parse_hhmm(norm) is None or not text.strip():
            return self.notice(cid, "نمونه: <code>افزودن زمانبندی 21:00 قوانین گروه را رعایت کنید</code>\n"
                               "هر روز در ساعت داده‌شده (به وقت ایران) ارسال می‌شود.", force=True)
        if len(s["schedules"]) >= MAX_SCHEDULES:
            return self.notice(cid, f"حداکثر {MAX_SCHEDULES} پیام زمان‌بندی‌شده مجاز است.", force=True)
        h, mi = (int(x) for x in norm.split(":"))
        s["schedules"].append({"t": f"{h:02d}:{mi:02d}", "text": text.strip()[:1500], "day": 0})
        self.store.touch()
        return self.notice(cid, f"⏰ هر روز ساعت {h:02d}:{mi:02d} این پیام ارسال می‌شود.", force=True)

    def cmd_delsched(self, m, s, arg):
        n = rules.normalize(arg)
        if not n.isdigit() or not 1 <= int(n) <= len(s["schedules"]):
            return self.notice(m["chat"]["id"], "شماره‌ی پیام را بنویسید. فهرست: <code>زمانبندی‌ها</code>", force=True)
        del s["schedules"][int(n) - 1]
        self.store.touch()
        return self.notice(m["chat"]["id"], "✅ حذف شد.", force=True)

    def cmd_scheds(self, m, s, arg):
        lines = [f"{n}. {e['t']} ← {html.escape(e['text'][:60])}" for n, e in enumerate(s["schedules"], 1)]
        self.notice(m["chat"]["id"], "⏰ <b>پیام‌های زمان‌بندی‌شده</b>\n" + ("\n".join(lines) or "هنوز چیزی ثبت نشده."), ttl=60, force=True)

    def cmd_filter(self, m, s, arg):
        cid = m["chat"]["id"]
        word = " ".join(arg.split())
        if not word:
            return self.notice(cid, "نمونه: <code>افزودن فیلتر کلمه</code>", force=True)
        if len(s["filters"]) >= MAX_FILTERS:
            return self.notice(cid, f"حداکثر {MAX_FILTERS} کلمه مجاز است.", force=True)
        if rules.normalize(word) not in [rules.normalize(w) for w in s["filters"]]:
            s["filters"].append(word)
            self.store.touch()
        return self.notice(cid, f"🔤 «{html.escape(word)}» به فیلتر اضافه شد.", force=True)

    def cmd_unfilter(self, m, s, arg):
        norm = rules.normalize(arg)
        before = len(s["filters"])
        s["filters"] = [w for w in s["filters"] if rules.normalize(w) != norm]
        if len(s["filters"]) != before:
            self.store.touch()
        self.notice(m["chat"]["id"], "✅ حذف شد." if len(s["filters"]) != before else "این کلمه در فهرست نبود.", force=True)

    def cmd_filters(self, m, s, arg):
        words = "، ".join(html.escape(w) for w in s["filters"][:60]) or "فهرست خالی است."
        self.notice(m["chat"]["id"], f"🔤 <b>کلمات فیلتر ({len(s['filters'])})</b>\n{words}", ttl=60, force=True)

    def cmd_setwelcome(self, m, s, arg):
        if not arg:
            return self.notice(m["chat"]["id"], "نمونه: <code>تنظیم خوشامد سلام {name} به {group} خوش آمدی</code>", force=True)
        s["welcome_text"], s["welcome"] = arg[:600], True
        self.store.touch()
        return self.notice(m["chat"]["id"], "👋 پیام خوش‌آمد ذخیره و فعال شد.", force=True)

    def cmd_setrules(self, m, s, arg):
        s["rules"] = arg[:3000]
        self.store.touch()
        self.notice(m["chat"]["id"], "📜 قوانین ذخیره شد." if arg else "📜 قوانین پاک شد.", force=True)

    def cmd_rules(self, m, s, arg):
        text = s["rules"]
        self.notice(m["chat"]["id"], ("📜 <b>قوانین گروه</b>\n\n" + html.escape(text)) if text else "هنوز قوانینی ثبت نشده است.",
                    ttl=60, force=True)

    def cmd_setchannel(self, m, s, arg):
        cid, name = m["chat"]["id"], arg.strip()
        if name.lower() in ("off", "خاموش", ""):
            s["force_channel"] = ""
            self.store.touch()
            return self.notice(cid, "📢 عضویت اجباری خاموش شد.", force=True)
        if not name.startswith("@"):
            name = "@" + name
        ok, chat = self._try("getChat", chat_id=name)
        if not ok or chat.get("type") != "channel":
            return self.notice(cid, "کانال پیدا نشد. نام عمومی کانال را مثل @mychannel بدهید.", force=True)
        ok, me = self._try("getChatMember", chat_id=name, user_id=self.me_id)
        if not ok or me.get("status") not in ("administrator", "creator"):
            return self.notice(cid, "اول ربات را در آن کانال ادمین کنید و دوباره امتحان کنید.", force=True)
        s["force_channel"] = name
        self.store.touch()
        return self.notice(cid, f"📢 عضویت اجباری در {html.escape(name)} فعال شد.", force=True)

    def cmd_setlog(self, m, s, arg):
        cid, val = m["chat"]["id"], arg.strip()
        if val.lower() in ("off", "خاموش"):
            s["log_chat"] = 0
            self.store.touch()
            return self.notice(cid, "🧾 گزارش مدیران خاموش شد.", force=True)
        if not val.lstrip("-").isdigit():
            return self.notice(cid, "شناسه‌ی عددی گروه یا کانال گزارش را بدهید (با نوشتن «شناسه» در همان گروه پیدا می‌شود).", force=True)
        ok, err = self._try("sendMessage", chat_id=int(val), text="✅ گزارش‌های ریون‌گارد برای گروه «%s» اینجا ثبت می‌شود." % m["chat"].get("title", ""))
        if not ok:
            return self.notice(cid, "ربات نمی‌تواند در آنجا پیام بدهد. اول ربات را به آن گروه یا کانال اضافه کنید.", force=True)
        s["log_chat"] = int(val)
        self.store.touch()
        return self.notice(cid, "🧾 گزارش مدیران فعال شد.", force=True)

    def cmd_night(self, m, s, arg):
        cid, parts = m["chat"]["id"], rules.normalize(arg).split()
        if parts and parts[0] in ("off", "خاموش"):
            s["night"] = False
            self.store.touch()
            return self.notice(cid, "🌙 حالت شب خاموش شد.", force=True)
        if len(parts) == 2 and rules.parse_hhmm(parts[0]) is not None and rules.parse_hhmm(parts[1]) is not None:
            s["night_start"], s["night_end"], s["night"] = parts[0], parts[1], True
            self.store.touch()
            return self.notice(cid, f"🌙 حالت شب از {parts[0]} تا {parts[1]} (به وقت ایران) فعال شد.", force=True)
        return self.notice(cid, "نمونه: <code>حالت شب ۲۳:۳۰ ۰۷:۳۰</code> یا <code>حالت شب خاموش</code>", force=True)

    def cmd_raid(self, m, s, arg):
        cid, a = m["chat"]["id"], rules.normalize(arg)
        if a in ("on", "روشن"):
            self.raid_until[cid] = self.clock() + 3600
            return self.notice(cid, "🚨 حالت ضدحمله یک ساعت فعال شد (کپچا برای ورودی‌ها).", force=True)
        if a in ("off", "خاموش"):
            self.raid_until.pop(cid, None)
            return self.notice(cid, "✅ حالت ضدحمله خاموش شد.", force=True)
        return self.notice(cid, "وضعیت: " + ("🚨 فعال" if self.in_raid(cid) else "عادی") + "\n<code>/raid on</code> یا <code>/raid off</code>", force=True)

    def cmd_setwarn(self, m, s, arg):
        num = rules.normalize(arg)
        if num.isdigit() and NUM_LIMITS["max_warns"][0] <= int(num) <= NUM_LIMITS["max_warns"][1]:
            s["max_warns"] = int(num)
            self.store.touch()
            return self.notice(m["chat"]["id"], f"⚠️ سقف اخطار {int(num)} شد.", force=True)
        return self.notice(m["chat"]["id"], "عددی بین ۱ تا ۱۰ بدهید.", force=True)

    def cmd_trust(self, m, s, arg):
        user, _ = self.target(m, arg)
        if not user:
            return self.notice(m["chat"]["id"], "روی پیام کاربر ریپلای کنید.", force=True)
        if user["id"] not in s["trusted"] and len(s["trusted"]) < MAX_TRUSTED:
            s["trusted"].append(user["id"])
            self.store.touch()
        return self.notice(m["chat"]["id"], f"🤝 {mention(user)} مورداعتماد شد و از محدودیت‌ها معاف است.", force=True)

    def cmd_untrust(self, m, s, arg):
        user, _ = self.target(m, arg)
        if user and user["id"] in s["trusted"]:
            s["trusted"].remove(user["id"])
            self.store.touch()
            return self.notice(m["chat"]["id"], f"{mention(user)} از فهرست مورداعتماد خارج شد.", force=True)
        return None

    def cmd_stats(self, m, s, arg):
        text, _ = panel.render("stats", s)
        self.notice(m["chat"]["id"], text, ttl=45, force=True)

    def cmd_report(self, m, s, arg):
        cid = m["chat"]["id"]
        r = m.get("reply_to_message")
        if not r:
            return self.notice(cid, "روی پیام مشکل‌دار ریپلای کنید و بنویسید <code>گزارش</code>.", ttl=10, force=True)
        rep = m.get("from") or {}
        link = f"https://t.me/c/{str(cid)[4:]}/{r['message_id']}" if str(cid).startswith("-100") else ""
        body = (f"🚨 <b>گزارش</b> در «{html.escape(m['chat'].get('title') or '')}»\nاز: {mention(rep)}\n"
                f"درباره‌ی: {mention(r['from']) if r.get('from') else 'ناشناس'}\n" + (f'<a href="{link}">رفتن به پیام</a>' if link else ""))
        tail = f"{cid}:{(r.get('from') or {}).get('id', 0)}:{r['message_id']}"
        markup = {"inline_keyboard": [
            [panel.btn("🗑 حذف پیام", f"r:d:{tail}", "primary"), panel.btn("🔇 سکوت", f"r:m:{tail}", "primary"),
             panel.btn("⛔ بن", f"r:b:{tail}", "danger")],
            [panel.btn("✖️ رد گزارش", f"r:x:{tail}")]]}
        if s["log_chat"]:
            self._try("sendMessage", chat_id=s["log_chat"], text=body, parse_mode="HTML", disable_web_page_preview=True,
                      reply_markup=markup)
            tags = ""
        else:
            ok, res = self._try("getChatAdministrators", chat_id=cid)
            admins = [a["user"] for a in (res if ok else []) if not a["user"].get("is_bot")][:5]
            tags = " ".join(mention(a) for a in admins)
            self.notice(cid, body + "\n" + tags, ttl=300, force=True, markup=markup)
            tags = None
        self.delete(cid, m["message_id"])
        if tags is None:
            return None
        return self.notice(cid, "✅ گزارش برای مدیران ارسال شد.", ttl=15, force=True)

    # ---------------------------------------------------------------- periodic: scheduled messages
    def schedule_tick(self):
        now = self.clock()
        for cid in self.store.chat_ids():
            s = self.store.get(cid)
            if not s["schedules"]:
                continue
            local = int(now) + s["tz_min"] * 60
            today, minute = local // 86400, (local // 60) % 1440
            for e in s["schedules"]:
                at = rules.parse_hhmm(e["t"])
                # send once a day, and only if no more than 30 minutes late (a restart must not replay the morning at night)
                if at is None or e.get("day") == today or not 0 <= minute - at <= 30:
                    continue
                e["day"] = today
                self.store.touch()
                self._try("sendMessage", chat_id=cid, text=html.escape(e["text"]), parse_mode="HTML",
                          disable_web_page_preview=True)

    # ---------------------------------------------------------------- periodic: night mode
    def night_tick(self):
        now_min = int(self.clock() // 60) % 1440  # minutes into the current UTC day
        for cid in self.store.chat_ids():
            s = self.store.get(cid)
            if not (s["night"] or s["night_active"]) or self.night_fail.get(cid):
                continue
            a, b = rules.parse_hhmm(s["night_start"]), rules.parse_hhmm(s["night_end"])
            local = (now_min + s["tz_min"]) % 1440
            want = bool(s["night"] and a is not None and b is not None and rules.in_window(local, a, b))
            if want == s["night_active"]:
                continue
            if want:
                ok, _ = self.lock_chat(cid, s)
            elif s["lockdown"]:
                ok = True  # the admins closed the group by hand: leave it closed
            else:
                ok, _ = self.unlock_chat(cid, s)
            if not ok:
                self.night_fail.set(cid, True)
                continue
            s["night_active"] = want
            self.store.touch()
            if want:
                self.notice(cid, f"🌙 حالت شب فعال شد؛ تا {s['night_end']} فقط ادمین‌ها پیام می‌دهند.", ttl=0, force=True)
            elif not s["lockdown"]:
                self.notice(cid, "☀️ صبح بخیر! گروه دوباره باز شد.", ttl=0, force=True)
