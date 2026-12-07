import json, os, tempfile, unittest
from ravenguard.hub import Hub


def user(i, name="U"):
    return {"id": i, "first_name": name}


def signed(token, uid, name="U", start=""):
    import hashlib, hmac, time, urllib.parse
    d = {"auth_date": str(int(time.time())), "user": json.dumps({"id": uid, "first_name": name})}
    if start:
        d["start_param"] = start
    check = "\n".join(f"{k}={d[k]}" for k in sorted(d))
    key = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    d["hash"] = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(d)


class HubTests(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), "h.json")
        self.h = Hub("", None, [1], self.path)

    def test_referral_counts_once_and_not_self(self):
        self.h.touch(user(1), "app")
        self.h.touch(user(2), "bot", ref=1)
        self.h.touch(user(2), "bot", ref=1)       # not new any more
        self.h.touch(user(3), "bot", ref=3)       # self-invite ignored
        self.h.touch(user(4), "bot", ref=99)      # unknown inviter ignored
        self.assertEqual(self.h.users["1"]["refs"], [2])
        self.assertEqual(self.h.users["3"]["ref_by"], 0)

    def test_parse_ref(self):
        self.assertEqual(Hub.parse_ref("ref_816"), 816)
        self.assertIsNone(Hub.parse_ref("play"))

    def test_persistence_and_config_clamp(self):
        self.h.touch(user(1), "app")
        self.h.config["announce"] = "hi"
        self.h.dirty = True
        self.h.flush()
        h2 = Hub("", None, [1], self.path)
        self.assertEqual(h2.config["announce"], "hi")
        self.assertIn("1", h2.users)

    def test_admin_requires_valid_init_data(self):
        self.assertFalse(self.h.admin("bad", {"op": "overview"})["ok"])

    def test_ban_flag(self):
        self.h.touch(user(5), "app")
        self.h.users["5"]["banned"] = True
        self.assertTrue(self.h.is_banned(5))
        self.assertFalse(self.h.is_banned(6))

    def test_full_flow_with_signed_init_data(self):
        tok = "123:ABC"
        h = Hub(tok, None, [1], self.path)
        a = signed(tok, 1, "Admin")
        self.assertTrue(h.hello(a)["admin"])
        r = h.hello(signed(tok, 2, "Friend", "ref_1"), "ref_1")
        self.assertTrue(r["ok"] and not r["admin"])
        self.assertEqual(h.hello(a)["refs"], 1)
        self.assertFalse(h.admin(signed(tok, 2), {"op": "overview"})["ok"])       # non-admin refused
        ov = h.admin(a, {"op": "overview"})
        self.assertEqual((ov["total"], ov["invites"]), (2, 1))
        self.assertEqual(h.admin(a, {"op": "grant", "uid": "all", "coins": 50})["granted"], 2)
        got = h.hello(signed(tok, 2))["grants"]
        self.assertEqual(got[0]["coins"], 50)
        h.ack(signed(tok, 2), [got[0]["id"]])
        self.assertEqual(h.hello(signed(tok, 2))["grants"], [])
        h.admin(a, {"op": "config", "config": {"gates": {"online": 3, "bogus": 9}, "reward_mult": 99}})
        self.assertEqual((h.config["gates"]["online"], h.config["reward_mult"]), (3, 5.0))
        self.assertTrue(h.admin(a, {"op": "ban", "uid": 2})["banned"])
        self.assertFalse(h.admin(a, {"op": "ban", "uid": 1})["ok"])               # admins cannot be banned


if __name__ == "__main__":
    unittest.main()


class ArenaRankTests(unittest.TestCase):
    def test_submit_caps_gain_and_ranks(self):
        import time as _t
        clock = [1000.0]
        h = Hub(token="T", tg=None, admins=(), path="/tmp/_arena_test.json", clock=lambda: clock[0])
        h.users, h.dirty = {}, False
        h.auth = lambda init: {"id": int(init), "first_name": "P" + init} if init else None
        self.assertTrue(h.arena_submit("1", 500, "Ali", 3)["ok"])
        self.assertEqual(h.users["1"]["arena"]["tr"], 40)          # gain capped per submit
        self.assertEqual(h.arena_submit("1", 900, "Ali", 3)["tr"], 40)  # rate limited
        clock[0] += 20
        self.assertEqual(h.arena_submit("1", 900, "Ali", 3)["tr"], 80)
        h.arena_submit("2", 10, "Sara", 1)
        r = h.arena_top("2")
        self.assertEqual([t["name"] for t in r["top"]], ["Ali", "Sara"])
        self.assertTrue(r["top"][1]["me"])
        self.assertFalse(h.arena_submit("", 5, "x", 1)["ok"])
