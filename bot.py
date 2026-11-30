import asyncio
import logging
import os
import subprocess
import tempfile
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, Command
from aiogram.types import Message
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.memory import MemoryStorage
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display

BOT_TOKEN = os.environ["BOT_TOKEN"]
OWNER_ID = int(os.getenv("OWNER_ID", "0"))
MAX_VIDEO_MB = int(os.getenv("MAX_VIDEO_MB", "45"))

logging.basicConfig(level=logging.INFO)
bot = Bot(BOT_TOKEN)
dp = Dispatcher(storage=MemoryStorage())


class EditVideo(StatesGroup):
    waiting_video = State()
    waiting_text = State()


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def render_overlay(text: str, width: int, height: int, fps: int, seconds: float, folder: Path):
    # Shape Persian/Arabic text for correct right-to-left rendering.
    shaped = get_display(arabic_reshaper.reshape(text))
    font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    font_size = max(28, min(72, width // 14))
    font = ImageFont.truetype(font_path, font_size)
    frames = max(1, int(fps * seconds))
    for i in range(frames):
        frame = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(frame)
        box = draw.textbbox((0, 0), shaped, font=font, stroke_width=2)
        tw, th = box[2] - box[0], box[3] - box[1]
        x = (width - tw) // 2
        # Smooth upward entrance, then a subtle floating motion.
        progress = min(1.0, i / max(1, fps * 0.7))
        y = int(height * 0.78 - progress * 35 + 5 * __import__("math").sin(i / 8))
        alpha = int(255 * min(1.0, i / max(1, fps * 0.45)))
        draw.text((x, y), shaped, font=font, fill=(255, 255, 255, alpha),
                  stroke_width=3, stroke_fill=(0, 0, 0, alpha))
        frame.save(folder / f"frame_{i:05d}.png")


async def process_video(message: Message, text: str):
    status = await message.answer("🎬 دارم متن متحرک رو روی ویدیو می‌ذارم…")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        src = folder / "input.mp4"
        overlay = folder / "overlay.mp4"
        out = folder / "output.mp4"
        tg_file = await bot.get_file(message.video.file_id if message.video else message.document.file_id)
        await bot.download_file(tg_file.file_path, destination=src)

        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,r_frame_rate,duration",
             "-of", "default=noprint_wrappers=1", str(src)],
            check=True, capture_output=True, text=True
        ).stdout
        vals = dict(line.split("=", 1) for line in probe.strip().splitlines() if "=" in line)
        width, height = int(vals["width"]), int(vals["height"])
        num, den = vals.get("r_frame_rate", "25/1").split("/")
        fps = max(10, min(30, round(float(num) / float(den))))
        duration = float(vals.get("duration", "10"))
        render_overlay(text, width, height, fps, duration, folder)

        run(["ffmpeg", "-y", "-framerate", str(fps), "-i", str(folder / "frame_%05d.png"),
             "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", str(overlay)])
        run(["ffmpeg", "-y", "-i", str(src), "-i", str(overlay),
             "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1",
             "-map", "0:a?", "-c:v", "libx264", "-preset", "veryfast",
             "-crf", "23", "-c:a", "copy", "-movflags", "+faststart", str(out)])
        await message.answer_video(out.open("rb"), caption="✅ ویدیوت آماده شد!")
    await status.delete()


@dp.message(CommandStart())
async def start(message: Message):
    await message.answer(
        "سلام! 🎥\nبرای ساخت ویدیوی متن‌دار، دستور /edit رو بزن، "
        "بعد ویدیو و متن دلخواهت رو بفرست.\n"
        "فعلاً افکت ورود نرم و حرکت شناور متن فعاله."
    )


@dp.message(Command("edit"))
async def edit(message: Message, state: FSMContext):
    await state.set_state(EditVideo.waiting_video)
    await message.answer("ویدیوت رو بفرست (حداکثر ۴۵ مگابایت).")


@dp.message(EditVideo.waiting_video, F.video)
async def receive_video(message: Message, state: FSMContext):
    if message.video.file_size > MAX_VIDEO_MB * 1024 * 1024:
        return await message.answer(f"حجم ویدیو باید کمتر از {MAX_VIDEO_MB} مگابایت باشه.")
    await state.update_data(video_id=message.video.file_id)
    await state.set_state(EditVideo.waiting_text)
    await message.answer("حالا متنی که می‌خوای روی ویدیو بیاد رو بفرست.")


@dp.message(EditVideo.waiting_video, F.document)
async def receive_document(message: Message, state: FSMContext):
    if not (message.document.mime_type or "").startswith("video/"):
        return await message.answer("لطفاً فایل ویدیویی بفرست.")
    if message.document.file_size > MAX_VIDEO_MB * 1024 * 1024:
        return await message.answer(f"حجم ویدیو باید کمتر از {MAX_VIDEO_MB} مگابایت باشه.")
    await state.update_data(video_id=message.document.file_id)
    await state.set_state(EditVideo.waiting_text)
    await message.answer("حالا متنی که می‌خوای روی ویدیو بیاد رو بفرست.")


@dp.message(EditVideo.waiting_text, F.text)
async def receive_text(message: Message, state: FSMContext):
    data = await state.get_data()
    file = await bot.get_file(data["video_id"])
    # Download as a temporary Telegram video message to reuse the processor.
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "input.mp4"
        await bot.download_file(file.file_path, destination=src)
        fake_message = message
        status = await message.answer("🎬 در حال پردازش ویدیو…")
        try:
            # process the downloaded file using the shared FFmpeg pipeline
            output = await render_file(src, message.text, Path(tmp))
            await message.answer_video(output.open("rb"), caption="✅ ویدیوت آماده شد!")
        except Exception:
            logging.exception("Video processing failed")
            await message.answer("پردازش ویدیو ناموفق بود. لطفاً یک ویدیوی کوتاه‌تر امتحان کن.")
        finally:
            await status.delete()
    await state.clear()


async def render_file(src: Path, text: str, folder: Path) -> Path:
    overlay, out = folder / "overlay.webm", folder / "output.mp4"
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,r_frame_rate,duration",
         "-of", "default=noprint_wrappers=1", str(src)],
        check=True, capture_output=True, text=True
    ).stdout
    vals = dict(line.split("=", 1) for line in probe.strip().splitlines() if "=" in line)
    width, height = int(vals["width"]), int(vals["height"])
    num, den = vals.get("r_frame_rate", "25/1").split("/")
    fps = max(10, min(30, round(float(num) / float(den))))
    duration = min(60.0, float(vals.get("duration", "10")))
    render_overlay(text[:180], width, height, fps, duration, folder)
    run(["ffmpeg", "-y", "-framerate", str(fps), "-i", str(folder / "frame_%05d.png"),
         "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", str(overlay)])
    run(["ffmpeg", "-y", "-i", str(src), "-i", str(overlay),
         "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1",
         "-map", "0:a?", "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "23", "-c:a", "copy", "-movflags", "+faststart", str(out)])
    return out


@dp.message()
async def fallback(message: Message):
    await message.answer("برای شروع دستور /edit رو بزن.")


async def main():
    if not BOT_TOKEN:
        raise RuntimeError("BOT_TOKEN is missing")
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
