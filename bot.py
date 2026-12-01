import asyncio
import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Any

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandStart
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    Update,
)
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

BOT_TOKEN = os.environ["BOT_TOKEN"]
WEBHOOK_PATH = "/telegram/webhook"
DATA_FILE = Path(os.getenv("DATA_FILE", "data/groups.json"))
MAX_WARNINGS = int(os.getenv("MAX_WARNINGS", "3"))
LINK_RE = re.compile(r"(?:https?://|www\.|t\.me/|telegram\.me/|discord\.gg/)", re.I)
MENTION_RE = re.compile(r"@[\w_]{3,}")

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
log = logging.getLogger("ne نگهبان")
bot = Bot(BOT_TOKEN)
dp = Dispatcher(storage=MemoryStorage())
app = FastAPI(title="Negahban Group Manager")
BACKGROUND_TASKS: set[asyncio.Task] = set()
WRITE_LOCK = asyncio.Lock()
# Ephemeral protection state: never persisted, so it stays tiny and privacy-friendly.
FLOOD_BUCKETS: dict[tuple[int, int], list[float]] = {}
RECENT_TEXTS: dict[tuple[int, int], tuple[str, float, int]] = {}
NOTICE_TTL = 6

DEFAULT_GROUP = {
    "title": "",
    "welcome": True,
    "welcome_text": "خوش آمدی {name}؛ قوانین گروه را مطالعه کن.",
    "rules": "هنوز قوانینی ثبت نشده است.",
    "locks": {"links": False, "media": False, "forward": False, "mentions": False},
    "filters": [],
    "warnings": {},
    "muted": {},
    "stats": {"deleted": 0, "warnings": 0},
}


def load_groups() -> dict[str, Any]:
    try:
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}

GROUPS = load_groups()


def group_config(chat_id: int) -> dict[str, Any]:
    key = str(chat_id)
    if key not in GROUPS:
        GROUPS[key] = json.loads(json.dumps(DEFAULT_GROUP, ensure_ascii=False))
    cfg = GROUPS[key]
    for k, v in DEFAULT_GROUP.items():
        if k not in cfg:
            cfg[k] = json.loads(json.dumps(v, ensure_ascii=False))
    return cfg


async def save_groups() -> None:
    async with WRITE_LOCK:
        DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
        temp = DATA_FILE.with_suffix(".tmp")
        temp.write_text(json.dumps(GROUPS, ensure_ascii=False, indent=2), encoding="utf-8")
        temp.replace(DATA_FILE)


def is_group(message: Message) -> bool:
    return message.chat.type in {"group", "supergroup"}


async def is_admin(message: Message, user_id: int | None = None) -> bool:
    uid = user_id or (message.from_user.id if message.from_user else 0)
    if not uid or not is_group(message):
        return False
    try:
        member = await bot.get_chat_member(message.chat.id, uid)
        return member.status in {"creator", "administrator"}
    except Exception:
        return False


def display_name(message: Message) -> str:
    user = message.from_user
    return (user.full_name if user else "دوست عزیز").replace("{", "").replace("}", "")


def menu(admin: bool = False) -> InlineKeyboardMarkup:
    rows = [
        [InlineKeyboardButton(text="🛡 وضعیت نگهبان", callback_data="panel:status")],
        [InlineKeyboardButton(text="📜 قوانین", callback_data="panel:rules"), InlineKeyboardButton(text="👋 خوش‌آمد", callback_data="panel:welcome")],
    ]
    if admin:
        rows += [
            [InlineKeyboardButton(text="🔐 مدیریت قفل‌ها", callback_data="panel:locks")],
            [InlineKeyboardButton(text="🧹 پاکسازی", callback_data="panel:clean"), InlineKeyboardButton(text="⚙️ راهنمای مدیر", callback_data="panel:admin")],
        ]
    return InlineKeyboardMarkup(inline_keyboard=rows)


def locks_text(cfg: dict[str, Any]) -> str:
    labels = {"links": "لینک‌ها", "media": "رسانه", "forward": "فوروارد", "mentions": "منشن‌ها"}
    return "\n".join(f"{'🟢' if cfg['locks'].get(k) else '⚪️'} {v}" for k, v in labels.items())


def help_text() -> str:
    return (
        "🛡 <b>نگهبان</b>؛ مدیریت تمیز و سبک گروه\n\n"
        "دستورهای عمومی:\n"
        "• /rules یا «قوانین»\n• /id برای شناسه گروه و کاربر\n• /help\n\n"
        "دستورهای مدیر (روی پیام کاربر یا با شناسه):\n"
        "• /warn، /unwarn، /mute، /unmute\n• /ban، /unban\n• /del برای حذف پیام ریپلای‌شده\n• /purge برای پاکسازی چند پیام اخیر\n• /lock links|media|forward|mentions\n• /unlock links|media|forward|mentions\n• /filter add متن / /filter del متن\n• /setrules متن\n• /welcome on|off|متن\n\n"
        "تنظیمات در یک فایل JSON سبک ذخیره می‌شود؛ هیچ دیتابیس خارجی لازم نیست."
    )


@dp.message(CommandStart())
async def start(message: Message):
    if is_group(message):
        await message.answer("🛡 نگهبان فعال است. برای راهنما /help را بزن.")
        return
    await message.answer(
        "🛡 <b>نگهبان گروه</b>\nیک مدیر سبک، سریع و فارسی برای گروه‌ها.\n\n"
        "من را به گروه اضافه کن و دسترسی حذف پیام و محدودکردن کاربران را بده.",
        reply_markup=menu(False),
    )


@dp.message(Command("help"))
@dp.message(F.text == "راهنما")
async def help_command(message: Message):
    await message.answer(help_text(), parse_mode="HTML")


@dp.message(Command("id"))
async def ids(message: Message):
    target = message.reply_to_message.from_user if message.reply_to_message else message.from_user
    who = f"کاربر: <code>{target.id}</code>" if target else ""
    await message.answer(f"گروه: <code>{message.chat.id}</code>\n{who}", parse_mode="HTML")


@dp.message(Command("rules"))
@dp.message(F.text == "قوانین")
async def rules(message: Message):
    cfg = group_config(message.chat.id)
    await message.answer(f"📜 <b>قوانین گروه</b>\n\n{cfg['rules']}", parse_mode="HTML")


@dp.message(Command("panel"))
@dp.message(F.text == "پنل")
async def panel(message: Message):
    admin = await is_admin(message)
    if is_group(message) and not admin:
        await message.answer("این پنل فقط برای مدیران گروه است.")
        return
    await message.answer("🛡 <b>مرکز کنترل نگهبان</b>", reply_markup=menu(admin), parse_mode="HTML")


@dp.callback_query(F.data.startswith("panel:"))
async def panel_callback(callback: CallbackQuery):
    action = callback.data.split(":", 1)[1]
    msg = callback.message
    if not msg:
        return
    fake_admin = await is_admin(msg)
    cfg = group_config(msg.chat.id)
    if action in {"locks", "clean", "admin"} and not fake_admin:
        await callback.answer("فقط مدیر گروه دسترسی دارد.", show_alert=True)
        return
    if action == "status":
        text = f"🛡 نگهبان روشن است\n\nقفل‌ها:\n{locks_text(cfg)}\n\nپیام‌های حذف‌شده: {cfg['stats'].get('deleted', 0)}"
    elif action == "rules":
        text = f"📜 قوانین\n\n{cfg['rules']}"
    elif action == "welcome":
        text = f"👋 خوش‌آمدگویی: {'روشن' if cfg['welcome'] else 'خاموش'}\n\n{cfg['welcome_text']}"
    elif action == "locks":
        text = "🔐 قفل‌های فعال\n\n" + locks_text(cfg) + "\n\nبرای تغییر از /lock و /unlock استفاده کن."
    elif action == "clean":
        text = "🧹 روی پیام هدف ریپلای کن و /del بزن؛ برای پاک‌کردن ۲۰ پیام اخیر /purge 20 را ارسال کن."
    else:
        text = help_text()
    await callback.message.answer(text, parse_mode="HTML")
    await callback.answer()


async def target_user(message: Message):
    if message.reply_to_message and message.reply_to_message.from_user:
        return message.reply_to_message.from_user
    parts = (message.text or "").split()
    if len(parts) > 1 and parts[1].isdigit():
        try:
            return await bot.get_chat_member(message.chat.id, int(parts[1]))
        except Exception:
            return None
    return None


async def require_admin(message: Message) -> bool:
    if not is_group(message):
        await message.answer("این دستور فقط داخل گروه کار می‌کند.")
        return False
    if not await is_admin(message):
        await message.answer("⛔ این دستور مخصوص مدیران است.")
        return False
    return True


@dp.message(Command("setrules"))
async def set_rules(message: Message):
    if not await require_admin(message): return
    text = (message.text or "").partition(" ")[2].strip()
    if not text:
        await message.answer("نمونه: /setrules تبلیغ ممنوع؛ احترام به اعضا الزامی است.")
        return
    group_config(message.chat.id)["rules"] = text[:2500]
    await save_groups()
    await message.answer("✅ قوانین ذخیره شد.")


@dp.message(Command("welcome"))
async def welcome(message: Message):
    if not await require_admin(message): return
    arg = (message.text or "").partition(" ")[2].strip()
    cfg = group_config(message.chat.id)
    if arg.lower() in {"on", "روشن"}:
        cfg["welcome"] = True
    elif arg.lower() in {"off", "خاموش"}:
        cfg["welcome"] = False
    elif arg:
        cfg["welcome"] = True
        cfg["welcome_text"] = arg[:500]
    else:
        await message.answer(f"خوش‌آمد: {'روشن' if cfg['welcome'] else 'خاموش'}\nمتن: {cfg['welcome_text']}")
        return
    await save_groups()
    await message.answer("✅ تنظیم خوش‌آمد ذخیره شد.")


@dp.message(Command("lock"))
@dp.message(Command("unlock"))
async def lock_command(message: Message):
    if not await require_admin(message): return
    parts = (message.text or "").split(maxsplit=1)
    key = parts[1].lower().strip() if len(parts) > 1 else ""
    aliases = {"لینک": "links", "رسانه": "media", "فوروارد": "forward", "منشن": "mentions"}
    key = aliases.get(key, key)
    if key not in DEFAULT_GROUP["locks"]:
        await message.answer("نوع قفل: links، media، forward، mentions")
        return
    enabled = message.text.split()[0].lower() == "/lock"
    group_config(message.chat.id)["locks"][key] = enabled
    await save_groups()
    await message.answer(f"✅ قفل {key} {'فعال' if enabled else 'باز'} شد.")


@dp.message(Command("filter"))
async def filter_command(message: Message):
    if not await require_admin(message): return
    parts = (message.text or "").split(maxsplit=2)
    if len(parts) < 3 or parts[1] not in {"add", "del", "حذف", "افزودن"}:
        await message.answer("نمونه: /filter add کلمه یا /filter del کلمه")
        return
    cfg = group_config(message.chat.id)
    word = parts[2].strip().lower()[:80]
    if parts[1] in {"add", "افزودن"} and word not in cfg["filters"]:
        cfg["filters"].append(word)
    elif parts[1] in {"del", "حذف"}:
        cfg["filters"] = [x for x in cfg["filters"] if x != word]
    await save_groups()
    await message.answer("✅ فیلترها به‌روزرسانی شدند.")


async def moderate_command(message: Message, action: str):
    if not await require_admin(message): return
    user = await target_user(message)
    if not user:
        await message.answer("روی پیام کاربر ریپلای کن یا شناسهٔ عددی او را بنویس.")
        return
    uid = user.user.id if hasattr(user, "user") else user.id
    try:
        if action == "ban":
            await bot.ban_chat_member(message.chat.id, uid)
        elif action == "unban":
            await bot.unban_chat_member(message.chat.id, uid, only_if_banned=True)
        elif action == "mute":
            from aiogram.types import ChatPermissions
            await bot.restrict_chat_member(message.chat.id, uid, permissions=ChatPermissions(can_send_messages=False))
        elif action == "unmute":
            from aiogram.types import ChatPermissions
            await bot.restrict_chat_member(message.chat.id, uid, permissions=ChatPermissions(can_send_messages=True, can_send_other_messages=True, can_add_web_page_previews=True))
        elif action in {"warn", "unwarn"}:
            warnings = group_config(message.chat.id)["warnings"]
            current = int(warnings.get(str(uid), 0))
            current = max(0, current + (1 if action == "warn" else -1))
            warnings[str(uid)] = current
            if current >= MAX_WARNINGS:
                await bot.restrict_chat_member(message.chat.id, uid, permissions=__import__("aiogram.types", fromlist=["ChatPermissions"]).ChatPermissions(can_send_messages=False))
                warnings[str(uid)] = 0
                await message.answer("🚨 سقف اخطار تکمیل شد؛ کاربر موقتاً ساکت شد.")
                await save_groups()
                return
            await save_groups()
            await message.answer(f"⚠️ اخطارهای کاربر: {current}/{MAX_WARNINGS}")
            return
        await message.answer(f"✅ عملیات {action} انجام شد.")
    except Exception as exc:
        log.warning("moderation failed: %s", exc)
        await message.answer("⚠️ دسترسی ربات کافی نیست یا عملیات برای این کاربر مجاز نیست.")


for _command, _action in (("ban", "ban"), ("unban", "unban"), ("mute", "mute"), ("unmute", "unmute"), ("warn", "warn"), ("unwarn", "unwarn")):
    dp.message.register(lambda m, a=_action: moderate_command(m, a), Command(_command))


@dp.message(Command("del"))
async def delete_reply(message: Message):
    if not await require_admin(message): return
    if not message.reply_to_message:
        await message.answer("روی پیامی که باید حذف شود ریپلای کن.")
        return
    try:
        await bot.delete_message(message.chat.id, message.reply_to_message.message_id)
        await message.delete()
        group_config(message.chat.id)["stats"]["deleted"] += 1
        await save_groups()
    except Exception:
        await message.answer("⚠️ حذف پیام ممکن نشد.")


@dp.message(Command("purge"))
async def purge(message: Message):
    if not await require_admin(message): return
    try: count = min(max(int((message.text or "").split()[1]), 1), 100)
    except (ValueError, IndexError): count = 20
    deleted = 0
    for mid in range(message.message_id - count, message.message_id + 1):
        try:
            await bot.delete_message(message.chat.id, mid)
            deleted += 1
        except Exception:
            pass
    await message.answer(f"🧹 {deleted} پیام پاک شد.")


async def on_new_member(message: Message):
    cfg = group_config(message.chat.id)
    if not cfg["welcome"]: return
    for member in message.new_chat_members or []:
        text = cfg["welcome_text"].replace("{name}", member.full_name)
        await message.answer(text[:1000])



def dashboard_keyboard(cfg: dict[str, Any]) -> InlineKeyboardMarkup:
    def state(key: str) -> str:
        return "🟢" if cfg["locks"].get(key) else "⚪️"
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=f"{state('links')} لینک", callback_data="dash:toggle:links"), InlineKeyboardButton(text=f"{state('media')} رسانه", callback_data="dash:toggle:media")],
        [InlineKeyboardButton(text=f"{state('forward')} فوروارد", callback_data="dash:toggle:forward"), InlineKeyboardButton(text=f"{state('mentions')} منشن", callback_data="dash:toggle:mentions")],
        [InlineKeyboardButton(text=f"👋 خوش‌آمد {'روشن' if cfg['welcome'] else 'خاموش'}", callback_data="dash:welcome")],
        [InlineKeyboardButton(text="📜 قوانین", callback_data="dash:rules"), InlineKeyboardButton(text="🔄 تازه‌سازی", callback_data="dash:home")],
    ])


def dashboard_text(cfg: dict[str, Any]) -> str:
    deleted = cfg["stats"].get("deleted", 0)
    warned = cfg["stats"].get("warnings", 0)
    active = sum(1 for v in cfg.get("warnings", {}).values() if int(v) > 0)
    return (
        "🛡 <b>داشبورد نگهبان</b>\n"
        "━━━━━━━━━━━━━━\n"
        f"وضعیت: <b>فعال و آماده</b>\n"
        f"پیام‌های مهار‌شده: <b>{deleted}</b>\n"
        f"اخطارهای ثبت‌شده: <b>{warned}</b>\n"
        f"کاربران دارای اخطار: <b>{active}</b>\n\n"
        "برای تغییر سریع، از دکمه‌های زیر استفاده کن."
    )


async def temporary_notice(chat_id: int, text: str) -> None:
    try:
        notice = await bot.send_message(chat_id, text)
        await asyncio.sleep(NOTICE_TTL)
        await notice.delete()
    except Exception:
        pass


@dp.message(Command("dashboard"))
@dp.message(Command("settings"))
@dp.message(F.text.in_({"داشبورد", "تنظیمات پیشرفته"}))
async def dashboard(message: Message):
    if not await require_admin(message):
        return
    cfg = group_config(message.chat.id)
    await message.answer(dashboard_text(cfg), reply_markup=dashboard_keyboard(cfg), parse_mode="HTML")


@dp.callback_query(F.data.startswith("dash:"))
async def dashboard_callback(callback: CallbackQuery):
    if not callback.message:
        return
    chat_id = callback.message.chat.id
    try:
        member = await bot.get_chat_member(chat_id, callback.from_user.id)
        if member.status not in {"creator", "administrator"}:
            await callback.answer("فقط مدیر گروه دسترسی دارد.", show_alert=True)
            return
    except Exception:
        await callback.answer("دسترسی مدیر قابل بررسی نیست.", show_alert=True)
        return
    cfg = group_config(chat_id)
    action = callback.data.split(":")
    if len(action) == 3 and action[1] == "toggle" and action[2] in cfg["locks"]:
        key = action[2]
        cfg["locks"][key] = not cfg["locks"][key]
        await save_groups()
        await callback.message.edit_text(dashboard_text(cfg), reply_markup=dashboard_keyboard(cfg), parse_mode="HTML")
        await callback.answer(f"قفل {key} {'روشن' if cfg['locks'][key] else 'خاموش'} شد.")
        return
    if len(action) == 2 and action[1] == "welcome":
        cfg["welcome"] = not cfg["welcome"]
        await save_groups()
        await callback.message.edit_text(dashboard_text(cfg), reply_markup=dashboard_keyboard(cfg), parse_mode="HTML")
        await callback.answer("خوش‌آمدگویی به‌روزرسانی شد.")
        return
    if len(action) == 2 and action[1] == "rules":
        await callback.message.answer(f"📜 <b>قوانین فعلی</b>\n\n{cfg['rules']}", parse_mode="HTML")
        await callback.answer()
        return
    await callback.message.edit_text(dashboard_text(cfg), reply_markup=dashboard_keyboard(cfg), parse_mode="HTML")
    await callback.answer("به‌روز شد")


@dp.message(Command("stats"))
@dp.message(F.text == "آمار")
async def stats(message: Message):
    if not await require_admin(message):
        return
    cfg = group_config(message.chat.id)
    await message.answer(dashboard_text(cfg), parse_mode="HTML")


@dp.message(Command("warns"))
async def warns(message: Message):
    if not await require_admin(message):
        return
    user = await target_user(message)
    if not user:
        await message.answer("روی پیام کاربر ریپلای کن تا اخطارهایش را ببینم.")
        return
    uid = user.user.id if hasattr(user, "user") else user.id
    count = group_config(message.chat.id)["warnings"].get(str(uid), 0)
    await message.answer(f"⚠️ اخطارهای این کاربر: <b>{count}/{MAX_WARNINGS}</b>", parse_mode="HTML")


@dp.message()
async def moderation(message: Message):
    if not is_group(message) or not message.from_user or await is_admin(message):
        return
    if message.new_chat_members:
        await on_new_member(message)
        return
    cfg = group_config(message.chat.id)
    text = message.text or message.caption or ""
    now = time.monotonic()
    identity = (message.chat.id, message.from_user.id)
    bucket = [stamp for stamp in FLOOD_BUCKETS.get(identity, []) if now - stamp < 8]
    bucket.append(now)
    FLOOD_BUCKETS[identity] = bucket[-8:]
    repeat = RECENT_TEXTS.get(identity)
    is_repeat = bool(text.strip()) and repeat and repeat[0] == text.strip() and now - repeat[1] < 20
    repeat_count = (repeat[2] + 1) if is_repeat else 1
    RECENT_TEXTS[identity] = (text.strip(), now, repeat_count)
    violation = None
    if len(bucket) >= 6:
        violation = "ارسال سریع پیام‌ها"
    elif repeat_count >= 3:
        violation = "پیام تکراری"
    if not violation and cfg["locks"].get("links") and LINK_RE.search(text): violation = "لینک"
    elif not violation and cfg["locks"].get("mentions") and MENTION_RE.search(text): violation = "منشن"
    elif not violation and cfg["locks"].get("forward") and (message.forward_origin is not None): violation = "فوروارد"
    elif not violation and cfg["locks"].get("media") and (message.photo or message.video or message.document or message.animation or message.audio or message.voice): violation = "رسانه"
    elif not violation and any(word and word in text.casefold() for word in cfg["filters"]): violation = "کلمهٔ فیلترشده"
    if not violation: return
    try:
        await message.delete()
        cfg["stats"]["deleted"] += 1
        if violation in {"ارسال سریع پیام‌ها", "پیام تکراری"}:
            cfg["stats"]["warnings"] = cfg["stats"].get("warnings", 0) + 1
        await save_groups()
        notice = await message.answer(f"🧹 پیام به‌دلیل <b>{violation}</b> مهار شد.", parse_mode="HTML")
        await asyncio.sleep(4)
        await notice.delete()
    except Exception as exc:
        log.debug("moderation delete failed: %s", exc)


@app.on_event("startup")
async def startup():
    base_url = os.getenv("RENDER_EXTERNAL_URL")
    if not base_url:
        raise RuntimeError("RENDER_EXTERNAL_URL is missing")
    await bot.set_webhook(base_url.rstrip("/") + WEBHOOK_PATH, drop_pending_updates=True)


@app.on_event("shutdown")
async def shutdown():
    await bot.delete_webhook()
    await bot.session.close()


@app.get("/health")
async def health():
    return {"ok": True, "service": "negahban", "storage": "json"}


async def process_update(update: Update):
    try:
        await dp.feed_update(bot, update)
    except Exception:
        log.exception("Update processing failed")


@app.post(WEBHOOK_PATH)
async def webhook(request: Request):
    try:
        update = Update.model_validate(await request.json(), context={"bot": bot})
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid update") from exc
    task = asyncio.create_task(process_update(update))
    BACKGROUND_TASKS.add(task)
    task.add_done_callback(BACKGROUND_TASKS.discard)
    return JSONResponse({"ok": True})
