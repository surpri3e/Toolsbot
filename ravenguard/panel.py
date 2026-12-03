"""Glass (inline-keyboard) UI: control panel, help pages and the per-user action menu. Persian only.

Button colours use the Bot API `style` field: primary = blue, success = green, danger = red.
Labels are kept short (they must fit in a half-width button) and wide values live in their own row.
"""
import html

from .store import LOCKS, NUM_LIMITS

P, G, R = "primary", "success", "danger"
_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

NUM_STEP = {
    "max_warns": 1, "mute_minutes": 15, "flood_count": 1, "flood_secs": 1, "flood_mute": 5,
    "newbie_minutes": 5, "captcha_secs": 30, "raid_joins": 5, "raid_secs": 10, "max_len": 100, "max_mentions": 1,
}
TITLES = {
    "main": "🛡 <b>پنل ریون‌گارد</b>", "locks": "🔒 <b>قفل‌ها</b>", "warn": "⚠️ <b>اخطار و مجازات</b>",
    "flood": "🌊 <b>ضداسپم</b>", "new": "🚪 <b>ورودی‌ها</b>",
    "welcome": "👋 <b>خوش‌آمد و قوانین</b>", "filters": "🔤 <b>فیلتر کلمات</b>",
    "night": "🌙 <b>حالت شب</b>", "channel": "📢 <b>عضویت اجباری</b>", "log": "🧾 <b>گزارش مدیران</b>",
    "stats": "📊 <b>آمار</b>", "smart": "🧠 <b>محافظت هوشمند</b>", "replies": "💬 <b>پاسخ‌های خودکار</b>",
    "schedule": "⏰ <b>پیام‌های زمان‌بندی‌شده</b>",
}
PRESET_NAMES = {"low": "ملایم", "mid": "متوسط", "high": "سخت"}
CAPTCHA_NAMES = {"button": "دکمه", "math": "ریاضی", "emoji": "ایموجی"}


def security_score(s):
    """A 0-100 gauge of how many protections are on; shown on the main menu so admins see gaps at a glance."""
    L = s["locks"]
    pts = (15 * bool(s["wave"]) + 10 * bool(s["raid"]) + 15 * bool(s["flood"]) + 20 * bool(s["captcha"])
           + (5 if s["captcha_mode"] != "button" else 0) * bool(s["captcha"]) + 10 * bool(s["newbie"])
           + 5 * bool(s["profile"]) + 10 * bool(L["link"]) + 5 * bool(L["bot_add"]) + 5 * bool(L["phone"])
           + 5 * bool(L["foreign"]))
    return min(100, pts)


def _gauge(score):
    full = round(score / 10)
    return "▰" * full + "▱" * (10 - full)


def fa(n):
    return str(n).translate(_DIGITS)


def btn(text, data=None, style=None, url=None, web_app=None):
    d = {"text": text}
    if web_app:
        d["web_app"] = {"url": web_app}
    elif url:
        d["url"] = url
    else:
        d["callback_data"] = data
    if style:
        d["style"] = style
    return d


def _toggle(s, key, label):
    on = bool(s[key])
    return [btn(f"{'🟢' if on else '⚪'} {label}: {'روشن' if on else 'خاموش'}", f"b:{key}", G if on else None)]


def _num(s, key, label):
    step = NUM_STEP.get(key, 1)
    return [[btn(f"{label}: {fa(s[key])}", "noop")],
            [btn(f"➖ {fa(step)}", f"n:{key}:{-step}", R), btn(f"➕ {fa(step)}", f"n:{key}:{step}", G)]]


def _back():
    return [btn("↩️ پنل", "p:main", P), btn("✖️ بستن", "p:close", R)]


def render(menu, s):
    title = TITLES.get(menu, TITLES["main"])
    rows, body = [], ""
    if menu == "main":
        active = sum(1 for v in s["locks"].values() if v)
        on = lambda v: "🟢" if v else "⚪"  # noqa: E731
        score = security_score(s)
        body = (f"🛡 امتیاز امنیت: <b>{fa(score)}٪</b>  {_gauge(score)}\n\n"
                f"🔒 قفل‌های فعال: <b>{fa(active)}</b> از {fa(len(s['locks']))}\n"
                f"{on(s['captcha'])} کپچا   {on(s['flood'])} ضدفلود   {on(s['wave'])} ضدموج   {on(s['raid'])} ضدحمله\n"
                f"{on(s['night'])} حالت شب   {on(s['force_channel'])} عضویت اجباری   {on(s['log_chat'])} گزارش\n"
                f"🔤 فیلتر: <b>{fa(len(s['filters']))}</b>   💬 پاسخ: <b>{fa(len(s['replies']))}</b>   "
                f"⏰ زمان‌بندی: <b>{fa(len(s['schedules']))}</b>"
                + ("\n\n🚨 <b>قفل اضطراری فعال است</b>" if s.get("lockdown") else ""))
        rows = [
            [btn("🔒 قفل‌ها", "p:locks", P), btn("⚠️ اخطار", "p:warn", P)],
            [btn("🌊 ضداسپم", "p:flood", P), btn("🚪 ورودی‌ها", "p:new", P)],
            [btn("🧠 هوشمند", "p:smart", P), btn("💬 پاسخ‌ها", "p:replies", P)],
            [btn("⏰ زمان‌بندی", "p:schedule", P), btn("🔤 فیلتر", "p:filters", P)],
            [btn("👋 خوش‌آمد", "p:welcome", P), btn("🌙 حالت شب", "p:night", P)],
            [btn("📢 کانال", "p:channel", P), btn("🧾 گزارش", "p:log", P)],
            [btn("📊 آمار", "p:stats", P), btn("📖 راهنما", "p:help")],
            [btn("⚡ سطح امنیت با یک دکمه:", "noop")],
            [btn("🟢 ملایم", "x:preset_low", G), btn("🟡 متوسط", "x:preset_mid", P), btn("🔴 سخت", "x:preset_high", R)],
            [btn("🚨 قفل گروه", "x:lockdown", R), btn("✅ بازکردن", "x:unlock", G)],
            [btn("✖️ بستن", "p:close", R)],
        ]
    elif menu == "locks":
        body = "هر دکمه یک قفل را روشن (🟢) یا خاموش (⚪) می‌کند. پیام ممنوع از اعضای عادی پاک می‌شود."
        pair = []
        for key, label in LOCKS:
            on = bool(s["locks"][key])
            pair.append(btn(f"{'🟢' if on else '⚪'} {label}", f"t:{key}", G if on else None))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append([btn("🔒 همه را قفل کن", "x:lockall", R), btn("🔓 همه را باز کن", "x:lockno", G)])
        rows += _num(s, "max_len", "سقف طول پیام")
        rows += _num(s, "max_mentions", "سقف منشن")
        rows.append(_back())
    elif menu == "warn":
        act = "سکوت" if s["warn_action"] == "mute" else "بن"
        body = "وقتی اخطارها به سقف برسد، کاربر مجازات می‌شود.\n<i>شمارنده‌ی اخطار در حافظه است و با ری‌استارت ربات صفر می‌شود.</i>"
        rows = _num(s, "max_warns", "سقف اخطار")
        rows.append([btn(f"مجازات سقف: {act} (تغییر)", "a:warn_action", P)])
        rows += _num(s, "mute_minutes", "دقیقه‌ی سکوت")
        rows += [_toggle(s, "warn_on_lock", "اخطار برای قفل‌ها"), _back()]
    elif menu == "flood":
        body = ("<b>ضدفلود:</b> ارسال بیش از حد پیام در زمان کوتاه ← پاک و سکوت.\n"
                "<b>ضدموج:</b> یک متن یکسان از ۳ حساب مختلف (اسپم هماهنگ) ← پاک و ساکت‌شدن حساب‌ها.")
        rows = [_toggle(s, "flood", "ضدفلود")]
        rows += _num(s, "flood_count", "تعداد پیام")
        rows += _num(s, "flood_secs", "در چند ثانیه")
        rows += _num(s, "flood_mute", "سکوت (دقیقه)")
        rows += [_toggle(s, "wave", "ضدموج اسپم"), _back()]
    elif menu == "new":
        body = ("<b>کپچا:</b> تازه‌وارد تا زدن دکمه ساکت است و در صورت نزدن اخراج می‌شود.\n"
                "<b>ضدحمله:</b> ورود ناگهانی تعداد زیادی عضو ← کپچا برای همه تا ۱۰ دقیقه.\n"
                "<b>قفل موقت:</b> تازه‌واردها در چند دقیقه‌ی اول لینک و فایل نمی‌فرستند.")
        rows = [_toggle(s, "captcha", "کپچا")]
        rows += _num(s, "captcha_secs", "مهلت کپچا (ثانیه)")
        rows += [_toggle(s, "raid", "ضدحمله")]
        rows += _num(s, "raid_joins", "تعداد عضو")
        rows += _num(s, "raid_secs", "در چند ثانیه")
        rows += [_toggle(s, "newbie", "قفل موقت تازه‌وارد")]
        rows += _num(s, "newbie_minutes", "دقیقه")
        rows.append(_back())
    elif menu == "welcome":
        body = ("متن فعلی:\n<blockquote>" + html.escape(s["welcome_text"]) + "</blockquote>\n"
                "تغییر: <code>تنظیم خوشامد متن شما</code>\nمتغیرها: <code>{name}</code> و <code>{group}</code>\n"
                "قوانین: <code>تنظیم قوانین متن</code> — اعضا با «قوانین» می‌بینند.")
        rows = [_toggle(s, "welcome", "خوش‌آمدگویی"), _back()]
    elif menu == "filters":
        words = s["filters"][:25]
        body = ("افزودن: <code>افزودن فیلتر کلمه</code>\nحذف: <code>حذف فیلتر کلمه</code>\n\n"
                + ("، ".join(html.escape(w) for w in words) if words else "هنوز کلمه‌ای ثبت نشده.")
                + (f"\n… و {fa(len(s['filters']) - 25)} مورد دیگر" if len(s["filters"]) > 25 else ""))
        pair = []
        for i, w in enumerate(s["filters"][:10]):
            pair.append(btn("🗑 " + w[:9], f"d:f:{i}", R))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append(_back())
    elif menu == "night":
        body = (f"ساعت‌های شب: <b>{fa(s['night_start'])}</b> تا <b>{fa(s['night_end'])}</b> (به وقت ایران)\n"
                "تنظیم: <code>حالت شب ۲۳:۳۰ ۰۷:۳۰</code>\nدر این بازه فقط ادمین‌ها می‌توانند پیام بدهند.")
        rows = [_toggle(s, "night", "حالت شب"), _back()]
    elif menu == "channel":
        cur = s["force_channel"] or "تنظیم نشده"
        body = (f"کانال فعلی: <b>{html.escape(cur)}</b>\nتنظیم: <code>تنظیم کانال @نام_کانال</code>\n"
                "خاموش: <code>تنظیم کانال خاموش</code>\nربات باید در آن کانال ادمین باشد.")
        rows = [_back()]
    elif menu == "log":
        cur = fa(s["log_chat"]) if s["log_chat"] else "تنظیم نشده"
        body = (f"گروه یا کانال گزارش: <b>{cur}</b>\nتنظیم: <code>تنظیم لاگ شناسه</code> (شناسه را «شناسه» می‌دهد)\n"
                "خاموش: <code>تنظیم لاگ خاموش</code>\nبن، سکوت، حمله و گزارش اعضا اینجا ثبت می‌شود.")
        rows = [_back()]
    elif menu == "smart":
        links = "، ".join(html.escape(k) for k in s["link_allow"][:15]) or "—"
        body = ("<b>بررسی نام تازه‌وارد:</b> اگر اسم یا یوزرنیم لینک، شماره یا کلمه‌ی فیلترشده داشته باشد، اخراج می‌شود.\n"
                "<b>نوع کپچا:</b> دکمه، سوال ریاضی یا انتخاب ایموجی (ریاضی و ایموجی را ربات‌های اسپم نمی‌توانند ساده بزنند).\n"
                "<b>قفل‌های هوشمند</b> (شماره تلفن، ایموجی انبوه، زبان خارجی، نظرسنجی) در منوی قفل‌ها هستند.\n\n"
                f"🔗 <b>لینک‌های مجاز:</b> {links}\nافزودن: <code>لینک مجاز example.com</code> یا <code>لینک مجاز @کانال</code>")
        rows = [_toggle(s, "profile", "بررسی نام تازه‌وارد"),
                [btn(f"🧩 نوع کپچا: {CAPTCHA_NAMES.get(s['captcha_mode'], 'دکمه')} (تغییر)", "a:captcha_mode", P)]]
        rows += _num(s, "max_emoji", "سقف ایموجی در پیام")
        pair = []
        for i, k in enumerate(s["link_allow"][:8]):
            pair.append(btn("🗑 " + k[:11], f"d:l:{i}", R))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append(_back())
    elif menu == "replies":
        lines = [f"{fa(n)}. <b>{html.escape(e['k'])}</b> ← {html.escape(e['r'][:50])}" for n, e in enumerate(s["replies"][:10], 1)]
        body = ("وقتی پیامی شامل کلمه‌ی کلیدی باشد، ربات جواب ثابت می‌دهد (هر کلمه حداکثر هر ۳۰ ثانیه).\n"
                "افزودن: <code>افزودن پاسخ قیمت = متن پاسخ</code>\n\n" + ("\n".join(lines) or "هنوز پاسخی ثبت نشده."))
        pair = []
        for i, e in enumerate(s["replies"][:10]):
            pair.append(btn("🗑 " + e["k"][:9], f"d:r:{i}", R))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append(_back())
    elif menu == "schedule":
        lines = [f"{fa(n)}. <b>{fa(e['t'])}</b> ← {html.escape(e['text'][:50])}" for n, e in enumerate(s["schedules"], 1)]
        body = ("هر روز در ساعت تعیین‌شده (به وقت ایران) یک پیام ثابت ارسال می‌شود؛ مناسب قوانین، تبلیغ یا یادآوری.\n"
                "افزودن: <code>افزودن زمانبندی 21:00 متن پیام</code>\n\n" + ("\n".join(lines) or "هنوز پیامی ثبت نشده."))
        pair = []
        for i, e in enumerate(s["schedules"]):
            pair.append(btn(f"🗑 {fa(e['t'])}", f"d:s:{i}", R))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append(_back())
    elif menu == "stats":
        st = s["stats"]
        body = (f"👥 عضو جدید: <b>{fa(st['joins'])}</b>\n🗑 پیام پاک‌شده: <b>{fa(st['deleted'])}</b>\n"
                f"⚠️ اخطار: <b>{fa(st['warned'])}</b>\n🔇 سکوت: <b>{fa(st['muted'])}</b>\n⛔ بن: <b>{fa(st['banned'])}</b>\n"
                f"🌊 موج اسپم: <b>{fa(st['waves'])}</b>\n"
                f"✅ کپچا موفق: <b>{fa(st['captcha_pass'])}</b>  ❌ ناموفق: <b>{fa(st['captcha_fail'])}</b>\n"
                f"🚨 حمله‌ی عضوگیری: <b>{fa(st['raids'])}</b>\n<i>آمار فقط وقتی ذخیره‌ی دائمی وصل باشد بعد از ری‌استارت می‌ماند.</i>")
        rows = [_back()]
    return f"{title}\n\n{body}", {"inline_keyboard": rows}


def clamp(key, value):
    lo, hi = NUM_LIMITS[key]
    return max(lo, min(hi, value))


# ------------------------------------------------------------------ help
HELP_PAGES = {
    "members": ("👮 اعضا", "مدیریت اعضا", (
        "روی پیام کاربر <b>ریپلای</b> کنید و بنویسید:\n"
        "<code>اخطار</code> [دلیل] — یک اخطار؛ با رسیدن به سقف، سکوت یا بن خودکار\n"
        "<code>حذف اخطار</code> — برداشتن یک اخطار\n"
        "<code>سکوت</code> [دقیقه] — ساکت کردن (بدون عدد: مقدار پیش‌فرض پنل)\n"
        "<code>رفع سکوت</code> یا <code>آزاد</code>\n"
        "<code>بن</code> · <code>رفع بن</code> · <code>اخراج</code> (حذف از گروه بدون بن دائمی)\n"
        "<code>حذف</code> — پاک کردن همان پیام\n"
        "<code>مدیریت</code> — منوی دکمه‌ای کامل برای همان کاربر\n"
        "<code>اطلاعات</code> — شناسه و تعداد اخطارها\n\n"
        "روی ادمین‌ها و کاربران مورداعتماد هیچ‌کدام اثر ندارد.")),
    "locks": ("🔒 قفل‌ها", "قفل‌ها", (
        "هر قفل یک نوع پیام را از اعضای عادی پاک می‌کند. ادمین‌ها و مورداعتمادها معاف‌اند.\n\n"
        "لینک · فوروارد · منشن · هشتگ · عکس · ویدیو · ویس · استیکر · گیف · فایل · مخاطب · مکان · دستور · "
        "طولانی · انبوه‌منشن · ورود ربات · پیام سرویس · شماره تلفن · ایموجی انبوه · زبان خارجی · نظرسنجی\n\n"
        "<code>قفل لینک</code> · <code>بازکردن لینک</code>\n"
        "<code>قفل همه</code> · <code>بازکردن همه</code>\n"
        "سقف طول پیام و تعداد منشن از «پنل ← قفل‌ها» تنظیم می‌شود. اگر «اخطار برای قفل‌ها» روشن باشد، هر پیام ممنوع یک اخطار هم می‌گیرد.")),
    "warn": ("⚠️ اخطار", "اخطار و مجازات", (
        "با رسیدن اخطارها به سقف (پیش‌فرض ۳) کاربر ساکت یا بن می‌شود؛ نوع مجازات و مدت سکوت در پنل تنظیم می‌شود.\n\n"
        "<code>سقف اخطار ۵</code> — تغییر سقف\n"
        "زیر هر اخطار و سکوت یک دکمه برای لغو همان مجازات هست.\n\n"
        "<i>شمارنده‌ی اخطارها در حافظه است و با ری‌استارت ربات صفر می‌شود؛ سکوت و بن در خود تلگرام می‌مانند.</i>")),
    "spam": ("🌊 ضداسپم", "ضدفلود و ضدموج", (
        "<b>ضدفلود:</b> اگر کسی در چند ثانیه بیش از حد پیام بفرستد، پیامش پاک و ساکت می‌شود.\n\n"
        "<b>ضدموج:</b> وقتی یک متن یکسان (حتی با فاصله و ارقام متفاوت) از ۳ حساب مختلف در یک دقیقه بیاید، "
        "همه‌ی نمونه‌ها پاک و حساب‌ها ۲۴ ساعت ساکت می‌شوند و نمونه‌های بعدی همان متن هم فوراً پاک می‌شوند. "
        "این برای اسپم هماهنگ گروه‌های بزرگ ساخته شده است.\n\n"
        "تنظیم: «پنل ← ضداسپم».")),
    "join": ("🚪 ورودی‌ها", "ورودی‌ها و کپچا", (
        "<b>کپچا:</b> تازه‌وارد ساکت می‌شود تا تأیید کند؛ اگر نکند در مهلت تعیین‌شده اخراج می‌شود. "
        "سه نوع دارد: دکمه، سوال ریاضی، انتخاب ایموجی (<code>حالت کپچا ریاضی</code>). در ریاضی و ایموجی یک اشتباه بخشیده می‌شود.\n"
        "<b>ضدحمله:</b> اگر در مدت کوتاه تعداد زیادی عضو بیاید، کپچا خودکار ۱۰ دقیقه برای همه فعال می‌شود. "
        "دستی: <code>ضدحمله روشن</code> · <code>ضدحمله خاموش</code>\n"
        "<b>قفل موقت:</b> تازه‌واردها چند دقیقه‌ی اول لینک و فایل نمی‌فرستند.\n"
        "<b>قفل «ورود ربات»:</b> اگر عضوی ربات اضافه کند، ربات حذف می‌شود.")),
    "smart": ("🧠 هوشمند", "محافظت هوشمند", (
        "<b>قفل‌های هوشمند</b> (در منوی قفل‌ها): شماره تلفن (حتی با فاصله و خط‌تیره)، ایموجی انبوه (سقف قابل تنظیم)، "
        "زبان خارجی (چینی، روسی، هندی، تایلندی و ...) و نظرسنجی.\n\n"
        "<b>بررسی نام تازه‌وارد:</b> اسم یا یوزرنیمی که لینک، شماره یا کلمه‌ی فیلترشده دارد، اخراج می‌شود.\n\n"
        "<b>لینک‌های مجاز:</b> با قفل لینک روشن، این لینک‌ها پاک نمی‌شوند:\n"
        "<code>لینک مجاز example.com</code> · <code>لینک مجاز @کانال</code>\n"
        "<code>حذف لینک مجاز example.com</code> · <code>لینک‌های مجاز</code>\n\n"
        "<b>سطح امنیت:</b> سه دکمه‌ی آماده در پنل (ملایم، متوسط، سخت) که چند تنظیم را یک‌جا می‌چینند؛ "
        "با دستور: <code>سطح امنیت متوسط</code>")),
    "replies": ("💬 پاسخ‌ها", "پاسخ‌های خودکار", (
        "وقتی پیامی کلمه‌ی کلیدی داشته باشد، ربات جواب ثابت می‌دهد (مثل «قیمت»، «ادمین»، «ساعت کاری»).\n\n"
        "<code>افزودن پاسخ قیمت = قیمت‌ها در کانال است</code>\n"
        "<code>حذف پاسخ قیمت</code> (یا شماره) · <code>پاسخ‌ها</code>\n\n"
        "در متن پاسخ <code>{name}</code> نام کاربر می‌شود. هر کلمه حداکثر هر ۳۰ ثانیه جواب می‌دهد تا گروه شلوغ نشود.")),
    "schedule": ("⏰ زمان‌بندی", "پیام‌های زمان‌بندی‌شده", (
        "هر روز در ساعت تعیین‌شده (به وقت ایران) یک پیام ثابت در گروه ارسال می‌شود؛ مناسب قوانین، تبلیغ و یادآوری.\n\n"
        "<code>افزودن زمانبندی 21:00 قوانین را رعایت کنید</code>\n"
        "<code>حذف زمانبندی ۱</code> · <code>زمانبندی‌ها</code>\n\n"
        "حداکثر ۱۰ پیام. اگر ربات ساعت ارسال خاموش بوده باشد، بیش از نیم‌ساعت دیرتر ارسال نمی‌شود.")),
    "welcome": ("👋 خوش‌آمد", "خوش‌آمد و قوانین", (
        "<code>تنظیم خوشامد سلام {name} به {group}</code> — متن خوش‌آمد (و روشن شدنش)\n"
        "<code>تنظیم قوانین متن قوانین</code> — ثبت قوانین\n"
        "<code>قوانین</code> — هر عضوی می‌تواند قوانین را ببیند\n\n"
        "<code>{name}</code> نام کاربر و <code>{group}</code> نام گروه است.")),
    "filter": ("🔤 فیلتر", "فیلتر کلمات", (
        "پیامی که کلمه‌ی ممنوع داشته باشد پاک می‌شود. تفاوت «ی/ي» و «ک/ك»، ارقام فارسی و عربی، نیم‌فاصله و کشیده‌نویسی (کـــلمه) در تشخیص اثر ندارد.\n\n"
        "<code>افزودن فیلتر کلمه</code>\n<code>حذف فیلتر کلمه</code>\n<code>فیلترها</code> — فهرست")),
    "night": ("🌙 حالت شب", "حالت شب", (
        "در ساعت‌های تعیین‌شده گروه خودکار قفل می‌شود و فقط ادمین‌ها پیام می‌دهند؛ صبح دوباره باز می‌شود. "
        "دسترسی‌های اصلی گروه حفظ و بعد از شب همان‌ها برگردانده می‌شود. ساعت به وقت ایران است.\n\n"
        "<code>حالت شب ۲۳:۳۰ ۰۷:۳۰</code>\n<code>حالت شب خاموش</code>")),
    "channel": ("📢 کانال", "عضویت اجباری", (
        "اعضا فقط بعد از عضو شدن در کانال شما می‌توانند پیام بدهند؛ پیام بقیه پاک می‌شود و دکمه‌ی عضویت می‌بینند.\n\n"
        "<code>تنظیم کانال @نام_کانال</code>\n<code>تنظیم کانال خاموش</code>\n\n"
        "ربات باید در آن کانال ادمین باشد. اگر ربات نتواند عضویت را بررسی کند، هیچ‌کس مجازات نمی‌شود.")),
    "log": ("🧾 گزارش", "گزارش مدیران", (
        "<code>تنظیم لاگ شناسه</code> — یک گروه یا کانال ویژه‌ی مدیران برای ثبت بن، سکوت، حمله و گزارش‌ها "
        "(شناسه را همان‌جا با «شناسه» می‌گیرید).\n\n"
        "هر عضو با ریپلای و نوشتن <code>گزارش</code> می‌تواند پیام مشکل‌دار را گزارش کند؛ "
        "مدیران زیر گزارش دکمه‌ی حذف پیام، سکوت و بن می‌بینند.")),
    "emergency": ("🚨 اضطراری", "ابزارهای اضطراری", (
        "<code>قفل گروه</code> — همه‌ی اعضا ساکت (فقط ادمین‌ها)\n"
        "<code>بازکردن گروه</code> — برگرداندن دسترسی‌های اصلی گروه\n"
        "<code>ضدحمله روشن</code> — کپچا برای همه‌ی ورودی‌ها\n"
        "<code>پاکسازی</code> — روی یک پیام ریپلای کنید؛ همه‌ی پیام‌ها از آن‌جا تا الان (تا ۲۰۰ عدد) پاک می‌شود.")),
    "trust": ("🤝 اعتماد", "مورداعتماد و آمار", (
        "<code>اعتماد</code> (ریپلای) — کاربر از همه‌ی قفل‌ها و فیلترها معاف می‌شود؛ <code>حذف اعتماد</code> برای لغو.\n"
        "<code>آمار</code> — آمار گروه\n"
        "<code>شناسه</code> — شناسه‌ی کاربر و گروه")),
    "all": ("📜 همه‌ی دستورها", "فهرست کامل", (
        "<b>ریپلای:</b> اخطار · حذف اخطار · سکوت [دقیقه] · رفع سکوت · بن · رفع بن · اخراج · حذف · پاکسازی · مدیریت · اطلاعات · اعتماد · حذف اعتماد · گزارش\n\n"
        "<b>تنظیمات:</b> پنل · قفل X · بازکردن X · قفل گروه · بازکردن گروه · افزودن فیلتر · حذف فیلتر · فیلترها · "
        "تنظیم خوشامد · تنظیم قوانین · تنظیم کانال · تنظیم لاگ · حالت شب · ضدحمله · سقف اخطار · حالت کپچا · سطح امنیت · "
        "لینک مجاز · حذف لینک مجاز · افزودن پاسخ · حذف پاسخ · افزودن زمانبندی · حذف زمانبندی · آمار\n\n"
        "<b>همه:</b> قوانین · راهنما · شناسه · گزارش (ریپلای)\n\n"
        "نیازی به / نیست؛ نسخه‌ی انگلیسی (مثل /ban) هم کار می‌کند.")),
}
HELP_ORDER = ("members", "locks", "warn", "spam", "join", "smart", "replies", "schedule", "welcome", "filter", "night",
              "channel", "log", "emergency", "trust", "all")


def render_help(page="main"):
    if page in HELP_PAGES:
        label, title, body = HELP_PAGES[page]
        rows = [[btn("📖 فهرست راهنما", "h:main", P), btn("✖️ بستن", "h:close", R)]]
        return f"{label.split(' ', 1)[0]} <b>{title}</b>\n\n{body}", {"inline_keyboard": rows}
    rows, pair = [], []
    for key in HELP_ORDER:
        pair.append(btn(HELP_PAGES[key][0], f"h:{key}", P))
        if len(pair) == 2:
            rows.append(pair)
            pair = []
    if pair:
        rows.append(pair)
    rows.append([btn("🛡 پنل (مدیران)", "p:main"), btn("✖️ بستن", "h:close", R)])
    text = ("📖 <b>راهنمای ریون‌گارد</b>\n\nبخش مورد نظر را بزنید تا توضیح کامل و دستورهایش را ببینید.\n"
            "همه‌ی دستورها <b>فارسی</b> هستند و نیازی به / ندارند.\nبرای باز کردن تنظیمات بنویسید: <code>پنل</code>")
    return text, {"inline_keyboard": rows}


# ------------------------------------------------------------------ per-user glass menu
def render_user(who_html, uid, warns, max_warns, trusted, mid):
    text = (f"👤 {who_html}\nشناسه: <code>{uid}</code>\n⚠️ اخطار: <b>{fa(warns)}</b> از {fa(max_warns)}"
            + ("   🤝 مورداعتماد" if trusted else ""))
    t = f"{uid}:{mid}"
    rows = [
        [btn("⚠️ اخطار", f"u:w:{t}", P), btn("↩️ لغو اخطار", f"u:uw:{t}")],
        [btn("🔇 ۱ ساعت", f"u:m1:{t}", P), btn("🔇 ۱ روز", f"u:m2:{t}", P)],
        [btn("🔊 رفع سکوت", f"u:um:{t}", G), btn("👢 اخراج", f"u:k:{t}", R)],
        [btn("⛔ بن", f"u:b:{t}", R), btn("♻️ رفع بن", f"u:ub:{t}", G)],
        [btn("🤝 اعتماد", f"u:t:{t}", G), btn("🚫 لغو اعتماد", f"u:ut:{t}")],
    ]
    if mid:
        rows.append([btn("🗑 حذف پیام", f"u:d:{t}", R), btn("🧹 پاکسازی", f"u:p:{t}", R)])
    rows.append([btn("✖️ بستن", "p:close", R)])
    return text, {"inline_keyboard": rows}
