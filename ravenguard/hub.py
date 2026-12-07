"""Game hub backend: player registry, referrals, remote config, coin grants and the admin API (standard library only).

State lives in one JSON file (HUB_FILE, default /tmp/ravenguard_hub.json). Render's free disk is ephemeral, so a redeploy
resets it; set HUB_FILE to a persistent disk path to keep it.
"""
import json
import logging
import os
import threading
import time

from .arena import verify_init_data

log = logging.getLogger("ravenguard.hub")

DEFAULT_CONFIG = {
    "announce": "",
    "reward_mult": 0.5,                      # scales coins earned (slow economy)
    "gates": {"online": 1, "tier2": 1, "tier3": 2, "stage": 1, "hard": 0},   # invites needed to unlock each thing
}
MAX_USERS = 50000


class Hub:
    def __init__(self, token="", tg=None, admins=(), path=None, clock=time.time):
        self.token, self.tg, self.clock = token, tg, clock
        self.admins = {int(a) for a in admins}
        self.path = path or os.getenv("HUB_FILE", "/tmp/ravenguard_hub.json")
        self.lock = threading.RLock()
        self.users, self.grants, self.dirty = {}, {}, False
        self.config = json.loads(json.dumps(DEFAULT_CONFIG))
        self.plays = {}
        self.load()

    # ---------------------------------------------------------------- persistence
    def load(self):
        try:
            with open(self.path, encoding="utf-8") as f:
                d = json.load(f)
            self.users, self.grants, self.plays = d.get("users", {}), d.get("grants", {}), d.get("plays", {})
            cfg = d.get("config", {})
            self.config["announce"] = str(cfg.get("announce", ""))[:400]
            self.config["reward_mult"] = float(cfg.get("reward_mult", self.config["reward_mult"]))
            self.config["gates"].update({k: int(v) for k, v in (cfg.get("gates") or {}).items() if k in self.config["gates"]})
        except FileNotFoundError:
            pass
        except Exception as exc:
            log.warning("hub state unreadable: %s", exc)

    def flush(self, force=False):
        with self.lock:
            if not (self.dirty or force):
                return
            data = json.dumps({"users": self.users, "grants": self.grants, "plays": self.plays, "config": self.config}, ensure_ascii=False)
            self.dirty = False
        try:
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(data)
            os.replace(tmp, self.path)
        except Exception as exc:
            log.warning("hub state not saved: %s", exc)

    # ---------------------------------------------------------------- helpers
    def is_admin(self, uid):
        return uid in self.admins

    def is_banned(self, uid):
        u = self.users.get(str(uid))
        return bool(u and u.get("banned"))

    def auth(self, init_data):
        return verify_init_data(init_data or "", self.token, max_age=7 * 86400, now=self.clock) if self.token else None

    def public_config(self):
        return {"announce": self.config["announce"], "reward_mult": self.config["reward_mult"], "gates": dict(self.config["gates"])}

    def touch(self, user, via="app", ref=None):
        """Register / refresh a player. A referral counts once, for a brand-new player invited by someone else known."""
        uid = str(user["id"])
        now = int(self.clock())
        with self.lock:
            new = uid not in self.users
            if new and len(self.users) >= MAX_USERS:
                return None
            u = self.users.setdefault(uid, {"id": user["id"], "first": now, "via": via, "refs": [], "plays": 0, "wins": 0, "games": {}, "ref_by": 0})
            u["name"] = ((user.get("first_name") or "") + " " + (user.get("last_name") or "")).strip()[:40] or "بازیکن"
            u["username"] = (user.get("username") or "")[:40]
            u["last"] = now
            if via == "bot":
                u["bot"] = True
            if new and ref and str(ref) != uid and str(ref) in self.users:
                u["ref_by"] = int(ref)
                self.users[str(ref)]["refs"].append(user["id"])
            self.dirty = True
            return u

    @staticmethod
    def parse_ref(param):
        p = str(param or "")
        return int(p[4:]) if p.startswith("ref_") and p[4:].isdigit() else None

    # ---------------------------------------------------------------- player API
    def hello(self, init_data, start_param=""):
        user = self.auth(init_data)
        if not user:
            return {"ok": False, "config": self.public_config()}
        u = self.touch(user, "app", self.parse_ref(start_param))
        if u is None:
            return {"ok": False, "config": self.public_config()}
        with self.lock:
            return {"ok": True, "id": user["id"], "admin": self.is_admin(user["id"]), "banned": bool(u.get("banned")), "refs": len(u["refs"]),
                    "grants": list(self.grants.get(str(user["id"]), [])), "config": self.public_config()}

    def ack(self, init_data, ids):
        user = self.auth(init_data)
        if not user or not isinstance(ids, list):
            return {"ok": False}
        with self.lock:
            key = str(user["id"])
            self.grants[key] = [g for g in self.grants.get(key, []) if g["id"] not in ids]
            if not self.grants[key]:
                self.grants.pop(key, None)
            self.dirty = True
        return {"ok": True}

    def stat(self, init_data, game, outcome):
        user = self.auth(init_data)
        if not user or not isinstance(game, str) or len(game) > 16:
            return {"ok": False}
        with self.lock:
            u = self.users.get(str(user["id"])) or self.touch(user)
            u["plays"] += 1
            u["wins"] += outcome == "win"
            u["games"][game] = u["games"].get(game, 0) + 1
            self.plays[game] = self.plays.get(game, 0) + 1
            self.dirty = True
        return {"ok": True}

    # ---------------------------------------------------------------- arena leaderboard
    ARENA_STEP = 40   # max trophy gain accepted per submit
    ARENA_GAP = 8     # min seconds between accepted submits

    def arena_submit(self, init_data, tr, name, lvl):
        user = self.auth(init_data)
        if not user:
            return {"ok": False}
        try:
            tr, lvl = int(tr), int(lvl)
        except (TypeError, ValueError):
            return {"ok": False}
        with self.lock:
            u = self.users.get(str(user["id"])) or self.touch(user)
            a = u.setdefault("arena", {"tr": 0, "at": 0})
            now = self.clock()
            tr = max(0, min(tr, 9999))
            if tr > a["tr"]:
                if now - a["at"] < self.ARENA_GAP:
                    return {"ok": True, "tr": a["tr"]}
                tr = min(tr, a["tr"] + self.ARENA_STEP)
            a.update(tr=tr, at=now, name=str(name or user.get("first_name") or "?")[:20], lvl=max(1, min(lvl, 60)))
            self.dirty = True
        return {"ok": True, "tr": tr}

    def arena_top(self, init_data, n=20):
        user = self.auth(init_data)
        with self.lock:
            rows = [(int(uid), v["arena"]) for uid, v in self.users.items() if v.get("arena") and not v.get("banned")]
        rows.sort(key=lambda r: -r[1]["tr"])
        me = user["id"] if user else None
        top = [{"name": a["name"], "tr": a["tr"], "lvl": a.get("lvl", 1), "me": uid == me} for uid, a in rows[:n]]
        rank = next((i + 1 for i, (uid, _) in enumerate(rows) if uid == me), 0) if me and not any(t["me"] for t in top) else 0
        return {"ok": True, "top": top, "rank": rank}

    # ---------------------------------------------------------------- admin API
    def admin(self, init_data, body, arena=None):
        user = self.auth(init_data)
        if not user or not self.is_admin(user["id"]):
            return {"ok": False, "error": "دسترسی ندارید"}
        op = body.get("op")
        now = self.clock()
        with self.lock:
            if op == "overview":
                us = self.users.values()
                day = now - 86400
                top = sorted(self.plays.items(), key=lambda kv: -kv[1])
                return {"ok": True, "total": len(self.users), "bot_users": sum(1 for u in us if u.get("bot")), "new_24h": sum(1 for u in us if u.get("first", 0) > day),
                        "active_24h": sum(1 for u in us if u.get("last", 0) > day), "online_now": sum(1 for u in us if u.get("last", 0) > now - 300),
                        "invites": sum(len(u["refs"]) for u in us), "plays": sum(self.plays.values()), "games": top, "arena": arena.stats() if arena else {},
                        "config": self.public_config()}
            if op == "users":
                q = str(body.get("q", "")).strip().lower()
                rows = [u for u in self.users.values() if not q or q in u.get("name", "").lower() or q in u.get("username", "").lower() or q == str(u["id"])]
                rows.sort(key=lambda u: -u.get("last", 0))
                page, size = max(0, int(body.get("page", 0) or 0)), 25
                return {"ok": True, "count": len(rows), "users": [
                    {"id": u["id"], "name": u.get("name", ""), "username": u.get("username", ""), "last": u.get("last", 0), "first": u.get("first", 0),
                     "refs": len(u["refs"]), "plays": u["plays"], "wins": u["wins"], "banned": bool(u.get("banned")), "bot": bool(u.get("bot"))}
                    for u in rows[page * size:(page + 1) * size]]}
            if op == "config":
                c = body.get("config") or {}
                if "announce" in c:
                    self.config["announce"] = str(c["announce"])[:400]
                if "reward_mult" in c:
                    self.config["reward_mult"] = max(0.05, min(5.0, float(c["reward_mult"])))
                for k, v in (c.get("gates") or {}).items():
                    if k in self.config["gates"]:
                        self.config["gates"][k] = max(0, min(20, int(v)))
                self.dirty = True
                return {"ok": True, "config": self.public_config()}
            if op == "ban":
                u = self.users.get(str(body.get("uid")))
                if not u or self.is_admin(u["id"]):
                    return {"ok": False, "error": "کاربر پیدا نشد"}
                u["banned"] = bool(body.get("on", True))
                self.dirty = True
                return {"ok": True, "banned": u["banned"]}
            if op == "grant":
                coins = max(1, min(100000, int(body.get("coins", 0) or 0)))
                target = body.get("uid")
                ids = list(self.users) if target in (None, "", "all") else [str(target)]
                gid = f"g{int(now * 1000)}"
                n = 0
                for k in ids:
                    if k in self.users:
                        self.grants.setdefault(k, []).append({"id": gid, "coins": coins, "note": str(body.get("note", "هدیه از مدیر"))[:60]})
                        n += 1
                self.dirty = True
                return {"ok": True, "granted": n}
            if op in ("broadcast", "message"):
                text = str(body.get("text", "")).strip()[:1500]
                if not text:
                    return {"ok": False, "error": "متن خالیه"}
                if op == "message":
                    ids = [int(body.get("uid"))] if str(body.get("uid", "")).isdigit() else []
                else:
                    ids = [u["id"] for u in self.users.values() if u.get("bot") or u.get("via") == "bot"] if body.get("only_bot", True) else [u["id"] for u in self.users.values()]
                if not self.tg:
                    return {"ok": False, "error": "ربات متصل نیست"}
                threading.Thread(target=self._send_all, args=(ids, text), daemon=True).start()
                return {"ok": True, "queued": len(ids)}
        return {"ok": False, "error": "دستور نامعتبر"}

    def _send_all(self, ids, text):
        ok = 0
        for uid in ids:
            try:
                self.tg.call("sendMessage", chat_id=uid, text=text)
                ok += 1
            except Exception:
                pass
            time.sleep(0.06)
        log.info("broadcast delivered %d/%d", ok, len(ids))
