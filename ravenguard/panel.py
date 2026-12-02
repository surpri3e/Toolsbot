"""Inline-keyboard control panel (Persian UI)."""
import html

from .store import LOCKS, NUM_LIMITS

NUM_STEP = {
    "max_warns": 1, "mute_minutes": 15, "flood_count": 1, "flood_secs": 1, "flood_mute": 5,
    "newbie_minutes": 5, "captcha_secs": 30, "raid_joins": 5, "raid_secs": 10, "max_len": 100, "max_mentions": 1,
}
TITLES = {
    "main": "🛡 <b>پنل ریون‌گارد</b>", "locks": "🔒 <b>قفل‌ها</b>", "warn": "⚠️ <b>اخطار و مجازات</b>",
    "flood": "🌊 <b>ضدفلود و ضداسپم</b>", "new": "🚪 <b>تازه‌واردها و حمله‌ی عضو‌گیری</b>",
    "welcome": "👋 <b>خوش‌آمدگویی و قوانین</b>", "filters": "🔤 <b>فیلتر کلمات</b>",
    "night": "🌙 <b>حالت شب</b>", "channel": "📢 <b>عضویت اجباری</b>", "log": "🧾 <b>گزارش مدیران</b>",
    "stats": "📊 <b>آمار</b>",
}


def _flag(v):
    return "✅" if v else "⬜"


def _btn(text, data):
    return {"text": text, "callback_data": data}


def _toggle(s, key, label):
    return [_btn(f"{label}: {_flag(s[key])}", f"b:{key}")]


def _num(s, key, label):
    step = NUM_STEP.get(key, 1)
    return [_btn("➖", f"n:{key}:{-step}"), _btn(f"{label}: {s[key]}", "noop"), _btn("➕", f"n:{key}:{step}")]


def _back():
    return [_btn("↩️ بازگشت", "p:main"), _btn("✖️ بستن", "p:close")]


def render(menu, s, stats_extra=None):
    title = TITLES.get(menu, TITLES["main"])
    rows, body = [], ""
    if menu == "main":
        active = sum(1 for v in s["locks"].values() if v)
        body = (f"قفل‌های فعال: <b>{active}</b> از {len(s['locks'])}\n"
                f"کپچا: {_flag(s['captcha'])}  ضدفلود: {_flag(s['flood'])}  ضدحمله: {_flag(s['raid'])}\n"
                f"فیلتر: <b>{len(s['filters'])}</b> کلمه   حالت شب: {_flag(s['night'])}")
        rows = [
            [_btn("🔒 قفل‌ها", "p:locks"), _btn("⚠️ اخطار", "p:warn")],
            [_btn("🌊 ضدفلود", "p:flood"), _btn("🚪 تازه‌واردها", "p:new")],
            [_btn("👋 خوش‌آمد و قوانین", "p:welcome"), _btn("🔤 فیلتر کلمات", "p:filters")],
            [_btn("🌙 حالت شب", "p:night"), _btn("📢 عضویت اجباری", "p:channel")],
            [_btn("🧾 گزارش مدیران", "p:log"), _btn("📊 آمار", "p:stats")],
            [_btn("✖️ بستن", "p:close")],
        ]
    elif menu == "locks":
        body = "با زدن هر دکمه، قفل روشن یا خاموش می‌شود. پیام‌های ممنوع از اعضای عادی پاک می‌شود."
        pair = []
        for key, label in LOCKS:
            pair.append(_btn(f"{label} {_flag(s['locks'][key])}", f"t:{key}"))
            if len(pair) == 2:
                rows.append(pair)
                pair = []
        if pair:
            rows.append(pair)
        rows.append(_num(s, "max_len", "حداکثر طول"))
        rows.append(_num(s, "max_mentions", "حداکثر منشن"))
        rows.append(_back())
    elif menu == "warn":
        act = "سکوت" if s["warn_action"] == "mute" else "بن"
        body = "وقتی اخطارها به سقف برسد، کاربر مجازات می‌شود."
        rows = [_num(s, "max_warns", "سقف اخطار"), [_btn(f"مجازات: {act}", "a:warn_action")],
                _num(s, "mute_minutes", "دقیقه‌ی سکوت"), _toggle(s, "warn_on_lock", "اخطار برای قفل‌ها"), _back()]
    elif menu == "flood":
        body = ("ضدفلود: ارسال بیش از حد پیام در زمان کوتاه.\n"
                "ضدموج: یک متن تکراری از چند حساب مختلف (اسپم هماهنگ) پاک و حساب‌ها ساکت می‌شوند.")
        rows = [_toggle(s, "flood", "ضدفلود"), _num(s, "flood_count", "پیام"), _num(s, "flood_secs", "ثانیه"),
                _num(s, "flood_mute", "سکوت (دقیقه)"), _toggle(s, "wave", "ضدموج اسپم"), _back()]
    elif menu == "new":
        body = ("کپچا: تازه‌وارد تا زدن دکمه ساکت است و در صورت نزدن اخراج می‌شود.\n"
                "ضدحمله: اگر در مدت کوتاه تعداد زیادی عضو بیاید، کپچا برای همه خودکار روشن می‌شود.\n"
                "قفل موقت: تازه‌واردها در چند دقیقه‌ی اول لینک و رسانه نمی‌فرستند.")
        rows = [_toggle(s, "captcha", "کپچا"), _num(s, "captcha_secs", "مهلت (ثانیه)"),
                _toggle(s, "raid", "ضدحمله"), _num(s, "raid_joins", "تعداد عضو"), _num(s, "raid_secs", "در ثانیه"),
                _toggle(s, "newbie", "قفل موقت تازه‌وارد"), _num(s, "newbie_minutes", "دقیقه"), _back()]
    elif menu == "welcome":
        body = ("متن خوش‌آمد: <code>/setwelcome متن</code>\nمتغیرها: {name} و {group}\n"
                "قوانین: <code>/setrules متن</code>  (اعضا با /rules می‌بینند)")
        rows = [_toggle(s, "welcome", "خوش‌آمدگویی"), _back()]
    elif menu == "filters":
        words = s["filters"][:25]
        body = ("افزودن: <code>/filter کلمه</code>\nحذف: <code>/unfilter کلمه</code>\n\n"
                + ("، ".join(html.escape(w) for w in words) if words else "هنوز کلمه‌ای ثبت نشده.")
                + (f"\n… و {len(s['filters']) - 25} مورد دیگر" if len(s["filters"]) > 25 else ""))
        rows = [_back()]
    elif menu == "night":
        body = (f"ساعت‌های شب: <b>{s['night_start']}</b> تا <b>{s['night_end']}</b> (به وقت ایران)\n"
                "تنظیم: <code>/night 23:30 07:30</code>\nدر این بازه فقط ادمین‌ها می‌توانند پیام بدهند.")
        rows = [_toggle(s, "night", "حالت شب"), _back()]
    elif menu == "channel":
        cur = s["force_channel"] or "تنظیم نشده"
        body = (f"کانال فعلی: <b>{html.escape(cur)}</b>\nتنظیم: <code>/setchannel @کانال</code>\n"
                "خاموش: <code>/setchannel off</code>\nربات باید در آن کانال ادمین باشد.")
        rows = [_back()]
    elif menu == "log":
        cur = str(s["log_chat"]) if s["log_chat"] else "تنظیم نشده"
        body = (f"گروه یا کانال گزارش: <b>{cur}</b>\nتنظیم: <code>/setlog شناسه</code>\n"
                "خاموش: <code>/setlog off</code>\nبن، سکوت، حمله و گزارش اعضا اینجا ثبت می‌شود.")
        rows = [_back()]
    elif menu == "stats":
        st = s["stats"]
        body = (f"عضو جدید: <b>{st['joins']}</b>\nپیام پاک‌شده: <b>{st['deleted']}</b>\nاخطار: <b>{st['warned']}</b>\n"
                f"سکوت: <b>{st['muted']}</b>\nبن: <b>{st['banned']}</b>\nموج اسپم: <b>{st['waves']}</b>\n"
                f"کپچا موفق/ناموفق: <b>{st['captcha_pass']}</b> / <b>{st['captcha_fail']}</b>\nحمله‌ی عضو‌گیری: <b>{st['raids']}</b>")
        rows = [_back()]
    return f"{title}\n\n{body}", {"inline_keyboard": rows}


def clamp(key, value):
    lo, hi = NUM_LIMITS[key]
    return max(lo, min(hi, value))
