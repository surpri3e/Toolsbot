"""Depth-first walk through an inline-keyboard menu (pure asyncio, no Telegram library).

A *driver* supplies three coroutines, so the walk can be tested without a network:
    root()            -> (message_id, Page)   send the help command and return the bot's menu message
    get(mid)          -> Page                 re-read what the message shows now
    press(mid, i, j)  -> str | None           press button (row i, column j); returns the toast text if any
"""
import hashlib
import re
from dataclasses import dataclass, field

SKIP = ("بستن", "پاکسازی", "ترک", "خروج", "حذف همه", "ریست", "close", "reset", "leave")
BACK = ("بازگشت", "برگشت", "back", "صفحه قبل", "صفحه‌ی قبل")
MARKS = re.compile("[✓✔✅☑❌✖🔘🔴🟢🟡⚪⬜☒‌️]")


@dataclass
class Btn:
    text: str
    kind: str = "cb"  # cb = callback button, url = link, other


@dataclass
class Page:
    text: str
    rows: list = field(default_factory=list)  # list[list[Btn]]

    def labels(self):
        return [b.text for row in self.rows for b in row]

    def sig(self):
        return hashlib.md5((self.text + "\x00" + "\x01".join(self.labels())).encode()).hexdigest()

    def shape(self):
        """Same page ignoring ✓/❌ marks: a toggle changes the marks, not the page."""
        t = MARKS.sub("", self.text)
        return hashlib.md5((t + "\x00" + "\x01".join(MARKS.sub("", x).strip() for x in self.labels())).encode()).hexdigest()


def is_back(label):
    low = label.casefold()
    return any(w in low for w in BACK)


def skipped(label):
    low = label.casefold()
    return any(w in low for w in SKIP)


class Crawler:
    def __init__(self, driver, max_depth=6, max_nodes=400, log=print):
        self.d, self.max_depth, self.max_nodes, self.log = driver, max_depth, max_nodes, log
        self.mid = None
        self.seen = set()
        self.nodes = []  # dicts: path, text, buttons, notes

    async def run(self):
        self.mid, page = await self.d.root()
        await self.visit(page, [])
        return self.nodes

    async def visit(self, page, path):
        sg = page.sig()
        if sg in self.seen or len(self.nodes) >= self.max_nodes:
            return
        self.seen.add(sg)
        node = {"path": list(path), "text": page.text, "buttons": page.labels(), "notes": []}
        self.nodes.append(node)
        self.log(f"NODE {' > '.join(path) or 'root'}: {page.text[:120]!r} | {page.labels()}")
        if len(path) >= self.max_depth:
            return
        for i, row in enumerate(page.rows):
            for j, b in enumerate(row):
                if b.kind != "cb" or skipped(b.text) or is_back(b.text):
                    continue
                if not await self.restore(page, path):
                    node["notes"].append(f"could not return to this page before «{b.text}»")
                    return
                answer = await self.d.press(self.mid, i, j)
                after = await self.d.get(self.mid)
                if answer:
                    node["notes"].append(f"«{b.text}» → alert: {answer}")
                if after.sig() == sg:
                    continue
                if after.shape() == page.shape():  # a toggle: note it and flip it back
                    node["notes"].append(f"«{b.text}» is an on/off switch")
                    await self.d.press(self.mid, i, j)
                    continue
                await self.visit(after, path + [b.text])

    async def restore(self, page, path):
        """Make the message show `page` again: Back button first, then replay from a fresh root."""
        want = page.sig()
        cur = await self.d.get(self.mid)
        for _ in range(4):
            if cur.sig() == want:
                return True
            back = self.find_back(cur)
            if back is None:
                break
            await self.d.press(self.mid, *back)
            cur = await self.d.get(self.mid)
        if cur.sig() == want:
            return True
        self.mid, cur = await self.d.root()
        for label in path:
            at = self.find(cur, label)
            if at is None:
                return False
            await self.d.press(self.mid, *at)
            cur = await self.d.get(self.mid)
        return cur.sig() == want

    @staticmethod
    def find(page, label):
        for i, row in enumerate(page.rows):
            for j, b in enumerate(row):
                if b.kind == "cb" and b.text == label:
                    return i, j
        return None

    @staticmethod
    def find_back(page):
        for i, row in enumerate(page.rows):
            for j, b in enumerate(row):
                if b.kind == "cb" and is_back(b.text):
                    return i, j
        return None


def render(nodes):
    out = []
    for n in nodes:
        out.append("=" * 60)
        out.append("مسیر: " + (" > ".join(n["path"]) or "منوی اصلی"))
        out.append(n["text"])
        out.append("دکمه‌ها: " + " | ".join(n["buttons"]))
        out += ["نکته: " + x for x in n["notes"]]
    return "\n".join(out)
