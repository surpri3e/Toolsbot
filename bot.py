import asyncio
import logging
import os
import subprocess
import tempfile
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
WEBHOOK_PATH = "/telegram/webhook"
logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

bot = Bot(BOT_TOKEN)
dp = Dispatcher(storage=MemoryStorage())
app = FastAPI(title="Toolsbot")


class EditVideo(StatesGroup):
    waiting_video = State()
    waiting_text = State()


def run(cmd):
    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
    except subprocess.CalledProcessError as exc:
        log.error("ffmpeg failed (rc=%s): %s", exc.returncode, exc.stderr.decode("utf-8", "replace")[-2000:])
        raise


def render_overlay(text: str, width: int, height: int, folder: Path) -> Path:
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    shaped = get_display(arabic_reshaper.reshape(text))
    font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    font = ImageFont.truetype(font_path, max(24, min(64, width // 16)))
    box = draw.textbbox((0, 0), shaped, font=font, stroke_width=2)
    tw = box[2] - box[0]
    x = max(8, (width - tw) // 2)
    y = max(8, int(height * 0.78))
    draw.text((x, y), shaped, font=font, fill=(255, 255, 255, 255),
              stroke_width=3, stroke_fill=(0, 0, 0, 230))
    path = folder / "overlay.png"
    image.save(path, optimize=True)
    return path


def render_file(src: Path, text: str, folder: Path) -> Path:
    out = folder / "output.mp4"
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height:format=duration",
         "-of", "default=noprint_wrappers=1", str(src)],
        check=True, capture_output=True, text=True, timeout=30
    ).stdout
    vals = dict(line.split("=", 1) for line in probe.strip().splitlines() if "=" in line)
    width, height = int(vals["width"]), int(vals["height"])
    duration = min(45.0, float(vals.get("duration", "10")))
    overlay = render_overlay(text[:180], width, height, folder)
    run([
        "ffmpeg", "-y", "-i", str(src), "-loop", "1", "-i", str(overlay),
        "-filter_complex",
        "[1:v]format=rgba,fade=t=in:st=0:d=0.7:alpha=1[ov];"
        # The overlay PNG is full-frame and the text is already drawn at 78% height,
        # so only a small vertical bob is applied here (not another H*0.78 offset).
        "[0:v][ov]overlay=x=0:y='5*sin(2*PI*t)':shortest=1:format=auto,format=yuv420p[out]",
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
    await callback.message.answer("برای شروع، دکمه «ساخت متن متحرک» رو بزن؛ بعد ویدیو و سپس متن رو بفرست.")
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
    data = await state.get_data()
    status = await message.answer("🎬 دارم ویدیوت رو آماده می‌کنم…")
    try:
        tg_file = await bot.get_file(data["video_id"])
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            src = folder / "input.mp4"
            await bot.download_file(tg_file.file_path, destination=src)
            output = await asyncio.to_thread(render_file, src, message.text, folder)
            await message.answer_video(FSInputFile(str(output)), caption="✅ ویدیوت آماده شد!")
    except Exception:
        log.exception("Video processing failed")
        await message.answer("⚠️ پردازش ویدیو ناموفق بود. دوباره /edit رو بزن و یک ویدیو کوتاه امتحان کن.")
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


@app.post(WEBHOOK_PATH)
async def telegram_webhook(request: Request):
    try:
        data = await request.json()
        update = Update.model_validate(data, context={"bot": bot})
        await dp.feed_update(bot, update)
        return JSONResponse({"ok": True})
    except Exception as exc:
        log.exception("Webhook update failed")
        raise HTTPException(status_code=400, detail="Invalid update") from exc
