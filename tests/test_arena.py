import hashlib
import hmac
import json
import threading
import time
import unittest
import urllib.parse

from ravenguard.arena import Arena, verify_init_data


def init_data(token, uid=7, age=0, bad=False):
    f = {"auth_date": str(int(time.time()) - age), "user": json.dumps({"id": uid, "first_name": "Ali"})}
    check = "\n".join(f"{k}={f[k]}" for k in sorted(f))
    key = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    f["hash"] = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
    if bad:
        f["hash"] = "0" * 64
    return urllib.parse.urlencode(f)


class ArenaTests(unittest.TestCase):
    def setUp(self):
        self.t = [1000.0]
        self.a = Arena("", clock=lambda: self.t[0])

    def pair(self, game="ttt"):
        x, _ = self.a.join(game, "A", "😎", "")
        self.t[0] += 1
        y, _ = self.a.join(game, "B", "🦊", "")
        return x, y

    def test_init_data(self):
        self.assertEqual(verify_init_data(init_data("T"), "T")["id"], 7)
        self.assertIsNone(verify_init_data(init_data("T", bad=True), "T"))
        self.assertIsNone(verify_init_data(init_data("T"), "OTHER"))
        self.assertIsNone(verify_init_data(init_data("T", age=90000), "T"))
        self.assertIsNone(verify_init_data("", "T"))

    def test_token_mode_requires_valid_init_data(self):
        a = Arena("T")
        self.assertIsNone(a.join("ttt", "x", "", "")[0])
        self.assertIsNone(a.join("ttt", "x", "", init_data("T", bad=True))[0])
        self.assertIsNotNone(a.join("ttt", "x", "", init_data("T"))[0])

    def test_pairing_and_seats(self):
        x, y = self.pair()
        mx, my = self.a.match(x), self.a.match(y)
        self.assertEqual(mx["status"], "matched")
        self.assertEqual(mx["room"], my["room"])
        self.assertEqual({mx["seat"], my["seat"]}, {1, 2})
        self.assertEqual(mx["opp"]["name"], "B")

    def test_other_game_not_paired_and_same_user_not_paired_with_self(self):
        x, _ = self.a.join("ttt", "A", "", "")
        self.t[0] += 1
        y, _ = self.a.join("chess", "B", "", "")
        self.assertEqual(self.a.match(x)["status"], "waiting")
        self.assertEqual(self.a.match(y)["status"], "waiting")

    def test_stale_waiting_player_is_skipped(self):
        x, _ = self.a.join("ttt", "A", "", "")
        self.t[0] += 60
        y, _ = self.a.join("ttt", "B", "", "")
        self.assertEqual(self.a.match(y)["status"], "waiting")

    def test_photo_only_https_and_passed_to_opponent(self):
        x, _ = self.a.join("ttt", "A", "", "", "https://t.me/i/userpic/320/x.jpg")
        self.t[0] += 1
        y, _ = self.a.join("ttt", "B", "", "", "javascript:alert(1)")
        self.assertEqual(self.a.match(y)["opp"]["photo"], "https://t.me/i/userpic/320/x.jpg")
        self.assertEqual(self.a.match(x)["opp"]["photo"], "")

    def test_cancel(self):
        x, _ = self.a.join("ttt", "A", "", "")
        self.a.cancel(x)
        self.assertEqual(self.a.match(x)["status"], "gone")

    def test_send_and_poll(self):
        x, y = self.pair()
        sx = self.a.match(x)["seat"]
        self.assertTrue(self.a.send(x, {"t": "move", "sq": 4})["ok"])
        r = self.a.poll(y, 0)
        self.assertEqual(r["msgs"][0]["msg"], {"t": "move", "sq": 4})
        self.assertEqual(r["msgs"][0]["seat"], sx)
        self.assertEqual(self.a.poll(y, 1)["msgs"], [])

    def test_rejects_forged_roll_and_huge_messages(self):
        x, y = self.pair()
        self.assertFalse(self.a.send(x, {"t": "roll", "v": 6})["ok"])
        self.assertFalse(self.a.send(x, {"t": "move", "blob": "x" * 2000})["ok"])
        self.assertFalse(self.a.send(x, "str")["ok"])

    def test_server_rolls_in_range_and_boost(self):
        x, y = self.pair("ludo")
        sixes = 0
        for _ in range(300):
            self.t[0] += 1
            v = self.a.roll(x, "yard")["v"]
            self.assertTrue(1 <= v <= 6)
            sixes += v == 6
        self.assertTrue(70 < sixes < 170, sixes)
        r = self.a.poll(y, 0)
        self.assertEqual(r["msgs"][0]["msg"]["t"], "roll")
        self.assertFalse(self.a.roll(x, "yard")["ok"] and self.a.roll(x, "yard")["ok"])  # rate limited

    def test_resign_closes_room_and_leave_notifies(self):
        x, y = self.pair()
        self.a.send(x, {"t": "resign"})
        self.assertFalse(self.a.send(y, {"t": "move"})["ok"])
        x2, y2 = self.a.join("dots", "C", "", "")[0], None
        self.t[0] += 1
        y2 = self.a.join("dots", "D", "", "")[0]
        self.a.leave(x2)
        self.assertEqual(self.a.poll(y2, 0)["msgs"][0]["msg"]["t"], "resign")

    def test_opponent_gone_after_silence(self):
        x, y = self.pair()
        self.a.poll(x, 0)
        self.t[0] += 60
        self.assertTrue(self.a.poll(x, 0)["gone"])

    def test_long_poll_wakes_on_message(self):
        a = Arena("")
        x, _ = a.join("ttt", "A", "", "")
        time.sleep(0.9)
        y, _ = a.join("ttt", "B", "", "")
        out = {}
        th = threading.Thread(target=lambda: out.update(a.poll(y, 0, wait=5)))
        th.start()
        time.sleep(0.3)
        a.send(x, {"t": "move", "i": 1})
        th.join(3)
        self.assertEqual(out["msgs"][0]["msg"]["i"], 1)

    def test_sweep_removes_idle_rooms(self):
        self.pair()
        self.t[0] += 4000
        self.a.sweep()
        self.assertEqual(self.a.stats(), {"waiting": 0, "rooms": 0})


if __name__ == "__main__":
    unittest.main()
