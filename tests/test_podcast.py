import os, unittest
from ravenguard.guard import Guard
from ravenguard.hub import Hub
from ravenguard.podcast import split_mp3
from ravenguard.util import Scheduler
from ravenguard.store import Store
from tests.test_guard import FakeTG, Clock

FR = bytes([0xFF, 0xFB, 0x90, 0x64]) + bytes(413)      # MPEG1 L3 128 kbps 44.1 kHz, 417-byte frame ≈ 26.12 ms


class SplitTests(unittest.TestCase):
    def test_split_contiguous_and_last_shorter(self):
        data = FR * 1000                                  # ≈ 26.1 s
        parts = split_mp3(data, 10)
        self.assertEqual([round(d) for _, d in parts], [10, 10, 6])
        self.assertEqual(b"".join(b for b, _ in parts), data)
        with self.assertRaises(ValueError):
            split_mp3(bytes(5000), 10)


class BotFlowTests(unittest.TestCase):
    def setUp(self):
        self.tg = FakeTG()
        self.sent, self.tg.download = [], lambda fid: FR * 30000
        self.tg.send_file = lambda *a, **k: self.sent.append((a, k))
        clk = Clock()
        self.g = Guard(self.tg, Store(), Scheduler(clock=clk), clock=clk, secret=b"k")
        self.g.me_id, self.g.username = 999, "RavenGuardBOT"
        self.g.hub = Hub("", None, [1], os.path.join(__import__("tempfile").mkdtemp(), "h.json"))

    def audio(self, uid, size=1000):
        return {"message_id": 7, "chat": {"id": uid, "type": "private"}, "from": {"id": uid, "first_name": "A"},
                "audio": {"file_id": "F", "file_name": "ep.mp3", "mime_type": "audio/mpeg", "file_size": size, "title": "ep"}}

    def test_non_admin_ignored(self):
        self.g.on_message(self.audio(2), False)
        self.assertEqual(self.tg.of("sendMessage"), [])

    def test_too_big_explained(self):
        self.g.on_message(self.audio(1, 90_000_000), False)
        self.assertIn("۲۰", self.tg.of("sendMessage")[0]["text"])

    def test_admin_flow(self):
        self.g.on_message(self.audio(1), False)
        kb = self.tg.of("sendMessage")[0]["reply_markup"]["inline_keyboard"]
        self.assertIn("pc:10", [b["callback_data"] for r in kb for b in r])
        cq = {"id": "c", "from": {"id": 1}, "data": "pc:5", "message": {"message_id": 8, "chat": {"id": 1, "type": "private"}}}
        self.g.on_callback(cq)
        import time
        for _ in range(50):
            if len(self.sent) == 3:
                break
            time.sleep(0.05)
        self.assertEqual(len(self.sent), 3)
        self.assertEqual(self.sent[0][1]["chat_id"], 1)
        self.assertEqual(self.sent[2][1]["title"], "ep (3/3)")

    def test_podcast_command_and_url(self):
        from ravenguard import podcast
        def fake(url, dest, **k):
            open(dest, "wb").write(FR * 30000)
        podcast.fetch_url = fake
        m = {"message_id": 9, "chat": {"id": 1, "type": "private"}, "from": {"id": 1, "first_name": "A"}, "text": "/podcast"}
        self.g.on_message(m, False)
        self.assertIn("لینک مستقیم", self.tg.of("sendMessage")[0]["text"])
        self.tg.clear()
        self.g.on_message(dict(m, text="https://x.y/ep.mp3"), False)
        self.assertIn("pc:5", str(self.tg.of("sendMessage")[0]["reply_markup"]))
        self.g.on_callback({"id": "c", "from": {"id": 1}, "data": "pc:5", "message": {"message_id": 8, "chat": {"id": 1, "type": "private"}}})
        import time
        for _ in range(60):
            if len(self.sent) == 3:
                break
            time.sleep(0.05)
        self.assertEqual(len(self.sent), 3)


if __name__ == "__main__":
    unittest.main()
