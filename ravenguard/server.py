"""HTTP webhook server and process entry point (standard library only)."""
import hashlib
import hmac
import json
import logging
import os
import signal
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import __version__
from .guard import Guard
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

    def make_handler(self):
        app = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            server_version = "RavenGuard"

            def log_message(self, *args):
                pass

            def _send(self, code, body=b"ok", ctype="text/plain; charset=utf-8"):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                if self.path in ("/", "/health"):
                    info = {"ok": True, "version": __version__, "uptime": int(time.time() - app.started),
                            "queue": app.pool.q.qsize(), "dropped": app.pool.dropped,
                            "settings_loaded": app.store.loaded}
                    return self._send(200, json.dumps(info).encode(), "application/json")
                return self._send(404, b"not found")

            def do_POST(self):
                try:
                    length = int(self.headers.get("Content-Length") or 0)
                except ValueError:
                    length = -1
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
        sched.every(int(os.getenv("SAVE_EVERY", "60")), store.flush)

    threading.Thread(target=boot, name="boot", daemon=True).start()
    # Render stops a deploy with SIGTERM: stop accepting requests, then the finally block saves settings.
    signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=server.shutdown, daemon=True).start())
    log.info("listening on :%d", port)
    try:
        server.serve_forever()
    finally:
        store.flush(force=True)


if __name__ == "__main__":
    main()
