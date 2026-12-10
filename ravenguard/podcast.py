"""Admin podcast/music splitter that lives entirely in the bot chat.

MP3 is cut on frame boundaries (no re-encoding, no quality loss) in pure stdlib Python.
Telegram bots can only download files up to 20 MB through the standard Bot API.
"""
BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
SR = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}


def frame_at(b, p):
    """Return (length, seconds) of the Layer-III frame at b[p], or None."""
    if p + 4 > len(b) or b[p] != 0xFF or (b[p + 1] & 0xE0) != 0xE0:
        return None
    ver, layer, bi, si, pad = (b[p + 1] >> 3) & 3, (b[p + 1] >> 1) & 3, b[p + 2] >> 4, (b[p + 2] >> 2) & 3, (b[p + 2] >> 1) & 1
    if ver == 1 or layer != 1 or bi in (0, 15) or si == 3:
        return None
    kbps, sr, m1 = (BR1 if ver == 3 else BR2)[bi], SR[ver][si], ver == 3
    return (144 if m1 else 72) * kbps * 1000 // sr + pad, (1152 if m1 else 576) / sr


def cut_mp3(data, seg_sec):
    """Cut points [(start, end, seconds)] for parts of ~seg_sec; data may be bytes or an mmap. Parts of ~seg_sec seconds. Returns [(bytes, seconds)]; the last part may be shorter.
    Raises ValueError('no-mp3') when no MP3 frames are found."""
    n, pos = len(data), 0
    if data[:3] == b"ID3" and n > 10:
        pos = 10 + ((data[6] & 127) << 21 | (data[7] & 127) << 14 | (data[8] & 127) << 7 | (data[9] & 127))
        if data[5] & 0x10:
            pos += 10
    cuts, start, t, cut_t, frames = [], 0, 0.0, 0.0, 0
    while pos < n - 4:
        f = frame_at(data, pos)
        if not f or f[0] <= 4 or (pos + f[0] < n - 4 and not frame_at(data, pos + f[0])):
            pos += 1                                  # resync byte by byte
            continue
        if frames and t - cut_t >= seg_sec - 1e-6:
            cuts.append((start, pos, t - cut_t)); start, cut_t = pos, t
        t += f[1]; frames += 1; pos += f[0]
    if not frames:
        raise ValueError("no-mp3")
    cuts.append((start, n, t - cut_t))
    return cuts


def split_mp3(data, seg_sec):
    return [(data[a:b], d) for a, b, d in cut_mp3(data, seg_sec)]


MAX_PART = 49_000_000     # Bot API upload limit is 50 MB per file
MAX_URL = 600_000_000


def max_minutes(kbps):
    return max(1, int(MAX_PART * 8 / (kbps * 1000) / 60) - 1)


def fetch_url(url, dest, limit=MAX_URL, timeout=60):
    """Stream a direct http(s) link to the file `dest` (follows redirects). Returns bytes written."""
    import urllib.request
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    n = 0
    with urllib.request.urlopen(req, timeout=timeout) as r, open(dest, "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            n += len(chunk)
            if n > limit:
                raise ValueError("too-big")
            f.write(chunk)
    return n
