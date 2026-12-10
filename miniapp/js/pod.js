// Podcast splitter (admin only). Cuts a long MP3 into N-minute parts at frame boundaries (no re-encoding, no quality loss),
// then sends every part to the admin's own Telegram chat through the bot. All cutting happens on the phone.
import { API } from "./config.js";

const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
const BLOCK = 4 << 20;

export function frameAt(b, p) {            // b: Uint8Array-like; returns {len, dur, kbps} or null
  if (b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[p + 1] >> 3) & 3, layer = (b[p + 1] >> 1) & 3, bi = b[p + 2] >> 4, si = (b[p + 2] >> 2) & 3, pad = (b[p + 2] >> 1) & 1;
  if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) return null;   // Layer III only
  const kbps = (ver === 3 ? BR1 : BR2)[bi], sr = SR[ver][si], m1 = ver === 3;
  return { len: Math.floor(((m1 ? 144 : 72) * kbps * 1000) / sr) + pad, dur: (m1 ? 1152 : 576) / sr, kbps };
}

class Reader {
  constructor(blob) { this.blob = blob; this.base = -1; this.buf = null; }
  async ensure(pos, n = 8) { if (this.base >= 0 && pos >= this.base && pos + n <= this.base + this.buf.length) return true; if (pos >= this.blob.size) return false; this.buf = new Uint8Array(await this.blob.slice(pos, Math.min(this.blob.size, pos + BLOCK + 4096)).arrayBuffer()); this.base = pos; return this.buf.length >= Math.min(n, this.blob.size - pos); }
  at(pos) { return this.buf[pos - this.base]; }
  view(pos) { return { 0: this.at(pos), 1: this.at(pos + 1), 2: this.at(pos + 2), 3: this.at(pos + 3) }; }
}

/** Scan the file and return cut points. segSec: wanted part length in seconds. */
export async function splitMp3(blob, segSec, onProgress) {
  const rd = new Reader(blob), size = blob.size;
  let pos = 0;
  if (await rd.ensure(0, 10) && rd.at(0) === 0x49 && rd.at(1) === 0x44 && rd.at(2) === 0x33) pos = 10 + ((rd.at(6) & 127) << 21 | (rd.at(7) & 127) << 14 | (rd.at(8) & 127) << 7 | (rd.at(9) & 127)) + (rd.at(5) & 0x10 ? 10 : 0);
  const cuts = [{ a: 0, dur: 0, startT: 0 }]; let t = 0, frames = 0, kbpsSum = 0, lost = 0, lastCutT = 0, end = pos;
  let lastTick = 0;
  while (pos < size - 4) {
    if (!(await rd.ensure(pos, 8))) break;
    const h = rd.view(pos);
    const info = frameAt({ 0: h[0], 1: h[1], 2: h[2], 3: h[3] }, 0);
    let ok = !!info && info.len > 4;
    if (ok && pos + info.len < size - 4) { if (await rd.ensure(pos + info.len, 4)) ok = !!frameAt(rd.view(pos + info.len), 0); }
    if (!ok) { pos++; lost++; continue; }          // resync byte by byte
    if (t - lastCutT >= segSec - 1e-6 && frames > 0) { cuts[cuts.length - 1].b = pos; cuts[cuts.length - 1].dur = t - lastCutT; cuts.push({ a: pos }); lastCutT = t; }
    t += info.dur; frames++; kbpsSum += info.kbps; pos += info.len; end = pos;
    if (onProgress && pos - lastTick > (2 << 20)) { lastTick = pos; onProgress(pos / size); }
  }
  if (!frames) throw new Error("no-mp3");
  const last = cuts[cuts.length - 1]; last.b = size; last.dur = t - lastCutT;
  return { parts: cuts.filter((c) => c.b > c.a), total: t, kbps: Math.round(kbpsSum / frames), frames, lost };
}

export async function uploadPart(blob, meta, initData) {
  let lastErr = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(API + "/api/pod", { method: "POST", headers: { "Content-Type": "audio/mpeg", "X-Init": encodeURIComponent(initData || ""), "X-Meta": encodeURIComponent(JSON.stringify(meta)) }, body: blob });
      const j = await r.json().catch(() => ({ ok: false, error: "HTTP " + r.status }));
      if (j.ok) return { ok: true };
      lastErr = j.error || "خطا"; if (r.status < 500) break;
    } catch { lastErr = "ارتباط قطع شد"; }
    await new Promise((s) => setTimeout(s, 2500));
  }
  return { ok: false, error: lastErr };
}

const MAXB = 48 * 1024 * 1024;
export function openPodSheet({ el, toast, fa, sfx, initData }) {
  const m = el(`<div class="modal"><div class="sheet"><h2>✂️ تقطیع پادکست / موزیک</h2>
    <p style="font-size:12.5px;line-height:1.8">فایل MP3 رو انتخاب کن و بگو هر قطعه چند دقیقه باشه. برش بدون افت کیفیت انجام میشه و همهٔ قطعه‌ها به‌ترتیب توی چت ربات برات میان. قطعهٔ آخر ممکنه کوتاه‌تر باشه.</p>
    <input type="file" id="pf" accept="audio/mpeg,.mp3" class="inp">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0" id="chips">${[10, 15, 20, 30, 45, 60].map((v) => `<button class="btn ghost" data-m="${v}" style="padding:6px 12px;font-size:13px">${fa(v)}</button>`).join("")}</div>
    <input class="inp" id="pm" type="number" min="1" max="240" value="30" placeholder="هر قطعه چند دقیقه؟">
    <input class="inp" id="pt" maxlength="60" placeholder="عنوان قطعه‌ها (اختیاری)">
    <div id="pst" style="font-size:13px;line-height:1.9;margin:6px 0;max-height:34vh;overflow:auto"></div>
    <div class="btns"><button class="btn ghost" id="px">بستن</button><button class="btn" id="pg">شروع</button></div></div></div>`);
  document.body.appendChild(m);
  const $ = (s) => m.querySelector(s), st = $("#pst"); let busy = false, stop = false;
  m.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { $("#pm").value = b.dataset.m; sfx.tap(); }));
  $("#px").onclick = () => { stop = true; m.remove(); };
  const say = (h) => { st.innerHTML = h; };
  $("#pg").onclick = async () => {
    if (busy) return; const f = $("#pf").files[0], mins = Math.max(1, Math.min(240, +$("#pm").value || 30));
    if (!f) return toast("اول فایل رو انتخاب کن");
    busy = true; stop = false; $("#pg").disabled = true; const title = $("#pt").value.trim() || f.name.replace(/\.[^.]+$/, "").slice(0, 60) || "پادکست";
    try {
      say("⏳ در حال بررسی فایل…");
      let plan = await splitMp3(f, mins * 60, (p) => say(`⏳ در حال بررسی فایل… ${fa(Math.round(p * 100))}٪`));
      let big = Math.max(...plan.parts.map((p) => p.b - p.a));
      if (big > MAXB) {
        const maxMin = Math.max(1, Math.floor((MAXB * 8) / (plan.kbps * 1000) / 60) - 1);
        say(`⚠️ قطعه‌های ${fa(mins)} دقیقه‌ای بزرگ‌تر از ۴۸ مگابایت میشن (حد تلگرام برای ربات ۵۰ مگابایته). با کیفیت این فایل (${fa(plan.kbps)} کیلوبیت) حداکثر ${fa(maxMin)} دقیقه ممکنه؛ عدد رو کم کن و دوباره بزن.`); $("#pm").value = maxMin; busy = false; $("#pg").disabled = false; return;
      }
      const n = plan.parts.length, rows = plan.parts.map((p, i) => `<div id="r${i}">▫️ قطعه ${fa(i + 1)} — ${fa(Math.round(p.dur / 60))} دقیقه · ${fa((((p.b - p.a) / 1048576)).toFixed(1))} مگ</div>`).join("");
      say(`<b>${fa(n)} قطعه از ${fa(Math.round(plan.total / 60))} دقیقه</b>${rows}`);
      let okc = 0;
      for (let i = 0; i < n && !stop; i++) {
        const p = plan.parts[i], row = st.querySelector("#r" + i); row.textContent = row.textContent.replace("▫️", "⏳");
        const r = await uploadPart(f.slice(p.a, p.b, "audio/mpeg"), { title, part: i + 1, total: n, dur: Math.round(p.dur), performer: "RavenGuard" }, initData());
        row.textContent = row.textContent.replace("⏳", r.ok ? "✅" : "❌") + (r.ok ? "" : " — " + r.error); if (r.ok) okc++; else { sfx.lose?.(); break; }
      }
      if (okc === n) { sfx.win?.(); st.insertAdjacentHTML("beforeend", `<div style="margin-top:8px"><b>✅ همهٔ قطعه‌ها توی چت ربات ارسال شد</b></div>`); }
      else if (!stop) st.insertAdjacentHTML("beforeend", `<div style="margin-top:8px">⚠️ ${fa(okc)} از ${fa(n)} قطعه ارسال شد. مطمئن شو ربات رو استارت کردی و دوباره امتحان کن.</div>`);
    } catch (e) { say(e.message === "no-mp3" ? "❌ این فایل MP3 معتبر نیست. فعلاً فقط MP3 پشتیبانی میشه (m4a / ogg نه)." : "❌ خطا: " + (e.message || e)); }
    busy = false; $("#pg").disabled = false;
  };
}
