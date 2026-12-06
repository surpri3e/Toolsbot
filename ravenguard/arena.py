"""Online matchmaking and move relay for the games Mini App. In memory only (no database).

Clients never talk to each other: they join a queue, get paired into a room, and the server relays small JSON
messages (moves) between the two seats. Dice rolls are generated here so neither side can pick its own roll.
"""
import hashlib
import hmac
import json
import random
import secrets
import threading
import time
import urllib.parse

GAMES = {"ludo", "connect4", "ttt", "dots", "chess", "checkers", "reversi", "snakes","rps"}
MAX_WAITING, MAX_ROOMS, MAX_MSGS, MAX_MSG_BYTES = 500, 3000, 600, 600
STALE_WAITING = 20      # a queued player who stopped polling is dropped
GONE_AFTER = 45         # no poll from the opponent for this long -> they left
ROOM_TTL = 3 * 3600
SIX = {"yard": 0.40, "ludo": 0.22}


def verify_init_data(init_data, token, max_age=86400, now=time.time):
    """Telegram WebApp initData check (HMAC with key derived from the bot token). Returns the user dict or None."""
    try:
        pairs = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True, strict_parsing=True))
        got = pairs.pop("hash")
        check = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
        key = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(hmac.new(key, check.encode(), hashlib.sha256).hexdigest(), got):
            return None
        if now() - int(pairs.get("auth_date", 0)) > max_age:
            return None
        user = json.loads(pairs["user"])
        return user if isinstance(user.get("id"), int) else None
    except Exception:
        return None


class Room:
    def __init__(self, rid, game, now):
        self.id, self.game, self.created = rid, game, now
        self.seats = {}            # seat -> dict(ticket, uid, name, emoji, seen)
        self.msgs = []             # [{i, seat, msg}]
        self.cond = threading.Condition()
        self.closed = False
        self.last_roll = {}

    def push(self, seat, msg):
        self.msgs.append({"i": len(self.msgs), "seat": seat, "msg": msg})
        self.cond.notify_all()


class Arena:
    def __init__(self, token="", clock=time.time, rng=None):
        self.token, self.clock, self.rng = token, clock, rng or random.Random()
        self.open = not token            # without a bot token (local dev) anonymous players are accepted
        self.lock = threading.RLock()
        self.waiting = {}                # ticket -> dict(game, uid, name, emoji, seen, room, seat)
        self.rooms = {}
        self.tickets = {}                # ticket -> (room, seat)
        self.joined_at = {}
        self.banned = None               # optional callable uid -> bool (set by the server)

    # ------------------------------------------------------------------ joining
    def join(self, game, name, emoji, init_data, photo=""):
        if game not in GAMES:
            return None, "بازی نامعتبر"
        user = verify_init_data(init_data or "", self.token, now=self.clock) if self.token else None
        if self.token and not user:
            return None, "ورود معتبر نیست؛ مینی‌اپ را از داخل تلگرام باز کنید"
        uid = user["id"] if user else "anon-" + secrets.token_hex(4)
        if self.banned and user and self.banned(uid):
            return None, "دسترسی شما بسته شده است"
        name = (name or (user or {}).get("first_name") or "بازیکن")[:24]
        emoji = (emoji or "🧑")[:4]
        photo = photo if isinstance(photo, str) and photo.startswith("https://") and len(photo) <= 300 and '"' not in photo and "'" not in photo and "<" not in photo else ""
        now = self.clock()
        with self.lock:
            if now - self.joined_at.get(uid, 0) < 0.8:
                return None, "کمی صبر کنید"
            self.joined_at[uid] = now
            for t, w in list(self.waiting.items()):
                if w["uid"] == uid and w["room"] is None:
                    del self.waiting[t]                       # one search per player
            if len(self.waiting) >= MAX_WAITING or len(self.rooms) >= MAX_ROOMS:
                return None, "سرور شلوغ است؛ کمی بعد دوباره امتحان کنید"
            ticket = secrets.token_hex(12)
            me = {"game": game, "uid": uid, "name": name, "emoji": emoji, "photo": photo, "seen": now, "room": None, "seat": None}
            other = next((t for t, w in self.waiting.items() if w["game"] == game and w["uid"] != uid and w["room"] is None
                          and now - w["seen"] < STALE_WAITING), None)
            self.waiting[ticket] = me
            if other:
                self._pair(ticket, other, game, now)
            return ticket, None

    def _pair(self, a, b, game, now):
        rid = secrets.token_hex(6)
        room = Room(rid, game, now)
        order = [a, b]
        self.rng.shuffle(order)
        for seat, t in enumerate(order, 1):
            w = self.waiting[t]
            room.seats[seat] = {"ticket": t, "uid": w["uid"], "name": w["name"], "emoji": w["emoji"], "photo": w["photo"], "seen": now}
            w["room"], w["seat"] = rid, seat
            self.tickets[t] = (rid, seat)
        self.rooms[rid] = room

    def match(self, ticket, wait=0):
        """Long-poll: returns {status:'waiting'} or the room assignment."""
        end = self.clock() + min(wait, 25)
        while True:
            with self.lock:
                w = self.waiting.get(ticket)
                if not w:
                    return {"status": "gone"}
                w["seen"] = self.clock()
                if w["room"]:
                    room = self.rooms[w["room"]]
                    opp = room.seats[3 - w["seat"]]
                    return {"status": "matched", "room": room.id, "seat": w["seat"], "game": room.game,
                            "opp": {"name": opp["name"], "emoji": opp["emoji"], "photo": opp["photo"]}}
            if self.clock() >= end:
                return {"status": "waiting"}
            time.sleep(0.25)

    def cancel(self, ticket):
        with self.lock:
            w = self.waiting.get(ticket)
            if w and w["room"] is None:
                del self.waiting[ticket]
            return True

    # ------------------------------------------------------------------ in a room
    def _seat(self, ticket):
        with self.lock:
            rs = self.tickets.get(ticket)
            if not rs:
                return None, None
            room = self.rooms.get(rs[0])
            return (room, rs[1]) if room else (None, None)

    def send(self, ticket, msg):
        room, seat = self._seat(ticket)
        if not room or room.closed:
            return {"ok": False, "error": "room closed"}
        if not isinstance(msg, dict) or len(json.dumps(msg)) > MAX_MSG_BYTES or msg.get("t") in ("roll", "left"):
            return {"ok": False, "error": "bad message"}
        with room.cond:
            if len(room.msgs) >= MAX_MSGS:
                room.closed = True
                return {"ok": False, "error": "too long"}
            room.push(seat, msg)
            if msg.get("t") == "resign":
                room.closed = True
            return {"ok": True, "n": len(room.msgs)}

    def roll(self, ticket, kind=None):
        room, seat = self._seat(ticket)
        if not room or room.closed:
            return {"ok": False}
        now = self.clock()
        with room.cond:
            if now - room.last_roll.get(seat, 0) < 0.5:
                return {"ok": False, "error": "slow down"}
            room.last_roll[seat] = now
            p6 = SIX.get(kind)
            v = 6 if p6 and self.rng.random() < p6 else (self.rng.randint(1, 5) if p6 else self.rng.randint(1, 6))
            room.push(seat, {"t": "roll", "v": v})
            return {"ok": True, "v": v}

    def poll(self, ticket, after=0, wait=0):
        room, seat = self._seat(ticket)
        if not room:
            return {"ok": False, "msgs": [], "gone": True}
        end = self.clock() + min(wait, 25)
        with room.cond:
            while True:
                now = self.clock()
                room.seats[seat]["seen"] = now
                new = [m for m in room.msgs[after:]]
                opp = room.seats.get(3 - seat)
                gone = bool(opp and now - opp["seen"] > GONE_AFTER) or room.closed and not new
                if new or gone or now >= end:
                    return {"ok": True, "msgs": new, "gone": gone and not new}
                room.cond.wait(timeout=min(1.0, max(0.05, end - now)))

    def leave(self, ticket):
        room, seat = self._seat(ticket)
        if room and not room.closed:
            with room.cond:
                room.push(seat, {"t": "resign"})
                room.closed = True
        with self.lock:
            self.tickets.pop(ticket, None)
            self.waiting.pop(ticket, None)
        return True

    def sweep(self):
        now = self.clock()
        with self.lock:
            for t, w in list(self.waiting.items()):
                if w["room"] is None and now - w["seen"] > STALE_WAITING + 10:
                    del self.waiting[t]
            for rid, r in list(self.rooms.items()):
                idle = all(now - s["seen"] > 120 for s in r.seats.values())
                if idle or now - r.created > ROOM_TTL:
                    for s in r.seats.values():
                        self.tickets.pop(s["ticket"], None)
                        self.waiting.pop(s["ticket"], None)
                    del self.rooms[rid]
            for u in [u for u, t in self.joined_at.items() if now - t > 60]:
                del self.joined_at[u]

    def stats(self):
        with self.lock:
            return {"waiting": sum(1 for w in self.waiting.values() if w["room"] is None), "rooms": len(self.rooms)}
