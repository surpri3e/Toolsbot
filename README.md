# Toolsbot

Telegram bot for adding animated Persian/Arabic text overlays to videos.

## Features
- Send `/edit` (or press the button), then a video, then the text, then choose the text position (top / middle / bottom).
- Text slides up from below with a fade-in, then floats gently.
- Long text is wrapped automatically into several centered lines; the font shrinks to fit.
- Persian/Arabic shaping and right-to-left layout.
- Phone videos recorded with rotation metadata are handled correctly.
- Videos longer than `MAX_SECONDS` (default 45) are trimmed.
- FFmpeg-based rendering; ffmpeg errors are written to the log.
- Uses the Vazirmatn font when installed (the Docker image tries to install it), otherwise DejaVu Sans Bold.

## Environment variables
| Name | Default | Purpose |
| --- | --- | --- |
| `BOT_TOKEN` | required | Telegram bot token |
| `RENDER_EXTERNAL_URL` | required | Public base URL used to register the webhook |
| `MAX_VIDEO_MB` | `100` (`render.yaml` sets `20`) | Maximum accepted video size |
| `MAX_SECONDS` | `45` | Maximum rendered duration |

## Local run
1. Install FFmpeg and DejaVu Sans fonts (optionally `fonts-vazirmatn`).
2. Install dependencies: `pip install -r requirements.txt`
3. Set `BOT_TOKEN` and `RENDER_EXTERNAL_URL`.
4. Run: `uvicorn bot:app --host 0.0.0.0 --port 10000`

## Render
This repo includes a Docker-based Blueprint (`render.yaml`). Create a Blueprint in Render from this repository, then set the secret `BOT_TOKEN` in the Render dashboard before deploying.
