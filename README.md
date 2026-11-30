# Toolsbot

Telegram bot for adding animated Persian/Arabic text overlays to videos.

## Features
- Send `/edit`, then a video, then the text to overlay.
- Animated text entrance and subtle floating motion.
- Persian/Arabic shaping and right-to-left layout.
- FFmpeg-based video rendering.

## Local run
1. Install FFmpeg and DejaVu Sans fonts.
2. Install dependencies: `pip install -r requirements.txt`
3. Set `BOT_TOKEN` and `OWNER_ID` environment variables.
4. Run: `python bot.py`

## Render
This repo includes a Docker-based background worker Blueprint. Create a Blueprint in Render from this repository, then set the secret `BOT_TOKEN` in the Render dashboard before deploying.
