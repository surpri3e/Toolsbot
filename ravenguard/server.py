"""HTTP webhook server and process entry point (standard library only)."""
import hashlib
import hmac
import json
import logging
import os
import signal
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import __version__
from .arena import Arena
from .guard import Guard
from .hub import Hub
from .store import GitHubBackend, Store
from .tg import TG
from .util import Scheduler, WorkerPool

log = logging.getLogger("ravenguard.server")

ALLOWED_UPDATES = ["message", "edited_message", "callback_query", "my_chat_member", "chat_member"]


def derive(token, label, n):
    return hashlib.sha256((label + token).encode()).hexdigest()[:n]


class App:
    def __init__(self, token, guard, pool, sched, store):
        self.guard, self.pool, self.sched, self.store = guard, pool, sched, store
        self.path = "/tg/" + derive(token, "path:", 32)
        self.secret = derive(token, "secret:", 40)
        self.started = time.time()
        self.received = 0
        self.arena = Arena(token)
        admins = [a for a in os.getenv("ADMIN_IDS", "816822644").replace(" ", "").split(",") if a.isdigit()]
        self.pod_lock = threading.Lock()
        self.hub = Hub(token, getattr(guard, "tg", None), admins)
        self.arena.banned = self.hub.is_banned
        if guard:
            guard.hub = self.hub

    def make_handler(self):
        app = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            server_version = "RavenGuard"

            def log_message(self, *args):
                pass

            def _send(self, code, body=b"ok", ctype="text/plain; charset=utf-8"):
                self.send_response(code)
                if self.path.startswith("/api/"):
                    self.send_header("Access-Control-Allow-Origin", "*")  # tickets, not cookies, identify players
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def _json(self, obj, code=200):
                self._send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json")

            def do_OPTIONS(self):
                self.send_response(204)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Init, X-Meta")
                self.send_header("Access-Control-Max-Age", "600")
                self.send_header("Content-Length", "0")
                self.end_headers()

            def _api(self, method, body):
                u = urllib.parse.urlparse(self.path)
                q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
                a = app.arena
                num = lambda k, d=0: int(q.get(k, d)) if str(q.get(k, d)).lstrip("-").isdigit() else d
                if method == "GET" and u.path == "/api/match":
                    return self._json(a.match(q.get("ticket", ""), num("wait")))
                if method == "GET" and u.path == "/api/poll":
                    return self._json(a.poll(q.get("ticket", ""), max(0, num("after")), num("wait")))
                if method == "GET" and u.path == "/api/config":
                    return self._json({"ok": True, "config": app.hub.public_config()})
                if method == "GET" and u.path == "/api/stats":
                    return self._json(a.stats())
                if method == "POST":
                    t = str(body.get("ticket", ""))
                    if u.path == "/api/join":
                        ticket, err = a.join(str(body.get("game", "")), str(body.get("name", "")), str(body.get("emoji", "")),
                                             str(body.get("initData", "")), body.get("photo", ""))
                        return self._json({"ok": True, "ticket": ticket} if ticket else {"ok": False, "error": err}, 200 if ticket else 400)
                    if u.path == "/api/hello":
                        return self._json(app.hub.hello(str(body.get("initData", "")), str(body.get("start", ""))[:40]))
                    if u.path == "/api/ack":
                        return self._json(app.hub.ack(str(body.get("initData", "")), body.get("ids")))
                    if u.path == "/api/stat":
                        return self._json(app.hub.stat(str(body.get("initData", "")), str(body.get("game", "")), str(body.get("outcome", ""))))
                    if u.path == "/api/admin":
                        return self._json(app.hub.admin(str(body.get("initData", "")), body, a))
                    if u.path == "/api/cancel":
                        return self._json({"ok": a.cancel(t)})
                    if u.path == "/api/send":
                        return self._json(a.send(t, body.get("msg")))
                    if u.path == "/api/roll":
                        return self._json(a.roll(t, body.get("kind")))
                    if u.path == "/api/leave":
                        return self._json({"ok": a.leave(t)})
                return self._send(404, b"not found")

            def do_GET(self):
                if self.path.startswith("/api/"):
                    return self._api("GET", {})
                if self.path in ("/", "/health"):
                    info = {"ok": True, "version": __version__, "uptime": int(time.time() - app.started),
                            "queue": app.pool.q.qsize(), "dropped": app.pool.dropped,
                            "settings_loaded": app.store.loaded}
                    return self._send(200, json.dumps(info).encode(), "application/json")
                return self._send(404, b"not found")

            def _pod(self, length):
                """Admin-only audio segment upload: raw MP3 body, signed initData in X-Init, JSON meta (url-encoded) in X-Meta."""
                if not 0 < length <= app.hub.POD_MAX:
                    self.close_connection = True
                    return self._json({"ok": False, "error": "segment too large (max 49 MB)"}, 413)
                try:
                    meta = json.loads(urllib.parse.unquote(self.headers.get("X-Meta") or "{}"))
                    assert isinstance(meta, dict)
                except Exception:
                    meta = {}
                data = bytearray()
                while len(data) < length:
                    chunk = self.rfile.read(min(1 << 20, length - len(data)))
                    if not chunk:
                        break
                    data += chunk
                with app.pod_lock:
                    res, code = app.hub.pod_send(urllib.parse.unquote(self.headers.get("X-Init") or ""), meta, bytes(data))
                return self._json(res, code)

            def do_POST(self):
                try:
                    length = int(self.headers.get("Content-Length") or 0)
                except ValueError:
                    length = -1
                if self.path.split("?")[0] == "/api/pod":
                    return self._pod(length)
                if self.path.startswith("/api/"):
                    if not 0 <= length <= 20_000:
                        return self._send(413, b"too large")
                    try:
                        body = json.loads(self.rfile.read(length) or b"{}")
                        assert isinstance(body, dict)
                    except Exception:
                        return self._json({"ok": False, "error": "bad json"}, 400)
                    return self._api("POST", body)
                if self.path != app.path or not 0 < length <= 1_000_000:
                    self.rfile.read(max(0, min(length, 1_000_000)))
                    return self._send(404, b"not found")
                body = self.rfile.read(length)
                given = self.headers.get("X-Telegram-Bot-Api-Secret-Token") or ""
                if not hmac.compare_digest(given, app.secret):
                    return self._send(403, b"forbidden")
                try:
                    update = json.loads(body)
                except ValueError:
                    return self._send(400, b"bad json")
                app.received += 1
                app.pool.submit(app.guard.handle_update, update)
                return self._send(200, b"{}", "application/json")

        return Handler


def setup_webhook(tg, app, base_url):
    tg.call("setWebhook", url=base_url.rstrip("/") + app.path, secret_token=app.secret,
            allowed_updates=ALLOWED_UPDATES, max_connections=100, drop_pending_updates=False)


def main():
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    token = os.environ.get("BOT_TOKEN", "")
    port = int(os.getenv("PORT", "10000"))
    gh_token, gh_repo = os.getenv("GH_TOKEN"), os.getenv("GH_REPO")
    backend = GitHubBackend(gh_token, gh_repo, os.getenv("GH_PATH", "settings.json")) if gh_token and gh_repo else None
    if backend is None:
        log.warning("GH_TOKEN/GH_REPO not set: settings live in memory only and reset on every restart")
    store = Store(backend)
    tg = TG(token) if token else None
    pool = WorkerPool(int(os.getenv("WORKERS", "16")), int(os.getenv("QUEUE_MAX", "20000")))
    sched = Scheduler(runner=lambda fn, *a: pool.submit(fn, *a))  # jobs run on workers, never on the timer thread
    guard = Guard(tg, store, sched, secret=derive(token, "hmac:", 40)) if tg else None
    app = App(token, guard, pool, sched, store)
    pool.start()
    sched.start()
    server = ThreadingHTTPServer(("0.0.0.0", port), app.make_handler())
    server.daemon_threads = True

    def boot():
        if not tg:
            log.error("BOT_TOKEN is not set; serving /health only")
            return
        base = os.getenv("PUBLIC_URL") or os.getenv("RENDER_EXTERNAL_URL")
        for attempt in range(1, 6):
            try:
                me = guard.start()
                log.info("running as @%s", me.get("username"))
                if base:
                    setup_webhook(tg, app, base)
                    log.info("webhook registered")
                else:
                    log.error("PUBLIC_URL/RENDER_EXTERNAL_URL missing; webhook not registered")
                break
            except Exception as exc:
                log.error("startup attempt %d failed: %s", attempt, exc)
                time.sleep(min(30, 3 * attempt))
        store.ensure_loaded()
        sched.every(30, guard.night_tick)
        sched.every(30, guard.schedule_tick)
        sched.every(300, guard.sweep)
        sched.every(30, app.arena.sweep)
        sched.every(60, app.hub.flush)
        sched.every(int(os.getenv("SAVE_EVERY", "60")), store.flush)

    threading.Thread(target=boot, name="boot", daemon=True).start()
    # Render stops a deploy with SIGTERM: stop accepting requests, then the finally block saves settings.
    signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=server.shutdown, daemon=True).start())
    log.info("listening on :%d", port)
    try:
        server.serve_forever()
    finally:
        store.flush(force=True)
        app.hub.flush(force=True)


if __name__ == "__main__":
    main()
