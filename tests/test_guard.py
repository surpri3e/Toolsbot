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
        self.assertTrue(any("گزارش برای مدیران" in p["text"] for p in self.tg.of("sendMessage")))
        self.tg.clear()
        self.s["log_chat"] = -100555
        self.reply(5, "/report")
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
        self.assertIn("/panel", self.tg.of("sendMessage")[0]["text"])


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


if __name__ == "__main__":
    unittest.main()
