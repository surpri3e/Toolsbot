"""Temporary helper: reads the menus of a Telegram bot through a spare *user* account.

Why a user account: bots cannot talk to other bots or press their buttons; only a user session can.
The session lives in memory only. Nothing is written to disk and nothing is sent anywhere but Telegram.
You log in on the web page of this service; the walk result is shown on /result and printed to the logs.
"""
import asyncio
import html
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

try:
    from menu_crawl import Btn, Crawler, Page, render
except ImportError:  # running from the repository root (tests)
    from tools.crawler.menu_crawl import Btn, Crawler, Page, render

from telethon import TelegramClient, errors
from telethon.sessions import MemorySession


def to_page(m):
    rows = []
    for row in (m.buttons or []):
        rows.append([Btn(b.text, "url" if getattr(b, "url", None) else "cb" if getattr(b, "data", None) else "other")
                     for b in row])
    return Page(m.message or "", rows)


class TelethonDriver:
    def __init__(self, client, chat, command="راهنما", bot="", delay=2.8):
        self.client, self.chat, self.command, self.bot, self.delay = client, chat, command, bot.lstrip("@").lower(), delay
        self._last = 0.0

    async def _pace(self):
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            await asyncio.sleep(wait)
        self._last = time.monotonic()

    async def root(self):
        await self._pace()
        sent = await self.client.send_message(self.chat, self.command)
        for _ in range(20):
            await asyncio.sleep(1.5)
            for m in await self.client.get_messages(self.chat, limit=10, min_id=sent.id):
                if m.out or not m.buttons:
                    continue
                if self.bot:
                    sender = await m.get_sender()
                    if (getattr(sender, "username", "") or "").lower() != self.bot:
                        continue
                return m.id, to_page(m)
        raise RuntimeError("ربات به دستور «%s» با منوی دکمه‌دار جواب نداد. مطمئن شوید ربات در گروه ادمین است." % self.command)

    async def get(self, mid):
        return to_page(await self.client.get_messages(self.chat, ids=mid))

    async def press(self, mid, i, j):
        m = await self.client.get_messages(self.chat, ids=mid)
        for _ in range(3):
            await self._pace()
            text = None
            try:
                ans = await m.click(i, j)
                text = getattr(ans, "message", None)
            except errors.BotResponseTimeoutError:
                pass
            except errors.FloodWaitError as exc:
                await asyncio.sleep(exc.seconds + 1)
                continue
            except Exception as exc:  # a dead button must not stop the whole walk
                text = f"[{type(exc).__name__}]"
            wait = re.search(r"wait (\d+) second", text or "", re.I)
            if wait:  # the bot's own flood protection: honour it and try again
                await asyncio.sleep(int(wait.group(1)) + 1)
                continue
            await asyncio.sleep(1.2)
            return text
        return None


class Runner:
    """Login + walk state machine, driven from the web page."""

    def __init__(self, api_id, api_hash, phone, loop, client_factory=None):
        self.api_id, self.api_hash, self.phone, self.loop = api_id, api_hash, phone, loop
        self.factory = client_factory or (lambda: TelegramClient(MemorySession(), api_id, api_hash))
        self.client = None
        self.phase, self.note, self.result = "idle", "", ""
        self.logs = []

    def log(self, line):
        self.logs.append(line)
        print(line, flush=True)

    def submit(self, coro):
        return asyncio.run_coroutine_threadsafe(self._guard(coro), self.loop)

    async def _guard(self, coro):
        try:
            await coro
        except Exception as exc:
            self.note = f"خطا: {type(exc).__name__}: {exc}"
            self.log("ERROR " + self.note)
            if self.phase == "running":
                self.phase = "ready"

    async def login(self):
        self.phase = "connecting"
        self.client = self.factory()
        await self.client.connect()
        if await self.client.is_user_authorized():
            self.phase = "ready"
            return
        await self.client.send_code_request(self.phone)
        self.phase, self.note = "need_code", "کد ورود به تلگرام اکانت زاپاس فرستاده شد."

    async def code(self, code):
        try:
            await self.client.sign_in(self.phone, re.sub(r"\D", "", code))
        except errors.SessionPasswordNeededError:
            self.phase, self.note = "need_password", "این اکانت رمز دومرحله‌ای دارد."
            return
        except (errors.PhoneCodeInvalidError, errors.PhoneCodeExpiredError):
            self.note = "کد اشتباه یا منقضی است. صفحه را دوباره باز کنید و کد تازه را بزنید."
            return
        self.phase, self.note = "ready", "وارد شد."

    async def password(self, pw):
        await self.client.sign_in(password=pw)
        self.phase, self.note = "ready", "وارد شد."

    async def crawl(self, group, bot, command):
        self.phase, self.note = "running", "در حال پیمایش منوها…"
        chat = None
        async for d in self.client.iter_dialogs():
            if group.strip() in (d.name or "") or str(d.id) == group.strip():
                chat = d.entity
                break
        if chat is None:
            raise RuntimeError("گروهی با این نام در اکانت پیدا نشد.")
        driver = TelethonDriver(self.client, chat, command or "راهنما", bot)
        nodes = await Crawler(driver, log=self.log).run()
        self.result = render(nodes)
        self.phase, self.note = "done", f"تمام شد: {len(nodes)} صفحه خوانده شد."
        text = self.result
        for n in range(0, len(text), 3500):
            self.log(f"RESULT[{n // 3500}]\n" + text[n:n + 3500])

    async def logout(self):
        try:
            await self.client.log_out()
        finally:
            self.phase, self.note = "idle", "نشست بسته شد."


PAGE = """<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
{refresh}<title>خواندن منوی ربات</title><body style="font:16px sans-serif;max-width:640px;margin:16px auto;padding:0 16px">
<h2>خواندن منوی ربات</h2><p><b>وضعیت:</b> {phase}</p><p>{note}</p>{form}
<hr><p><a href="result">نتیجه (متن)</a></p><pre style="white-space:pre-wrap;font-size:12px;max-height:260px;overflow:auto">{logs}</pre></body></html>"""
PHASES = {"idle": "آماده", "connecting": "در حال اتصال", "need_code": "منتظر کد ورود", "need_password": "منتظر رمز",
          "ready": "وارد شده؛ آماده‌ی شروع", "running": "در حال پیمایش", "done": "تمام شد"}


def make_handler(runner, key):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def send(self, body, ctype="text/html; charset=utf-8", code=200):
            data = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def form(self):
            p = runner.phase
            box = '<form method="post" action="{}"><input name="{}" {} style="font-size:18px;padding:6px" autofocus> <button style="font-size:18px">{}</button></form>'
            if p == "idle":
                return '<form method="post" action="login"><button style="font-size:18px">۱) ورود به اکانت زاپاس</button></form>'
            if p == "need_code":
                return box.format("code", "code", 'inputmode="numeric"', "ثبت کد")
            if p == "need_password":
                return box.format("password", "pw", 'type="password"', "ثبت رمز")
            if p == "ready":
                return ('<form method="post" action="start">نام گروه آزمایشی:<br><input name="group" style="font-size:18px;padding:6px"><br>'
                        'یوزرنیم ربات (اختیاری):<br><input name="bot" value="{}" style="font-size:18px;padding:6px"><br>'
                        'دستور راهنما:<br><input name="cmd" value="راهنما" style="font-size:18px;padding:6px"><br>'
                        '<button style="font-size:18px">۲) شروع</button></form>').format(html.escape(os.getenv("BOT_USERNAME", "")))
            if p == "done":
                return '<form method="post" action="logout"><button style="font-size:18px">خروج و بستن نشست</button></form>'
            return ""

        def route(self):
            prefix = f"/k/{key}/"
            if not key or not self.path.startswith(prefix):
                return None
            return self.path[len(prefix):].split("?")[0]

        def do_GET(self):
            r = self.route()
            if r is None:
                return self.send("not found", "text/plain", 404)
            if r == "result":
                return self.send(runner.result or "هنوز نتیجه‌ای نیست.", "text/plain; charset=utf-8")
            refresh = '<meta http-equiv="refresh" content="6">' if runner.phase in ("connecting", "running") else ""
            return self.send(PAGE.format(refresh=refresh, phase=PHASES.get(runner.phase, runner.phase), note=html.escape(runner.note),
                                         form=self.form(), logs=html.escape("\n".join(runner.logs[-40:]))))

        def do_POST(self):
            r = self.route()
            if r is None:
                return self.send("not found", "text/plain", 404)
            n = min(int(self.headers.get("Content-Length") or 0), 10000)
            f = {k: v[0] for k, v in parse_qs(self.rfile.read(n).decode()).items()}
            if r == "login" and runner.phase == "idle":
                runner.submit(runner.login())
            elif r == "code" and runner.phase == "need_code":
                runner.submit(runner.code(f.get("code", "")))
            elif r == "password" and runner.phase == "need_password":
                runner.submit(runner.password(f.get("pw", "")))
            elif r == "start" and runner.phase == "ready" and f.get("group"):
                runner.submit(runner.crawl(f["group"], f.get("bot", ""), f.get("cmd", "")))
            elif r == "logout" and runner.client:
                runner.submit(runner.logout())
            self.send_response(303)
            self.send_header("Location", f"/k/{key}/")
            self.send_header("Content-Length", "0")
            self.end_headers()
    return H


def main():
    env = {k: os.getenv(k, "") for k in ("API_ID", "API_HASH", "PHONE", "WEB_KEY")}
    missing = [k for k, v in env.items() if not v]
    loop = asyncio.new_event_loop()
    threading.Thread(target=loop.run_forever, daemon=True).start()
    runner = Runner(int(env["API_ID"] or 0), env["API_HASH"], env["PHONE"], loop)
    if missing:
        runner.note = "متغیرهای محیطی ناقص است: " + ", ".join(missing)
        runner.log("MISSING " + runner.note)
    server = ThreadingHTTPServer(("0.0.0.0", int(os.getenv("PORT", "10000"))), make_handler(runner, env["WEB_KEY"]))
    server.daemon_threads = True
    print("listening", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
