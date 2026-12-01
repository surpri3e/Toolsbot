import asyncio
import json
import logging
import os
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import Message, Update, InlineKeyboardMarkup, InlineKeyboardButton, FSInputFile
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display

BOT_TOKEN = os.environ["BOT_TOKEN"]
MAX_VIDEO_MB = int(os.getenv("MAX_VIDEO_MB", "100"))
MAX_SECONDS = float(os.getenv("MAX_SECONDS", "45"))
MAX_TEXT_CHARS = 180
MAX_LINES = 5
WEBHOOK_PATH = "/telegram/webhook"
POSITIONS = {"top": 0.12, "mid": 0.5, "bot": 0.86}  # vertical anchor, fraction of frame height
logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

bot = Bot(BOT_TOKEN)
dp = Dispatcher(storage=MemoryStorage())
app = FastAPI(title="Toolsbot")
BACKGROUND_TASKS: set = set()
RENDER_SLOT = asyncio.Semaphore(1)  # one render at a time keeps small servers from running out of CPU/RAM


class EditVideo(StatesGroup):
    waiting_video = State()
    waiting_text = State()
    waiting_position = State()


def run(cmd):
    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
    except subprocess.CalledProcessError as exc:
        log.error("ffmpeg failed (rc=%s): %s", exc.returncode, exc.stderr.decode("utf-8", "replace")[-2000:])
        raise


@lru_cache(maxsize=1)
def find_font() -> str:
    """Prefer Vazirmatn (best Persian look) when installed, else fall back to DejaVu."""
    root = Path("/usr/share/fonts")
    if root.exists():
        for pattern in ("**/*azirmatn*Bold*.ttf", "**/*azirmatn*.ttf"):
            hit = next(iter(sorted(root.glob(pattern))), None)
            if hit:
                log.info("Using font %s", hit)
                return str(hit)
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf"):
        path = root / "truetype" / "dejavu" / name
        if path.exists():
            log.info("Using font %s", path)
            return str(path)
    raise RuntimeError("No usable font found (install fonts-dejavu-core)")


def shape(text: str) -> str:
    return get_display(arabic_reshaper.reshape(text))


def wrap_text(text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    """Greedy word wrap on the logical string; each line is measured as it will be drawn."""
    lines: list[str] = []
    for paragraph in text.splitlines() or [""]:
        words = paragraph.split()
        current = ""
        for word in words:
            candidate = f"{current} {word}".strip()
            if not current or font.getlength(shape(candidate)) <= max_width:
                current = candidate
            else:
                lines.append(current)
                current = word
        lines.append(current)
    return [line for line in lines if line.strip()] or [""]


def render_overlay(text: str, width: int, height: int, folder: Path, position: str = "bot") -> Path:
    """Full-frame transparent PNG with the text already placed (ffmpeg only adds motion)."""
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    max_text_width = int(width * 0.86)
    size = max(26, min(72, width // 13))
    while True:
        font = ImageFont.truetype(find_font(), size)
        lines = wrap_text(text, font, max_text_width)
        widest = max(font.getlength(shape(line)) for line in lines)
        if (widest <= max_text_width and len(lines) <= MAX_LINES) or size <= 26:
            break
        size -= 4
    lines = lines[:MAX_LINES]  # only reached when even the smallest font cannot fit the text

    line_height = int(size * 1.5)
    block_height = line_height * len(lines)
    anchor = POSITIONS.get(position, POSITIONS["bot"])
    if position == "bot":
        top = int(height * anchor) - block_height
    elif position == "mid":
        top = int(height * anchor) - block_height // 2
    else:
        top = int(height * anchor)
    top = max(8, min(top, height - block_height - 8))

    stroke = max(3, size // 14)
    for i, line in enumerate(lines):
        shaped = shape(line)
        box = draw.textbbox((0, 0), shaped, font=font, stroke_width=stroke)
        x = (width - (box[2] - box[0])) // 2 - box[0]
        draw.text((x, top + i * line_height), shaped, font=font, fill=(255, 255, 255, 255),
                  stroke_width=stroke, stroke_fill=(0, 0, 0, 235))
    path = folder / "overlay.png"
    image.save(path, optimize=True)
    return path


def probe_video(src: Path) -> tuple[int, int, float]:
    """Return displayed (width, height, duration), accounting for phone rotation metadata."""
    raw = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-of", "json",
         "-show_entries", "stream=width,height:stream_side_data=rotation:stream_tags=rotate:format=duration",
         str(src)],
        check=True, capture_output=True, text=True, timeout=30
    ).stdout
    info = json.loads(raw)
    stream = info["streams"][0]
    width, height = int(stream["width"]), int(stream["height"])
    rotation = 0.0
    for side in stream.get("side_data_list", []):
        if "rotation" in side:
            rotation = float(side["rotation"])
    if not rotation and "rotate" in stream.get("tags", {}):
        rotation = float(stream["tags"]["rotate"])
    if int(abs(rotation)) % 180 == 90:
        width, height = height, width
    try:
        duration = float(info.get("format", {}).get("duration", 10))
    except (TypeError, ValueError):
        duration = 10.0
    return width, height, duration


def render_file(src: Path, text: str, folder: Path, position: str = "bot") -> Path:
    out = folder / "output.mp4"
    width, height, duration = probe_video(src)
    duration = min(MAX_SECONDS, duration)
    overlay = render_overlay(text[:MAX_TEXT_CHARS], width, height, folder, position)
    # Entrance: slides up from below with ease-out while fading in, then floats gently.
    motion = "5*sin(2*PI*t)+70*pow(max(0\\,1-t/0.7)\\,2)"
    run([
        "ffmpeg", "-y", "-i", str(src), "-loop", "1", "-i", str(overlay),
        "-filter_complex",
        "[1:v]format=rgba,fade=t=in:st=0:d=0.7:alpha=1[ov];"
        f"[0:v][ov]overlay=x=0:y='{motion}':shortest=1:format=auto,format=yuv420p[out]",
        # Map the filtered stream explicitly; "-map 0:v:0" would use the raw input and drop the text.
        "-map", "[out]", "-map", "0:a?", "-c:v", "libx264",
        "-preset", "ultrafast", "-crf", "26", "-threads", "1",
        "-c:a", "aac", "-b:a", "128k", "-t", str(duration),
        "-movflags", "+faststart", str(out)
    ])
    return out


def main_keyboard():
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🎬 ساخت متن متحرک", callback_data="make_edit")],
        [InlineKeyboardButton(text="✨ راهنمای استفاده", callback_data="help")]
    ])


def position_keyboard():
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="⬆️ بالا", callback_data="pos:top"),
        InlineKeyboardButton(text="⏺ وسط", callback_data="pos:mid"),
        InlineKeyboardButton(text="⬇️ پایین", callback_data="pos:bot"),
    ]])


@dp.message(CommandStart())
async def start(message: Message):
    await message.answer(
        "✨ به ربات ابزارهای ویدیویی خوش اومدی!\n\n"
        "🎬 برای ساخت ویدیوی متن‌دار، دکمه زیر رو بزن یا /edit رو ارسال کن.\n"
        "متن فارسی با افکت ورود و حرکت شناور روی ویدیو قرار می‌گیره.",
        reply_markup=main_keyboard()
    )


@dp.callback_query(F.data == "make_edit")
async def start_edit_callback(callback, state: FSMContext):
    await state.set_state(EditVideo.waiting_video)
    await callback.message.answer(f"🎥 ویدیوت رو بفرست (حداکثر {MAX_VIDEO_MB} مگابایت).")
    await callback.answer()


@dp.callback_query(F.data == "help")
async def help_callback(callback):
    await callback.message.answer(
        "برای شروع، دکمه «ساخت متن متحرک» رو بزن؛ بعد ویدیو، سپس متن و در آخر جای متن "
        f"(بالا/وسط/پایین) رو انتخاب کن. ویدیوهای بلندتر از {int(MAX_SECONDS)} ثانیه کوتاه می‌شن."
    )
    await callback.answer()


@dp.message(Command("edit"))
async def edit(message: Message, state: FSMContext):
    await state.set_state(EditVideo.waiting_video)
    await message.answer(f"🎥 ویدیوت رو بفرست (حداکثر {MAX_VIDEO_MB} مگابایت).")


async def accept_video(message: Message, state: FSMContext, file_id: str, size: int):
    if size > MAX_VIDEO_MB * 1024 * 1024:
        await message.answer(f"حجم ویدیو باید کمتر از {MAX_VIDEO_MB} مگابایت باشه.")
        return
    await state.update_data(video_id=file_id)
    await state.set_state(EditVideo.waiting_text)
    await message.answer("💬 حالا متنی که می‌خوای روی ویدیو بیاد رو بفرست.")


@dp.message(EditVideo.waiting_video, F.video)
async def receive_video(message: Message, state: FSMContext):
    await accept_video(message, state, message.video.file_id, message.video.file_size or 0)


@dp.message(EditVideo.waiting_video, F.document)
async def receive_document(message: Message, state: FSMContext):
    if not (message.document.mime_type or "").startswith("video/"):
        await message.answer("لطفاً فایل ویدیویی بفرست.")
        return
    await accept_video(message, state, message.document.file_id, message.document.file_size or 0)


@dp.message(EditVideo.waiting_text, F.text)
async def receive_text(message: Message, state: FSMContext):
    await state.update_data(text=message.text)
    await state.set_state(EditVideo.waiting_position)
    await message.answer("📍 متن کجای ویدیو باشه؟", reply_markup=position_keyboard())


@dp.callback_query(EditVideo.waiting_position, F.data.startswith("pos:"))
async def receive_position(callback, state: FSMContext):
    position = callback.data.split(":", 1)[1]
    if position not in POSITIONS:
        position = "bot"
    await callback.answer()
    data = await state.get_data()
    status = await callback.message.answer("🎬 دارم ویدیوت رو آماده می‌کنم…")
    try:
        tg_file = await bot.get_file(data["video_id"])
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            src = folder / "input.mp4"
            await bot.download_file(tg_file.file_path, destination=src)
            async with RENDER_SLOT:
                output = await asyncio.to_thread(render_file, src, data["text"], folder, position)
            await callback.message.answer_video(FSInputFile(str(output)), caption="✅ ویدیوت آماده شد!")
    except Exception:
        log.exception("Video processing failed")
        await callback.message.answer("⚠️ پردازش ویدیو ناموفق بود. دوباره /edit رو بزن و یک ویدیو کوتاه امتحان کن.")
    finally:
        await status.delete()
        await state.clear()


@dp.message()
async def fallback(message: Message):
    await message.answer("برای شروع دکمه ساخت متن متحرک رو بزن یا /edit رو ارسال کن.", reply_markup=main_keyboard())


@app.on_event("startup")
async def on_startup():
    base_url = os.environ.get("RENDER_EXTERNAL_URL")
    if not base_url:
        raise RuntimeError("RENDER_EXTERNAL_URL is missing")
    await bot.set_webhook(base_url.rstrip("/") + WEBHOOK_PATH, drop_pending_updates=True)


@app.on_event("shutdown")
async def on_shutdown():
    await bot.delete_webhook()
    await bot.session.close()


@app.get("/health")
async def health():
    return {"ok": True}


async def process_update(update: Update):
    try:
        await dp.feed_update(bot, update)
    except Exception:
        log.exception("Update processing failed")


@app.post(WEBHOOK_PATH)
async def telegram_webhook(request: Request):
    try:
        data = await request.json()
        update = Update.model_validate(data, context={"bot": bot})
    except Exception as exc:
        log.exception("Invalid webhook update")
        raise HTTPException(status_code=400, detail="Invalid update") from exc
    # Answer Telegram immediately; slow video rendering must not hold the webhook request open,
    # otherwise Telegram times out and re-delivers the same update.
    task = asyncio.create_task(process_update(update))
    BACKGROUND_TASKS.add(task)
    task.add_done_callback(BACKGROUND_TASKS.discard)
    return JSONResponse({"ok": True})
