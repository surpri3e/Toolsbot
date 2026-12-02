import http.client
import json
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer

from ravenguard import rules
from ravenguard.server import App
from ravenguard.store import Store, merged
from ravenguard.tg import TG, TGError
from ravenguard.util import Scheduler, TTLCache, WorkerPool


class RulesTests(unittest.TestCase):
    def test_normalize(self):
        self.assertEqual(rules.normalize("كازينو ۱۲۳ ٤٥"), "کازینو 123 45")
        self.assertEqual(rules.normalize("سـلام‌  دنیا"), "سلام دنیا")

    def test_links(self):
        for t in ("see example.com", "t.me/chan", "http://x.y", "www.site.ir/a", "join telegram.me/x", "ab.IR/x"):
            self.assertTrue(rules.has_link({}, rules.normalize(t)), t)
        for t in ("سلام خوبی", "قیمت 3.5 میلیون", "ساعت 10:30", "hello world", "ok.", "e.g. this"):
            self.assertFalse(rules.has_link({}, rules.normalize(t)), t)

    def test_fingerprint(self):
        a = rules.fingerprint("فروش ویژه!!! فالوئر ارزان ۱۰۰ تا")
        b = rules.fingerprint("فروش ویژه فالوئر ارزان 100 تا")
        self.assertEqual(a, b)
        self.assertIsNone(rules.fingerprint("سلام"))

    def test_time_windows(self):
        self.assertEqual(rules.parse_hhmm("23:30"), 23 * 60 + 30)
        self.assertIsNone(rules.parse_hhmm("24:00"))
        self.assertIsNone(rules.parse_hhmm("abc"))
        self.assertTrue(rules.in_window(23 * 60 + 45, 23 * 60 + 30, 7 * 60 + 30))
        self.assertTrue(rules.in_window(3 * 60, 23 * 60 + 30, 7 * 60 + 30))
        self.assertFalse(rules.in_window(12 * 60, 23 * 60 + 30, 7 * 60 + 30))
        self.assertTrue(rules.in_window(10 * 60, 9 * 60, 18 * 60))
        self.assertFalse(rules.in_window(5, 100, 100))


class UtilTests(unittest.TestCase):
    def test_ttl_cache_expiry_and_cap(self):
        t = [0]
        c = TTLCache(maxsize=3, ttl=10, clock=lambda: t[0])
        for i in range(5):
            c.set(i, i)
        self.assertEqual(len(c), 3)
        self.assertIsNone(c.get(0))
        self.assertEqual(c.get(4), 4)
        t[0] = 11
        self.assertIsNone(c.get(4))
        self.assertEqual(c.purge(), 2)

    def test_scheduler_order_and_periodic(self):
        t, ran = [0], []
        s = Scheduler(clock=lambda: t[0])
        s.call_later(5, ran.append, "b")
        s.call_later(1, ran.append, "a")
        s.every(10, lambda: ran.append("tick"))
        s.run_due()
        self.assertEqual(ran, [])
        t[0] = 6
        s.run_due()
        self.assertEqual(ran, ["a", "b"])
        t[0] = 10
        s.run_due()
        t[0] = 20
        s.run_due()
        self.assertEqual(ran.count("tick"), 2)

    def test_worker_pool_bounded(self):
        gate, out = threading.Event(), []
        pool = WorkerPool(workers=1, maxsize=2)
        pool.start()
        pool.submit(gate.wait)  # occupies the only worker
        while pool.q.qsize():  # wait until the worker took it
            pass
        self.assertTrue(pool.submit(out.append, 1))
        self.assertTrue(pool.submit(out.append, 2))
        self.assertFalse(pool.submit(out.append, 3))
        self.assertEqual(pool.dropped, 1)
        gate.set()
        pool.join()
        self.assertEqual(out, [1, 2])


class FakeBackend:
    def __init__(self, data=None):
        self.data, self.sha, self.fail_read, self.writes, self.conflicts = data, "s0", False, [], 0

    def read(self):
        if self.fail_read:
            raise OSError("down")
        return ({"chats": self.data} if self.data is not None else {}), (self.sha if self.data is not None else None)

    def write(self, data, sha):
        if self.conflicts:
            self.conflicts -= 1
            raise urllib.error.HTTPError("u", 409, "conflict", {}, None)
        self.writes.append((data, sha))
        self.data = {k: v for k, v in data["chats"].items()}
        self.sha = f"s{len(self.writes)}"
        return self.sha


class StoreTests(unittest.TestCase):
    def test_merge_adds_new_defaults_and_keeps_saved(self):
        m = merged({"locks": {"link": True}, "max_warns": 7, "junk": 1})
        self.assertTrue(m["locks"]["link"])
        self.assertIn("photo", m["locks"])
        self.assertEqual(m["max_warns"], 7)
        self.assertNotIn("junk", m)

    def test_load_failure_never_overwrites_saved_data(self):
        b = FakeBackend({"1": {"max_warns": 9}})
        b.fail_read = True
        st = Store(b, clock=lambda: 0)
        self.assertFalse(st.ensure_loaded())
        st.get(1)["max_warns"] = 2
        st.touch()
        self.assertFalse(st.flush())
        self.assertEqual(b.writes, [])
        b.fail_read = False
        st._next_try = 0
        self.assertTrue(st.ensure_loaded())
        self.assertEqual(st.get(1)["max_warns"], 9)

    def test_flush_only_when_dirty_and_retries_conflict(self):
        b = FakeBackend({})
        st = Store(b)
        st.ensure_loaded()
        self.assertFalse(st.flush())
        st.get(5)["max_warns"] = 4
        st.touch()
        b.conflicts = 1
        self.assertTrue(st.flush())
        self.assertEqual(len(b.writes), 1)
        self.assertEqual(b.writes[0][0]["chats"]["5"]["max_warns"], 4)
        self.assertFalse(st.flush())  # clean now

    def test_failed_flush_stays_dirty(self):
        b = FakeBackend({})
        st = Store(b)
        st.ensure_loaded()
        st.touch()
        b.conflicts = 5
        self.assertFalse(st.flush())
        b.conflicts = 0
        self.assertTrue(st.flush())

    def test_memory_only_mode(self):
        st = Store()
        st.get(1)["max_warns"] = 3
        st.touch()
        self.assertFalse(st.flush())
        self.assertTrue(st.ensure_loaded())


class FakeGuard:
    def __init__(self):
        self.updates = []

    def handle_update(self, u):
        self.updates.append(u)


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.guard, self.store = FakeGuard(), Store()
        self.pool = WorkerPool(2, 100)
        self.pool.start()
        self.app = App("123:TOKEN", self.guard, self.pool, None, self.store)
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), self.app.make_handler())
        self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.port = self.srv.server_address[1]

    def tearDown(self):
        self.srv.shutdown()

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request(method, path, body, headers or {})
        r = c.getresponse()
        return r.status, r.read()

    def test_health(self):
        code, body = self.req("GET", "/health")
        self.assertEqual(code, 200)
        self.assertTrue(json.loads(body)["ok"])
        self.assertEqual(self.req("GET", "/nope")[0], 404)

    def test_webhook_auth_and_dispatch(self):
        good = {"X-Telegram-Bot-Api-Secret-Token": self.app.secret, "Content-Type": "application/json"}
        payload = json.dumps({"update_id": 1, "message": {"text": "hi"}}).encode()
        self.assertEqual(self.req("POST", self.app.path, payload, {"X-Telegram-Bot-Api-Secret-Token": "wrong"})[0], 403)
        self.assertEqual(self.req("POST", self.app.path, payload)[0], 403)
        self.assertEqual(self.req("POST", "/tg/other", payload, good)[0], 404)
        self.assertEqual(self.req("POST", self.app.path, b"{not json", good)[0], 400)
        self.assertEqual(self.guard.updates, [])
        self.assertEqual(self.req("POST", self.app.path, payload, good)[0], 200)
        self.pool.join()
        self.assertEqual(self.guard.updates[0]["update_id"], 1)

    def test_secrets_do_not_contain_token(self):
        self.assertNotIn("TOKEN", self.app.path + self.app.secret)
        self.assertNotIn("123", self.app.path)

    def test_keepalive_serves_multiple_requests(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        for _ in range(3):
            c.request("GET", "/health")
            self.assertEqual(c.getresponse().read()[:1], b"{")


class TGClientTests(unittest.TestCase):
    def tearDown(self):
        c = getattr(self.tg._local, "conn", None)
        if c:
            c.close()
        self.srv.shutdown()

    def setUp(self):
        outer = self
        self.script = []

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                outer.last_path = self.path
                body = json.dumps(outer.script.pop(0)).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        port = self.srv.server_address[1]

        class LocalTG(TG):
            def _conn(self_inner):
                c = getattr(self_inner._local, "conn", None)
                if c is None:
                    c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                    self_inner._local.conn = c
                return c
        self.tg = LocalTG("1:abc")

    def test_ok_and_path(self):
        self.script = [{"ok": True, "result": {"id": 1}}]
        self.assertEqual(self.tg.call("getMe"), {"id": 1})
        self.assertEqual(self.last_path, "/bot1:abc/getMe")

    def test_error_mapping(self):
        self.script = [{"ok": False, "error_code": 400, "description": "Bad Request: message to delete not found"}]
        with self.assertRaises(TGError) as ctx:
            self.tg.call("deleteMessage", chat_id=1, message_id=2)
        self.assertEqual(ctx.exception.code, 400)

    def test_retries_on_429(self):
        self.script = [{"ok": False, "error_code": 429, "description": "Too Many Requests", "parameters": {"retry_after": 0}},
                       {"ok": True, "result": True}]
        self.assertTrue(self.tg.call("sendMessage", chat_id=1, text="x"))

    def test_long_retry_after_not_slept(self):
        self.script = [{"ok": False, "error_code": 429, "description": "Too Many Requests", "parameters": {"retry_after": 3000}}]
        with self.assertRaises(TGError) as ctx:
            self.tg.call("sendMessage", chat_id=1, text="x")
        self.assertEqual(ctx.exception.retry_after, 3000)


if __name__ == "__main__":
    unittest.main()
