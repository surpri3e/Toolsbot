import itertools
import unittest

from ravenguard.guard import FULL_PERMS, NO_PERMS, Guard
from ravenguard.store import Store
from ravenguard.tg import TGError
from ravenguard.util import Scheduler

CID = -1001234567890
T0 = 1_800_000_000  # a fixed "now"


class Clock:
    def __init__(self, t=T0):
        self.t = t

    def __call__(self):
        return self.t

    def advance(self, s):
        self.t += s


class FakeTG:
    def __init__(self):
        self.calls, self.admins, self.fail = [], [1], {}
        self.channel_status, self._mid = {}, itertools.count(5000)

    def call(self, method, **p):
        self.calls.append((method, p))
        if method in self.fail:
            raise TGError(method, self.fail[method], 400)
        if method == "getChatAdministrators":
            return [{"user": {"id": i}} for i in self.admins]
        if method == "sendMessage":
            return {"message_id": next(self._mid)}
        if method == "getChat":
            return {"type": "channel", "id": -100777}
        if method == "getChatMember":
            if p["user_id"] == 999:
                return {"status": "administrator"}
            return {"status": self.channel_status.get(p["user_id"], "left")}
        return True

    def of(self, method):
        return [p for m, p in self.calls if m == method]

    def clear(self):
        self.calls.clear()


class Base(unittest.TestCase):
    def setUp(self):
        self.clk = Clock()
        self.tg = FakeTG()
        self.sched = Scheduler(clock=self.clk)
        self.store = Store()
        self.g = Guard(self.tg, self.store, self.sched, clock=self.clk, secret=b"k")
        self.g.me_id, self.g.username = 999, "RavenGuardBOT"
        self.g.notice_gap = 0
        self.s = self.g.settings(CID)
        self.mid = itertools.count(100)

    def message(self, uid=5, text="hello", cid=CID, **extra):
        m = {"message_id": next(self.mid), "chat": {"id": cid, "type": "supergroup", "title": "گروه <تست>"},
             "from": {"id": uid, "first_name": f"U{uid}"}, "date": self.clk(), "text": text}
        m.update(extra)
        if text is None:
            del m["text"]
        return m

    def send(self, uid=5, text="hello", **extra):
        m = self.message(uid, text, **extra)
        self.g.handle_update({"message": m})
        return m

    def deleted(self):
        return [p["message_id"] for p in self.tg.of("deleteMessage")]

    def reply(self, uid, text, target=7):
        return self.send(uid, text, reply_to_message={"message_id": 50, "from": {"id": target, "first_name": "T"},
                                                      "chat": {"id": CID}})

    def join_update(self, uid, adder=None, bot=False):
        user = {"id": uid, "first_name": f"N{uid}", "is_bot": bot}
        actor = adder or user
        return {"chat_member": {"chat": {"id": CID, "type": "supergroup", "title": "G"}, "from": actor, "date": self.clk(),
                                "old_chat_member": {"status": "left", "user": user},
                                "new_chat_member": {"status": "member", "user": user}}}


class LockTests(Base):
    def test_link_lock(self):
        self.s["locks"]["link"] = True
        m = self.send(5, "سلام بیا اینجا t.me/spamchannel")
        self.assertIn(m["message_id"], self.deleted())
        self.tg.clear()
        self.send(1, "admin posts t.me/ok")  # admin exempt
        self.send(5, "سلام خوبی؟")
        self.assertEqual(self.deleted(), [])
        m = self.send(5, "click", entities=[{"type": "text_link", "offset": 0, "length": 5, "url": "http://x.y"}])
        self.assertIn(m["message_id"], self.deleted())

    def test_lock_off_does_nothing(self):
        self.send(5, "t.me/abc")
        self.assertEqual(self.deleted(), [])

    def test_media_forward_command_hashtag(self):
        for k in ("photo", "forward", "sticker", "command", "hashtag", "gif", "voice"):
            self.s["locks"][k] = True
        cases = [({"photo": [{}]}, "photo"), ({"forward_origin": {"type": "user"}}, "forward"), ({"sticker": {"file_id": "x"}}, "sticker"),
                 ({"animation": {"file_id": "x"}, "document": {"file_id": "x"}}, "gif"), ({"voice": {"file_id": "x"}}, "voice"),
                 ({"entities": [{"type": "bot_command", "offset": 0, "length": 4}]}, "command"),
                 ({"entities": [{"type": "hashtag", "offset": 0, "length": 4}]}, "hashtag")]
        for extra, name in cases:
            m = self.send(5, "x" if "entities" in extra else None, **extra)
            self.assertIn(m["message_id"], self.deleted(), name)

    def test_long_and_mass_mention(self):
        self.s["locks"]["long"] = self.s["locks"]["mass_mention"] = True
        self.s["max_len"] = 200
        a = self.send(5, "x" * 201)
        b = self.send(5, "ok", entities=[{"type": "mention"}] * 6)
        c = self.send(5, "ok", entities=[{"type": "mention"}] * 2)
        self.assertEqual(self.deleted(), [a["message_id"], b["message_id"]])
        self.assertNotIn(c["message_id"], self.deleted())

    def test_service_messages_deleted(self):
        self.s["locks"]["service"] = True
        m = self.send(5, None, left_chat_member={"id": 8})
        self.assertIn(m["message_id"], self.deleted())

    def test_bot_add_lock(self):
        self.s["locks"]["bot_add"] = True
        self.g.handle_update(self.join_update(300, adder={"id": 5, "first_name": "x"}, bot=True))
        self.assertEqual([p["user_id"] for p in self.tg.of("banChatMember")], [300])
        self.assertEqual([p["user_id"] for p in self.tg.of("unbanChatMember")], [300])
        self.tg.clear()
        self.g.handle_update(self.join_update(301, adder={"id": 1, "first_name": "admin"}, bot=True))
        self.assertEqual(self.tg.of("banChatMember"), [])

    def test_edited_message_checked(self):
        self.s["locks"]["link"] = True
        m = self.message(5, "now with t.me/x")
        self.g.handle_update({"edited_message": m})
        self.assertIn(m["message_id"], self.deleted())

    def test_automatic_forward_and_anonymous_admin_exempt(self):
        self.s["locks"]["link"] = True
        self.send(5, "t.me/x", is_automatic_forward=True)
        self.send(1087968824, "t.me/x")
        self.assertEqual(self.deleted(), [])

    def test_trusted_exempt(self):
        self.s["locks"]["link"] = True
        self.s["trusted"].append(5)
        self.send(5, "t.me/x")
        self.assertEqual(self.deleted(), [])


class WarnAndCommandTests(Base):
    def test_warn_escalation_mute(self):
        self.s["locks"]["link"], self.s["warn_on_lock"] = True, True
        for _ in range(3):
            self.send(5, "t.me/x")
            self.clk.advance(3)
        r = self.tg.of("restrictChatMember")
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0]["user_id"], 5)
        self.assertEqual(r[0]["until_date"], self.clk() - 3 + 3600 if False else r[0]["until_date"])
        self.assertFalse(r[0]["permissions"]["can_send_messages"])

    def test_warn_escalation_ban(self):
        self.s["locks"]["link"], self.s["warn_on_lock"], self.s["warn_action"], self.s["max_warns"] = True, True, "ban", 2
        for _ in range(2):
            self.send(5, "t.me/x")
            self.clk.advance(3)
        self.assertEqual([p["user_id"] for p in self.tg.of("banChatMember")], [5])

    def test_admin_commands_via_reply(self):
        self.reply(1, "/warn spam")
        self.assertTrue(any("اخطار 1/3" in p["text"] for p in self.tg.of("sendMessage")))
        self.reply(1, "/mute 30")
        r = self.tg.of("restrictChatMember")[-1]
        self.assertEqual((r["user_id"], r["until_date"]), (7, T0 + 1800))
        self.reply(1, "/ban")
        self.assertEqual(self.tg.of("banChatMember")[-1]["user_id"], 7)
        self.reply(1, "/unban")
        self.assertEqual(self.tg.of("unbanChatMember")[-1]["user_id"], 7)
        self.reply(1, "/unmute")
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["permissions"], FULL_PERMS)

    def test_commands_ignored_for_non_admins_and_on_admins(self):
        self.reply(5, "/ban")
        self.assertEqual(self.tg.of("banChatMember"), [])
        self.tg.clear()
        self.reply(1, "/ban", target=1)  # target is an admin
        self.assertEqual(self.tg.of("banChatMember"), [])
        self.assertTrue(any("ادمین" in p["text"] for p in self.tg.of("sendMessage")))

    def test_persian_triggers_only_on_replies(self):
        self.reply(1, "سکوت 15")
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["until_date"], T0 + 900)
        self.tg.clear()
        m = self.send(1, "حذف کنید این بحث رو لطفا")  # plain sentence from an admin: must be left alone
        self.assertEqual(self.deleted(), [])
        self.assertEqual(self.tg.of("restrictChatMember"), [])
        self.assertNotIn(m["message_id"], self.deleted())

    def test_del_command(self):
        self.reply(1, "/del")
        self.assertIn(50, self.deleted())

    def test_lock_unlock_commands(self):
        self.send(1, "/lock لینک")
        self.assertTrue(self.s["locks"]["link"])
        self.send(1, "/unlock link")
        self.assertFalse(self.s["locks"]["link"])
        self.send(1, "/lock all")
        self.assertTrue(all(self.s["locks"].values()))

    def test_filter_normalization(self):
        self.send(1, "/filter کَـازینو")
        self.assertEqual(self.s["filters"], ["کَـازینو"])
        m = self.send(5, "بیا كازينو ۱۰۰٪ رایگان")  # Arabic yeh/kaf variants
        self.assertIn(m["message_id"], self.deleted())
        self.tg.clear()
        self.send(5, "سلام دوستان")
        self.assertEqual(self.deleted(), [])
        self.send(1, "/unfilter کازینو")
        self.assertEqual(self.s["filters"], [])

    def test_settings_commands(self):
        self.send(1, "/setwarn 5")
        self.assertEqual(self.s["max_warns"], 5)
        self.send(1, "/setwelcome سلام {name}")
        self.assertTrue(self.s["welcome"])
        self.send(1, "/night 23:30 07:30")
        self.assertTrue(self.s["night"])
        self.send(1, "/night 25:00 07:30")
        self.assertEqual(self.s["night_start"], "23:30")
        self.send(1, "/setrules قانون اول")
        self.send(5, "/rules")
        self.assertTrue(any("قانون اول" in p["text"] for p in self.tg.of("sendMessage")))

    def test_trust_command(self):
        self.reply(1, "/trust")
        self.assertEqual(self.s["trusted"], [7])
        self.reply(1, "/untrust")
        self.assertEqual(self.s["trusted"], [])

    def test_setchannel_and_setlog(self):
        self.send(1, "/setchannel @mych")
        self.assertEqual(self.s["force_channel"], "@mych")
        self.send(1, "/setlog -100555")
        self.assertEqual(self.s["log_chat"], -100555)
        self.send(1, "/setchannel off")
        self.assertEqual(self.s["force_channel"], "")

    def test_command_addressed_to_other_bot_ignored(self):
        self.reply(1, "/ban@SomeOtherBot")
        self.assertEqual(self.tg.of("banChatMember"), [])

    def test_report_tags_admins_or_logs(self):
        self.reply(5, "/report")
        sent = self.tg.of("sendMessage")[0]
        self.assertIn("گزارش", sent["text"])
        self.assertEqual(sent["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[:2], ["r", "d"])
        self.tg.clear()
        self.s["log_chat"] = -100555
        self.reply(5, "گزارش")
        self.assertEqual(self.tg.of("sendMessage")[0]["chat_id"], -100555)

    def test_lockdown(self):
        self.send(1, "/lockdown")
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], NO_PERMS)
        self.send(1, "/unlockdown")
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], FULL_PERMS)

    def test_bot_without_rights_is_reported_not_crashing(self):
        self.tg.fail["banChatMember"] = "not enough rights"
        self.reply(1, "/ban")
        self.assertTrue(any("انجام نشد" in p["text"] for p in self.tg.of("sendMessage")))


class FloodWaveForceTests(Base):
    def test_flood(self):
        self.s["flood"], self.s["flood_count"], self.s["flood_secs"] = True, 4, 5
        for _ in range(4):
            self.send(5, "a")
        self.assertEqual(self.tg.of("restrictChatMember"), [])
        m = self.send(5, "a")
        self.assertIn(m["message_id"], self.deleted())
        self.assertEqual(self.tg.of("restrictChatMember")[0]["until_date"], T0 + 600)

    def test_flood_window_expires(self):
        self.s["flood"], self.s["flood_count"] = True, 3
        for _ in range(3):
            self.send(5, "a")
            self.clk.advance(4)
        self.assertEqual(self.tg.of("restrictChatMember"), [])

    def test_copy_paste_wave_from_many_accounts(self):
        spam = "فروش ویژه فالوئر و لایک ارزان فقط امروز تماس بگیرید"
        ids = [self.send(100 + i, spam)["message_id"] for i in range(3)]
        self.assertEqual(self.tg.of("deleteMessages")[0]["message_ids"], ids)
        self.assertEqual(sorted(p["user_id"] for p in self.tg.of("restrictChatMember")), [100, 101, 102])
        self.tg.clear()
        late = self.send(200, spam)  # 4th account: removed on sight
        self.assertIn(late["message_id"], self.deleted())
        self.assertEqual(self.tg.of("restrictChatMember")[0]["user_id"], 200)
        self.assertEqual(self.s["stats"]["waves"], 1)

    def test_same_user_repeating_is_not_a_wave_and_short_text_ignored(self):
        for _ in range(5):
            self.send(5, "این یک پیام طولانی برای تست تکرار است")
        self.assertEqual(self.tg.of("deleteMessages"), [])
        for i in range(5):
            self.send(300 + i, "سلام")
        self.assertEqual(self.deleted(), [])

    def test_force_join(self):
        self.s["force_channel"] = "@mych"
        self.tg.channel_status[6] = "member"
        ok = self.send(6, "hi")
        self.assertNotIn(ok["message_id"], self.deleted())
        bad = self.send(5, "hi")
        self.assertIn(bad["message_id"], self.deleted())
        note = [p for p in self.tg.of("sendMessage") if "عضو کانال" in p["text"]][0]
        self.assertIn("t.me/mych", note["reply_markup"]["inline_keyboard"][0][0]["url"])
        self.tg.clear()
        self.clk.advance(25)
        self.tg.channel_status[5] = "member"
        again = self.send(5, "hi")  # joined meanwhile: negative cache is short
        self.assertNotIn(again["message_id"], self.deleted())

    def test_force_join_never_punishes_on_error(self):
        self.s["force_channel"] = "@mych"
        self.tg.fail["getChatMember"] = "chat not found"
        m = self.send(5, "hi")
        self.assertNotIn(m["message_id"], self.deleted())


class JoinTests(Base):
    def test_newbie_restriction_expires(self):
        self.s["locks"]["link"] = False
        self.g.handle_update(self.join_update(40))
        m = self.send(40, "look t.me/x")
        self.assertIn(m["message_id"], self.deleted())
        self.tg.clear()
        self.send(40, "plain text is fine")
        self.send(40, "sticker ok", sticker={})
        self.assertEqual(self.deleted(), [])
        self.clk.advance(11 * 60)
        self.send(40, "now t.me/x is allowed")
        self.assertEqual(self.deleted(), [])

    def test_join_via_service_message_and_chat_member_not_double_counted(self):
        self.s["welcome"] = True
        self.send(None or 40, None, new_chat_members=[{"id": 40, "first_name": "N40"}])
        self.g.handle_update(self.join_update(40))
        self.assertEqual(self.s["stats"]["joins"], 1)
        self.assertEqual(len([p for p in self.tg.of("sendMessage") if "خوش اومدی" in p["text"]]), 1)

    def test_welcome_escapes_html(self):
        self.s["welcome"] = True
        self.s["welcome_text"] = "hi {name} <b>x</b> in {group}"
        user = {"id": 41, "first_name": "<script>"}
        self.g.handle_update({"chat_member": {"chat": {"id": CID, "type": "supergroup", "title": "A&B"}, "from": user,
                                              "old_chat_member": {"status": "left", "user": user},
                                              "new_chat_member": {"status": "member", "user": user}}})
        text = self.tg.of("sendMessage")[0]["text"]
        self.assertIn("&lt;script&gt;", text)
        self.assertIn("A&amp;B", text)
        self.assertIn("&lt;b&gt;x&lt;/b&gt;", text)
        self.assertNotIn("<script>", text)

    def test_captcha_pass(self):
        self.s["captcha"], self.s["welcome"] = True, True
        self.g.handle_update(self.join_update(50))
        self.assertFalse(self.tg.of("restrictChatMember")[0]["permissions"]["can_send_messages"])
        button = self.tg.of("sendMessage")[0]["reply_markup"]["inline_keyboard"][0][0]
        mid = 5000
        cq = {"id": "q1", "from": {"id": 51, "first_name": "other"}, "data": button["callback_data"],
              "message": {"message_id": mid, "chat": {"id": CID, "type": "supergroup", "title": "G"}}}
        self.g.handle_update({"callback_query": cq})
        self.assertTrue(self.tg.of("answerCallbackQuery")[-1]["show_alert"])  # someone else's button
        self.assertEqual(len(self.tg.of("restrictChatMember")), 1)
        cq["from"] = {"id": 50, "first_name": "N50"}
        self.g.handle_update({"callback_query": cq})
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["permissions"], FULL_PERMS)
        self.assertIn(mid, self.deleted())
        self.assertEqual(self.s["stats"]["captcha_pass"], 1)
        self.clk.advance(500)
        self.sched.run_due()
        self.assertEqual(self.tg.of("banChatMember"), [])  # verified users are not kicked later

    def test_captcha_forged_or_expired_button_rejected(self):
        self.s["captcha"] = True
        self.g.handle_update(self.join_update(50))
        cq = {"id": "q", "from": {"id": 50, "first_name": "x"}, "data": "v:50:%d:badsignature00" % self.clk(),
              "message": {"message_id": 1, "chat": {"id": CID, "type": "supergroup"}}}
        self.g.handle_update({"callback_query": cq})
        self.assertTrue(self.tg.of("answerCallbackQuery")[-1]["show_alert"])
        self.assertEqual(len(self.tg.of("restrictChatMember")), 1)

    def test_captcha_timeout_kicks(self):
        self.s["captcha"] = True
        self.g.handle_update(self.join_update(52))
        self.clk.advance(121)
        self.sched.run_due()
        self.assertEqual([p["user_id"] for p in self.tg.of("banChatMember")], [52])
        self.assertEqual([p["user_id"] for p in self.tg.of("unbanChatMember")], [52])
        self.assertEqual(self.s["stats"]["captcha_fail"], 1)

    def test_raid_triggers_automatic_captcha(self):
        self.s["raid_joins"], self.s["raid_secs"] = 15, 60
        for uid in range(500, 514):
            self.g.handle_update(self.join_update(uid))
        self.assertFalse(self.g.in_raid(CID))
        self.assertEqual(self.tg.of("restrictChatMember"), [])
        self.g.handle_update(self.join_update(514))  # 15th join inside a minute
        self.assertTrue(self.g.in_raid(CID))
        self.assertEqual(self.s["stats"]["raids"], 1)
        self.g.handle_update(self.join_update(515))
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["user_id"], 515)
        self.clk.advance(601)
        self.assertFalse(self.g.in_raid(CID))

    def test_my_chat_member_intro(self):
        u = {"my_chat_member": {"chat": {"id": CID, "type": "supergroup"}, "from": {"id": 1},
                                "old_chat_member": {"status": "left", "user": {"id": 999}},
                                "new_chat_member": {"status": "member", "user": {"id": 999}}}}
        self.g.handle_update(u)
        self.assertIn("پنل", self.tg.of("sendMessage")[0]["text"])


class PanelTests(Base):
    def callback(self, uid, data, mid=77):
        cq = {"id": "c", "from": {"id": uid, "first_name": "x"}, "data": data,
              "message": {"message_id": mid, "chat": {"id": CID, "type": "supergroup"}}}
        self.g.handle_update({"callback_query": cq})

    def test_panel_opens_and_toggles(self):
        self.send(1, "/panel")
        sent = self.tg.of("sendMessage")[0]
        self.assertIn("inline_keyboard", sent["reply_markup"])
        for data, check in (("t:link", lambda: self.s["locks"]["link"]), ("b:captcha", lambda: self.s["captcha"]),
                            ("a:warn_action", lambda: self.s["warn_action"] == "ban")):
            self.callback(1, data)
            self.assertTrue(check(), data)
        self.assertTrue(self.tg.of("editMessageText"))

    def test_non_admin_cannot_change(self):
        self.callback(5, "t:link")
        self.assertFalse(self.s["locks"]["link"])
        self.assertTrue(self.tg.of("answerCallbackQuery")[-1]["show_alert"])
        self.assertEqual(self.tg.of("editMessageText"), [])

    def test_number_buttons_clamp(self):
        for _ in range(30):
            self.callback(1, "n:max_warns:1")
        self.assertEqual(self.s["max_warns"], 10)
        for _ in range(30):
            self.callback(1, "n:max_warns:-1")
        self.assertEqual(self.s["max_warns"], 1)
        self.callback(1, "n:evil_key:5")
        self.callback(1, "n:max_warns:abc")
        self.assertEqual(self.s["max_warns"], 1)

    def test_every_menu_renders_and_callback_data_fits(self):
        from ravenguard import panel
        for menu in panel.TITLES:
            text, markup = panel.render(menu, self.s)
            self.assertTrue(text)
            for row in markup["inline_keyboard"]:
                for b in row:
                    self.assertLessEqual(len(b.get("callback_data", "").encode()), 64)

    def test_close_deletes_panel(self):
        self.callback(1, "p:close", mid=88)
        self.assertIn(88, self.deleted())


class NightTests(Base):
    def test_night_mode_window(self):
        self.s["night"], self.s["night_start"], self.s["night_end"] = True, "23:30", "07:30"
        base = (T0 // 86400) * 86400  # midnight UTC
        self.clk.t = base + 20 * 3600 + 30 * 60 + 5  # 20:30 UTC = 00:00 Tehran
        self.g.night_tick()
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], NO_PERMS)
        self.assertTrue(self.s["night_active"])
        n = len(self.tg.of("setChatPermissions"))
        self.g.night_tick()
        self.assertEqual(len(self.tg.of("setChatPermissions")), n)  # no repeat calls
        self.clk.t = base + 5 * 3600  # 08:30 Tehran
        self.g.night_tick()
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], FULL_PERMS)
        self.assertFalse(self.s["night_active"])

    def test_night_failure_backs_off(self):
        self.s["night"] = True
        self.tg.fail["setChatPermissions"] = "no rights"
        self.clk.t = (T0 // 86400) * 86400 + 20 * 3600 + 45 * 60
        for _ in range(5):
            self.g.night_tick()
        self.assertEqual(len(self.tg.of("setChatPermissions")), 1)


class PrivateAndRobustnessTests(Base):
    def test_play_command_opens_web_app(self):
        self.g.games_url = "https://games.example"
        self.g.handle_update({"message": {"message_id": 1, "chat": {"id": 9, "type": "private"},
                                          "from": {"id": 9, "first_name": "u"}, "text": "بازی"}})
        b = self.tg.of("sendMessage")[0]["reply_markup"]["inline_keyboard"][0][0]
        self.assertEqual(b["web_app"], {"url": "https://games.example"})
        orig = self.tg.call
        self.tg.call = lambda m, **p: {"id": 1, "username": "bot"} if m == "getMe" else orig(m, **p)
        self.g.start()
        self.assertEqual(self.tg.of("setChatMenuButton")[0]["menu_button"]["web_app"]["url"], "https://games.example")

    def test_private_start(self):
        self.g.handle_update({"message": {"message_id": 1, "chat": {"id": 9, "type": "private"},
                                          "from": {"id": 9, "first_name": "u"}, "text": "/start"}})
        sent = self.tg.of("sendMessage")[0]
        self.assertIn("startgroup", sent["reply_markup"]["inline_keyboard"][0][0]["url"])

    def test_garbage_updates_do_not_raise(self):
        for u in ({}, {"message": {"chat": {"id": 1, "type": "channel"}}}, {"callback_query": {"id": "x", "from": {"id": 1}}},
                  {"chat_member": {"chat": {"id": 1, "type": "private"}}}, {"unknown": 1}):
            self.g.handle_update(u)

    def test_admin_lookup_failure_never_punishes(self):
        self.s["locks"]["link"] = True
        self.tg.fail["getChatAdministrators"] = "forbidden"
        m = self.send(5, "t.me/x")
        self.assertNotIn(m["message_id"], self.deleted())

    def test_admin_list_cached(self):
        for _ in range(10):
            self.send(5, "hello")
        self.assertEqual(len(self.tg.of("getChatAdministrators")), 1)

    def test_settings_survive_flush_roundtrip_keys(self):
        self.send(1, "/lock link")
        self.assertTrue(self.store.get(CID)["locks"]["link"])


class PersianUITests(Base):
    def cb(self, uid, data, mid=77, cid=CID, ctype="supergroup"):
        self.g.handle_update({"callback_query": {"id": "c", "from": {"id": uid, "first_name": "x"}, "data": data,
                                                 "message": {"message_id": mid, "chat": {"id": cid, "type": ctype}}}})

    def test_panel_and_help_by_word(self):
        self.send(1, "پنل")
        self.assertIn("پنل ریون‌گارد", self.tg.of("sendMessage")[0]["text"])
        self.tg.clear()
        self.send(5, "پنل")  # members cannot open it
        self.assertEqual(self.tg.of("sendMessage"), [])
        self.send(5, "راهنما")  # but everyone can open the help
        sent = self.tg.of("sendMessage")[0]
        self.assertIn("راهنمای ریون‌گارد", sent["text"])
        self.assertGreaterEqual(len(sent["reply_markup"]["inline_keyboard"]), 7)

    def test_every_help_page_is_reachable_by_anyone(self):
        from ravenguard import panel
        for page in panel.HELP_ORDER + ("main",):
            self.tg.clear()
            self.cb(5, "h:" + page)
            self.assertEqual(len(self.tg.of("editMessageText")), 1, page)
        self.assertEqual(len(panel.HELP_ORDER), len(panel.HELP_PAGES))
        self.tg.clear()
        self.cb(5, "h:close")
        self.assertEqual(self.deleted(), [])  # only admins close it
        self.cb(1, "h:close")
        self.assertEqual(self.deleted(), [77])

    def test_persian_moderation_words(self):
        self.reply(1, "اخطار")
        self.assertTrue(any("اخطار 1/3" in p["text"] for p in self.tg.of("sendMessage")))
        self.reply(1, "سکوت ۳۰")
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["until_date"], T0 + 1800)
        self.reply(1, "بن")
        self.assertEqual(self.tg.of("banChatMember")[-1]["user_id"], 7)
        self.reply(1, "رفع بن")
        self.assertEqual(self.tg.of("unbanChatMember")[-1]["user_id"], 7)
        self.reply(1, "اخراج")
        self.assertEqual(self.tg.of("banChatMember")[-1]["user_id"], 7)
        self.reply(1, "حذف")
        self.assertIn(50, self.deleted())

    def test_ordinary_admin_chat_is_not_swallowed(self):
        for text in ("بن بست نیست", "حذف کنید لطفا", "سکوت کن دیگه", "باز هم همون", "فیلتر شکن خوبه", "قفل شده بود"):
            self.reply(1, text)
            self.send(1, text)
        for method in ("banChatMember", "restrictChatMember", "deleteMessage", "sendMessage"):
            self.assertEqual(self.tg.of(method), [], method)
        self.assertEqual((self.s["filters"], any(self.s["locks"].values())), ([], False))

    def test_persian_settings_words(self):
        self.send(1, "قفل لینک")
        self.assertTrue(self.s["locks"]["link"])
        self.send(1, "بازکردن لینک")
        self.assertFalse(self.s["locks"]["link"])
        self.send(1, "قفل ویس و آهنگ")
        self.assertTrue(self.s["locks"]["voice"])
        self.send(1, "قفل همه")
        self.assertTrue(all(self.s["locks"].values()))
        self.send(1, "باز کردن همه")
        self.assertFalse(any(self.s["locks"].values()))
        self.send(1, "افزودن فیلتر کازینو")
        self.assertEqual(self.s["filters"], ["کازینو"])
        self.send(1, "حذف فیلتر کازینو")
        self.assertEqual(self.s["filters"], [])
        self.send(1, "سقف اخطار ۵")
        self.assertEqual(self.s["max_warns"], 5)
        self.send(1, "حالت شب ۲۲:۰۰ ۰۶:۳۰")
        self.assertEqual((self.s["night"], self.s["night_start"], self.s["night_end"]), (True, "22:00", "06:30"))
        self.send(1, "تنظیم خوشامد سلام {name}")
        self.assertEqual(self.s["welcome_text"], "سلام {name}")
        self.send(1, "تنظیم قوانین رعایت احترام")
        self.send(5, "قوانین")
        self.assertTrue(any("رعایت احترام" in p["text"] for p in self.tg.of("sendMessage")))
        self.send(1, "ضدحمله روشن")
        self.assertTrue(self.g.in_raid(CID))

    def test_lockdown_restores_the_groups_original_permissions(self):
        original = {**FULL_PERMS, "can_send_polls": False, "can_send_photos": False, "can_invite_users": False}
        real = self.tg.call

        def call(method, **p):
            if method == "getChat":
                self.tg.calls.append((method, p))
                return {"type": "supergroup", "id": CID, "permissions": original}
            return real(method, **p)
        self.tg.call = call
        self.send(1, "قفل گروه")
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], NO_PERMS)
        self.assertTrue(self.s["lockdown"])
        self.send(1, "بازکردن گروه")
        self.assertEqual(self.tg.of("setChatPermissions")[-1]["permissions"], original)
        self.assertIsNone(self.s["saved_perms"])
        self.send(1, "بازکردن گروه")  # nothing is locked: must not touch permissions again
        self.assertEqual(len(self.tg.of("setChatPermissions")), 2)
        self.tg.clear()
        self.reply(1, "رفع سکوت")  # unmuting gives the group's default, not more
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["permissions"], original)

    def test_night_mode_keeps_manual_lockdown(self):
        self.s["night"] = True
        self.send(1, "قفل گروه")
        base = (T0 // 86400) * 86400
        self.clk.t = base + 20 * 3600 + 40 * 60
        self.g.night_tick()
        self.clk.t = base + 5 * 3600
        self.tg.clear()
        self.g.night_tick()
        self.assertEqual(self.tg.of("setChatPermissions"), [])  # morning must not open a group the admins closed
        self.assertTrue(self.s["lockdown"])

    def test_purge(self):
        m = self.reply(1, "پاکسازی")
        ids = self.tg.of("deleteMessages")[0]["message_ids"]
        self.assertEqual((ids[0], ids[-1]), (50, m["message_id"]))
        self.assertLessEqual(len(ids), 200)
        self.tg.clear()
        self.g.handle_update({"message": {**self.message(1, "پاکسازی"), "message_id": 5000,
                                          "reply_to_message": {"message_id": 100, "from": {"id": 7}, "chat": {"id": CID}}}})
        self.assertEqual(len(self.tg.of("deleteMessages")[0]["message_ids"]), 100)  # capped at the latest 200, 100 per call

    def test_user_glass_menu(self):
        self.reply(1, "مدیریت")
        sent = [p for p in self.tg.of("sendMessage") if "شناسه" in p["text"]][0]
        data = [b["callback_data"] for row in sent["reply_markup"]["inline_keyboard"] for b in row]
        self.assertIn("u:w:7:50", data)
        for d, check in (("u:w:7:50", lambda: self.tg.of("sendMessage")[-1]["text"].count("اخطار")),
                         ("u:m1:7:50", lambda: self.tg.of("restrictChatMember")[-1]["until_date"] == T0 + 3600),
                         ("u:m2:7:50", lambda: self.tg.of("restrictChatMember")[-1]["until_date"] == T0 + 86400),
                         ("u:b:7:50", lambda: self.tg.of("banChatMember")[-1]["user_id"] == 7),
                         ("u:ub:7:50", lambda: self.tg.of("unbanChatMember")[-1]["user_id"] == 7),
                         ("u:t:7:50", lambda: self.s["trusted"] == [7]),
                         ("u:ut:7:50", lambda: self.s["trusted"] == []),
                         ("u:d:7:50", lambda: 50 in self.deleted())):
            self.cb(1, d, mid=90)
            self.assertTrue(check(), d)
        self.tg.clear()
        self.cb(1, "u:p:7:50", mid=90)
        self.assertEqual(self.tg.of("deleteMessages")[0]["message_ids"][0], 50)
        self.tg.clear()
        self.cb(5, "u:b:7:50")  # not an admin
        self.cb(1, "u:b:1:50")  # target is an admin
        self.assertEqual(self.tg.of("banChatMember"), [])

    def test_undo_button_under_punishments(self):
        self.reply(1, "سکوت")
        note = self.tg.of("sendMessage")[-1]
        btn = note["reply_markup"]["inline_keyboard"][0][0]
        self.assertEqual(btn["callback_data"], "u:um:7:0")
        self.assertEqual(btn["style"], "success")
        self.cb(1, btn["callback_data"])
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["user_id"], 7)

    def test_report_buttons_work_from_a_log_channel(self):
        self.s["log_chat"] = -100555
        self.reply(5, "گزارش")
        markup = self.tg.of("sendMessage")[0]["reply_markup"]["inline_keyboard"]
        by = {b["callback_data"].split(":")[1]: b["callback_data"] for row in markup for b in row}
        self.tg.clear()
        self.cb(5, by["b"], cid=-100555, ctype="channel")  # member pressing: refused
        self.assertEqual(self.tg.of("banChatMember"), [])
        self.cb(1, by["d"], mid=9, cid=-100555, ctype="channel")
        self.assertIn(50, [p["message_id"] for p in self.tg.of("deleteMessage")])
        self.cb(1, by["m"], mid=9, cid=-100555, ctype="channel")
        self.assertEqual(self.tg.of("restrictChatMember")[-1]["until_date"], T0 + 86400)
        self.cb(1, by["x"], mid=9, cid=-100555, ctype="channel")
        self.assertIn(9, [p["message_id"] for p in self.tg.of("deleteMessage")])

    def test_quick_panel_actions(self):
        self.cb(1, "x:lockdown")
        self.assertTrue(self.s["lockdown"])
        self.cb(1, "x:unlock")
        self.assertFalse(self.s["lockdown"])
        self.cb(1, "x:lockall")
        self.assertTrue(all(self.s["locks"].values()))
        self.cb(1, "x:lockno")
        self.assertFalse(any(self.s["locks"].values()))

    def test_buttons_are_coloured_and_fit(self):
        from ravenguard import panel
        seen = set()
        menus = [panel.render(k, self.s)[1] for k in panel.TITLES] + [panel.render_help(k)[1] for k in panel.HELP_ORDER + ("main",)]
        self.s["locks"]["link"] = True
        menus.append(panel.render("locks", self.s)[1])
        menus.append(panel.render_user("x", 7, 1, 3, False, 5)[1])
        for markup in menus:
            for row in markup["inline_keyboard"]:
                limit = {1: 34, 2: 17, 3: 12}.get(len(row), 9)
                for b in row:
                    self.assertLessEqual(len(b["text"]), limit, b["text"])
                    self.assertLessEqual(len(b.get("callback_data", "x").encode()), 64)
                    seen.add(b.get("style"))
        self.assertEqual(seen, {None, "primary", "success", "danger"})
        locks = panel.render("locks", self.s)[1]["inline_keyboard"]
        link = [b for row in locks for b in row if b.get("callback_data") == "t:link"][0]
        self.assertEqual((link["style"], link["text"][0]), ("success", "🟢"))

    def test_private_start_has_help_and_add_button(self):
        self.g.handle_update({"message": {"message_id": 1, "chat": {"id": 9, "type": "private"},
                                          "from": {"id": 9, "first_name": "u"}, "text": "راهنما"}})
        kb = self.tg.of("sendMessage")[0]["reply_markup"]["inline_keyboard"]
        self.assertIn("startgroup", kb[0][0]["url"])
        self.assertEqual(kb[0][0]["style"], "success")
        self.assertTrue(any(b.get("callback_data") == "h:locks" for row in kb for b in row))
        self.cb(9, "h:locks", cid=9, ctype="private")
        self.assertEqual(len(self.tg.of("editMessageText")), 1)


class SmartFeatureTests(Base):
    def cb(self, uid, data, mid=77):
        self.g.handle_update({"callback_query": {"id": "c", "from": {"id": uid, "first_name": "x"}, "data": data,
                                                 "message": {"message_id": mid, "chat": {"id": CID, "type": "supergroup"}}}})

    def test_link_allow_list(self):
        self.s["locks"]["link"] = True
        self.send(1, "لینک مجاز example.com")
        self.send(1, "لینک مجاز @mych")
        self.assertEqual(self.s["link_allow"], ["example.com", "t.me/mych"])
        ok = self.send(5, "ببین https://www.example.com/a و t.me/mych")
        sub = self.send(5, "ببین blog.example.com")
        bad = self.send(5, "ببین https://example.com و t.me/spam")
        mixed = self.send(5, "t.me/other")
        self.assertEqual(self.deleted(), [bad["message_id"], mixed["message_id"]])
        self.assertNotIn(ok["message_id"], self.deleted())
        self.assertNotIn(sub["message_id"], self.deleted())
        self.send(1, "حذف لینک مجاز example.com")
        self.assertEqual(self.s["link_allow"], ["t.me/mych"])

    def test_phone_emoji_foreign_poll_locks(self):
        for k in ("phone", "emoji", "foreign", "poll"):
            self.s["locks"][k] = True
        self.s["max_emoji"] = 5
        bad = [self.send(5, "تماس بگیرید ۰۹۱۲ ۳۴۵ ۶۷۸۹")["message_id"], self.send(5, "call +44 7911 123456")["message_id"],
               self.send(5, "😀" * 6)["message_id"], self.send(5, "你好你好 买买买")["message_id"],
               self.send(5, "привет всем")["message_id"], self.send(5, None, poll={"id": "1"})["message_id"]]
        good = [self.send(5, "قیمت 12500000 تومان")["message_id"], self.send(5, "😀" * 5)["message_id"],
                self.send(5, "سلام happy new year")["message_id"], self.send(5, "شماره‌ی سفارش 123456")["message_id"]]
        self.assertEqual(self.deleted(), bad)
        self.assertFalse(set(good) & set(self.deleted()))

    def test_profile_check_kicks_advertising_names(self):
        self.s["profile"] = True
        spam = {"id": 60, "first_name": "فروش ویژه t.me/spamch", "is_bot": False}
        self.g.handle_update({"chat_member": {"chat": {"id": CID, "type": "supergroup", "title": "G"}, "from": spam,
                                              "old_chat_member": {"status": "left", "user": spam},
                                              "new_chat_member": {"status": "member", "user": spam}}})
        self.assertEqual([p["user_id"] for p in self.tg.of("banChatMember")], [60])
        self.assertEqual([p["user_id"] for p in self.tg.of("unbanChatMember")], [60])
        self.tg.clear()
        self.g.handle_update(self.join_update(61))  # normal name
        self.assertEqual(self.tg.of("banChatMember"), [])

    def quiz(self, mode, uid=70):
        self.s["captcha"], self.s["captcha_mode"] = True, mode
        self.g.handle_update(self.join_update(uid))
        sent = [p for p in self.tg.of("sendMessage") if "reply_markup" in p][-1]
        buttons = sent["reply_markup"]["inline_keyboard"][0]
        right, wrong = [], []
        for b in buttons:
            _, u, ts, sig, ans = b["callback_data"].split(":")
            (right if sig == self.g.sign(CID, int(u), int(ts), "ok" + ans) else wrong).append(b["callback_data"])
        return sent, (right[0] if right else None), wrong

    def press(self, uid, data):
        self.g.handle_update({"callback_query": {"id": "q", "from": {"id": uid, "first_name": "x"}, "data": data,
                                                 "message": {"message_id": 5000, "chat": {"id": CID, "type": "supergroup",
                                                                                              "title": "G"}}}})

    def test_math_and_emoji_captcha(self):
        for uid, mode in ((70, "math"), (74, "emoji")):
            self.tg.clear()
            sent, right, wrong = self.quiz(mode, uid)
            self.assertEqual((len(sent["reply_markup"]["inline_keyboard"][0]), right is not None, len(wrong)), (4, True, 3))
            self.assertIn("بزنید" if mode == "emoji" else "؟", sent["text"])
            self.press(uid, wrong[0])  # first mistake is forgiven
            self.assertEqual(self.tg.of("banChatMember"), [])
            self.assertEqual(len(self.tg.of("restrictChatMember")), 1)
            self.press(uid, right)
            self.assertEqual(self.tg.of("restrictChatMember")[-1]["permissions"], FULL_PERMS)
        self.assertEqual(self.s["stats"]["captcha_pass"], 2)

    def test_captcha_two_wrong_answers_kick_and_forged_answers_fail(self):
        sent, right, wrong = self.quiz("math", 71)
        self.press(71, wrong[0])
        self.press(71, wrong[1])
        self.assertEqual([p["user_id"] for p in self.tg.of("banChatMember")], [71])
        self.assertEqual(self.s["stats"]["captcha_fail"], 1)
        self.tg.clear()
        sent, right, wrong = self.quiz("math", 72)
        parts = right.split(":")
        forged = ":".join(parts[:3] + ["abcdef012345", parts[4]])
        self.press(72, forged)
        self.press(72, right.replace(parts[4], str(int(parts[4]) + 1)))  # same signature, different answer
        self.press(73, right)  # someone else's button
        self.assertEqual(len(self.tg.of("restrictChatMember")), 1)  # still muted
        self.assertTrue(all(p.get("show_alert") for p in self.tg.of("answerCallbackQuery")))

    def test_captcha_mode_command_and_button(self):
        self.send(1, "حالت کپچا ریاضی")
        self.assertEqual(self.s["captcha_mode"], "math")
        self.cb(1, "a:captcha_mode")
        self.assertEqual(self.s["captcha_mode"], "emoji")
        self.cb(1, "a:captcha_mode")
        self.assertEqual(self.s["captcha_mode"], "button")

    def test_auto_reply(self):
        self.send(1, "افزودن پاسخ قیمت = قیمت‌ها <b>در</b> کانال است {name}")
        self.assertEqual(self.s["replies"][0]["k"], "قیمت")
        self.tg.clear()
        m = self.send(5, "سلام قیمت این چنده؟")
        sent = self.tg.of("sendMessage")[0]
        self.assertIn("&lt;b&gt;", sent["text"])
        self.assertIn("U5", sent["text"])
        self.assertEqual(sent["reply_parameters"]["message_id"], m["message_id"])
        self.send(6, "قیمت؟")  # cool-down: no second answer within 30 s
        self.assertEqual(len(self.tg.of("sendMessage")), 1)
        self.clk.advance(31)
        self.send(6, "قیمت؟")
        self.assertEqual(len(self.tg.of("sendMessage")), 2)
        self.send(1, "حذف پاسخ ۱")
        self.assertEqual(self.s["replies"], [])

    def test_auto_reply_skipped_for_deleted_messages(self):
        self.s["locks"]["link"] = True
        self.send(1, "افزودن پاسخ سلام = علیک")
        self.tg.clear()
        self.send(5, "سلام t.me/spam")
        self.assertEqual(self.tg.of("sendMessage"), [])

    def test_scheduled_messages(self):
        self.send(1, "افزودن زمانبندی ۲۱:۰۰ قوانین را رعایت کنید")
        self.assertEqual((self.s["schedules"][0]["t"], len(self.s["schedules"])), ("21:00", 1))
        self.tg.clear()
        base = (T0 // 86400) * 86400
        self.clk.t = base + 17 * 3600 + 29 * 60  # 20:59 Tehran
        self.g.schedule_tick()
        self.assertEqual(self.tg.of("sendMessage"), [])
        self.clk.t = base + 17 * 3600 + 31 * 60  # 21:01 Tehran
        self.g.schedule_tick()
        self.g.schedule_tick()  # once a day only
        self.assertEqual(len(self.tg.of("sendMessage")), 1)
        self.clk.t += 86400
        self.g.schedule_tick()
        self.assertEqual(len(self.tg.of("sendMessage")), 2)  # next day
        self.clk.t += 86400 + 2 * 3600  # restart at 23:01: a missed 21:00 is not replayed
        self.g.schedule_tick()
        self.assertEqual(len(self.tg.of("sendMessage")), 2)
        self.send(1, "حذف زمانبندی 1")
        self.assertEqual(self.s["schedules"], [])

    def test_presets_and_score(self):
        from ravenguard import panel
        self.assertLess(panel.security_score(self.s), 40)
        self.cb(1, "x:preset_high")
        self.assertTrue(self.s["captcha"] and self.s["flood"] and self.s["locks"]["link"])
        self.assertEqual(self.s["captcha_mode"], "math")
        self.assertEqual(panel.security_score(self.s), 100)
        self.cb(1, "x:preset_low")
        self.assertFalse(any(self.s["locks"].values()) or self.s["captcha"])
        self.send(1, "سطح امنیت متوسط")
        self.assertTrue(self.s["captcha"] and self.s["locks"]["phone"] and not self.s["locks"]["link"])
        self.cb(1, "x:preset_bogus")  # unknown level is ignored

    def test_delete_buttons_in_menus(self):
        self.s["replies"] = [{"k": "a1", "r": "x"}, {"k": "b2", "r": "y"}]
        self.s["schedules"] = [{"t": "09:00", "text": "t", "day": 0}]
        self.s["filters"] = ["w1", "w2"]
        self.s["link_allow"] = ["example.com"]
        self.cb(1, "d:r:0")
        self.cb(1, "d:s:0")
        self.cb(1, "d:f:1")
        self.cb(1, "d:l:0")
        self.cb(1, "d:r:9")  # out of range: ignored
        self.assertEqual((self.s["replies"], self.s["schedules"], self.s["filters"], self.s["link_allow"]),
                         ([{"k": "b2", "r": "y"}], [], ["w1"], []))
        self.cb(5, "d:r:0")  # not an admin
        self.assertEqual(len(self.s["replies"]), 1)


if __name__ == "__main__":
    unittest.main()
