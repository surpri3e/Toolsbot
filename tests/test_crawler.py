import asyncio
import unittest

from tools.crawler.menu_crawl import Btn, Crawler, Page, render


class FakeBot:
    """A menu tree: page -> (text, [[(label, target)]]); target 'toggle:<key>' flips a switch, 'alert:<txt>' only toasts."""

    TREE = {
        "main": ("راهنمای اصلی", [[("قفل‌ها", "locks"), ("تنظیمات", "settings")], [("بستن", "close")], [("آدرس", "url")]]),
        "locks": ("بخش قفل‌ها", [[("لینک", "toggle:link"), ("هشتگ", "toggle:tag")], [("فیلم", "film")], [("بازگشت", "main")]]),
        "film": ("قفل فیلم\nدستور: قفل فیلم", [[("اعلام", "alert:انجام شد")], [("بازگشت", "locks")]]),
        "settings": ("تنظیمات", [[("پیشرفته", "adv"), ("درباره", "about")], [("بازگشت", "main")]]),
        "about": ("درباره‌ی ربات", [[("بازگشت", "settings")]]),
        "adv": ("پیشرفته", [[("خداحافظی", "bye")]]),  # no Back button: forces a replay from the root
        "bye": ("پیام خداحافظی", [[("بازگشت", "adv")]]),
    }

    def __init__(self):
        self.msgs, self.next_id, self.switch, self.presses, self.roots = {}, 1, {"link": True, "tag": False}, [], 0

    def page(self, name):
        text, rows = self.TREE[name]
        out = []
        for row in rows:
            r = []
            for label, target in row:
                if target.startswith("toggle:"):
                    label = ("✓ " if self.switch[target[7:]] else "") + label
                r.append(Btn(label, "url" if target == "url" else "cb"))
            out.append(r)
        return Page(text, out)

    async def root(self):
        self.roots += 1
        mid, self.next_id = self.next_id, self.next_id + 1
        self.msgs[mid] = "main"
        return mid, self.page("main")

    async def get(self, mid):
        return self.page(self.msgs[mid])

    async def press(self, mid, i, j):
        name = self.msgs[mid]
        label, target = self.TREE[name][1][i][j]
        self.presses.append(label)
        if target.startswith("toggle:"):
            self.switch[target[7:]] = not self.switch[target[7:]]
            return None
        if target.startswith("alert:"):
            return target[6:]
        if target == "close":
            raise AssertionError("must never press a close button")
        self.msgs[mid] = target
        return None


class CrawlerTests(unittest.TestCase):
    def run_crawl(self, **kw):
        bot = FakeBot()
        crawler = Crawler(bot, log=lambda *_: None, **kw)
        return bot, asyncio.run(crawler.run())

    def test_visits_every_reachable_page_once(self):
        bot, nodes = self.run_crawl()
        paths = [" > ".join(n["path"]) for n in nodes]
        self.assertEqual(sorted(paths), sorted(["", "قفل‌ها", "قفل‌ها > فیلم", "تنظیمات", "تنظیمات > درباره", "تنظیمات > پیشرفته",
                                                "تنظیمات > پیشرفته > خداحافظی"]))
        self.assertNotIn("بستن", bot.presses)

    def test_toggles_are_reported_and_restored(self):
        bot, nodes = self.run_crawl()
        locks = [n for n in nodes if n["path"] == ["قفل‌ها"]][0]
        self.assertTrue(any("on/off" in x for x in locks["notes"]))
        self.assertEqual(bot.switch, {"link": True, "tag": False})  # the group is left as it was found

    def test_toast_alerts_are_captured(self):
        _, nodes = self.run_crawl()
        film = [n for n in nodes if n["path"] == ["قفل‌ها", "فیلم"]][0]
        self.assertTrue(any("انجام شد" in x for x in film["notes"]))

    def test_replay_from_root_when_there_is_no_back_button(self):
        bot, nodes = self.run_crawl()
        self.assertGreater(bot.roots, 1)
        self.assertIn("پیام خداحافظی", [n["text"] for n in nodes])

    def test_limits(self):
        _, nodes = self.run_crawl(max_depth=1)
        self.assertEqual({len(n["path"]) for n in nodes}, {0, 1})
        _, nodes = self.run_crawl(max_nodes=2)
        self.assertEqual(len(nodes), 2)

    def test_render_is_readable_persian_text(self):
        _, nodes = self.run_crawl()
        text = render(nodes)
        self.assertIn("مسیر: منوی اصلی", text)
        self.assertIn("مسیر: قفل‌ها > فیلم", text)
        self.assertIn("دکمه‌ها:", text)


if __name__ == "__main__":
    unittest.main()
