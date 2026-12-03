// Sound (synthesised, no assets), haptics and confetti.
import { tg } from "./tg.js";

let ctx = null, enabled = true;
export const setSound = (v) => { enabled = v; };
const ac = () => {
  if (!enabled) return null;
  try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); return ctx; } catch { return null; }
};
function tone(freq, dur = 0.12, type = "sine", vol = 0.15, delay = 0, slide = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur = 0.08, vol = 0.08, delay = 0) {
  const c = ac(); if (!c) return;
  const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
  f.type = "bandpass"; f.frequency.value = 1800;
  s.buffer = buf; g.gain.value = vol; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + delay);
}
export const sfx = {
  tap() { tone(520, 0.05, "triangle", 0.08); tg.haptic("light"); },
  roll() { for (let i = 0; i < 6; i++) noise(0.05, 0.09, i * 0.07); tg.haptic("medium"); },
  step() { tone(660, 0.05, "square", 0.04); },
  land() { tone(300, 0.09, "triangle", 0.12, 0, -120); tg.haptic("light"); },
  capture() { tone(240, 0.22, "sawtooth", 0.12, 0, -180); noise(0.18, 0.12); tg.haptic("heavy"); },
  home() { [660, 880, 1100].forEach((f, i) => tone(f, 0.14, "sine", 0.12, i * 0.08)); tg.haptic("success"); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, "triangle", 0.14, i * 0.11)); tg.haptic("success"); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.28, "sine", 0.12, i * 0.16)); tg.haptic("error"); },
  coin() { tone(1200, 0.08, "square", 0.06); tone(1700, 0.14, "square", 0.06, 0.07); },
  drop() { tone(420, 0.1, "sine", 0.14, 0, -200); },
};

export function confetti(host = document.body, n = 90) {
  const colors = ["#ffd36b", "#ff5d73", "#4de1ff", "#7c5cff", "#34d399", "#ff9bd2"];
  const layer = document.createElement("div");
  layer.className = "confetti";
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${(Math.random() - 0.5) * 240}px;--r:${Math.random() * 900 - 450}deg;animation-delay:${Math.random() * 0.4}s;animation-duration:${1.6 + Math.random() * 1.4}s;width:${6 + Math.random() * 6}px;height:${10 + Math.random() * 8}px`;
    layer.appendChild(p);
  }
  host.appendChild(layer);
  setTimeout(() => layer.remove(), 3600);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fa = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
