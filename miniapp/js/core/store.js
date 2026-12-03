// Player save. No database: Telegram CloudStorage (follows the user across devices) with localStorage / memory fallbacks.
import { tg } from "./tg.js";

const KEY = "rg_save_v1";
export const THEMES = [
  { id: "night", name: "شب سلطنتی", price: 0, a: "#7c5cff", b: "#2b1b6b", board: "#1a1245" },
  { id: "ocean", name: "اقیانوس", price: 300, a: "#22d3ee", b: "#0a3d62", board: "#0b2a4a" },
  { id: "sunset", name: "غروب آتشین", price: 500, a: "#ff7a45", b: "#5b1a3a", board: "#3a1233" },
  { id: "forest", name: "جنگل جادویی", price: 800, a: "#34d399", b: "#0b3b2c", board: "#0d2e25" },
];
export const DICE = [
  { id: "ivory", name: "عاج", price: 0, face: "#fdf6e3", pip: "#2a2250" },
  { id: "ruby", name: "یاقوت", price: 250, face: "#ff5d73", pip: "#fff" },
  { id: "gold", name: "طلایی", price: 600, face: "#ffd36b", pip: "#4a2f00" },
  { id: "onyx", name: "عقیق سیاه", price: 450, face: "#2a2a3d", pip: "#7cf7ff" },
];
export const FRAMES = [
  { id: "plain", name: "ساده", price: 0, css: "linear-gradient(135deg,#8b8fb8,#4b4f78)" },
  { id: "gold", name: "قاب طلا", price: 200, css: "linear-gradient(135deg,#fff3b0,#ffb800,#a86a00)" },
  { id: "neon", name: "نئون", price: 400, css: "linear-gradient(135deg,#00f5ff,#7c5cff,#ff3dcb)" },
  { id: "flame", name: "شعله", price: 700, css: "linear-gradient(135deg,#fff200,#ff7a00,#e0002a)" },
];
export const LEVEL_OF = (xp) => Math.floor(Math.sqrt(xp / 40)) + 1;
export const XP_FOR = (lvl) => 40 * (lvl - 1) * (lvl - 1);

const fresh = () => ({
  coins: 200, xp: 0, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, daily: "", dayStreak: 0,
  owned: { theme: ["night"], dice: ["ivory"], frame: ["plain"] }, eq: { theme: "night", dice: "ivory", frame: "plain" },
  games: {}, quest: { day: "", items: [] }, sound: true, level: "medium",
});

const lsGet = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const lsSet = (v) => { try { localStorage.setItem(KEY, v); } catch {} };

export const today = () => new Date().toISOString().slice(0, 10);

function pack(s) { return JSON.stringify(s); }
function unpack(raw) {
  try {
    const o = JSON.parse(raw), d = fresh();
    return { ...d, ...o, owned: { ...d.owned, ...o.owned }, eq: { ...d.eq, ...o.eq }, quest: { ...d.quest, ...o.quest } };
  } catch { return fresh(); }
}

export async function load() {
  const cloud = tg.cloud;
  const fromCloud = cloud ? await new Promise((res) => { try { cloud.getItem(KEY, (e, v) => res(e ? null : v || null)); } catch { res(null); } setTimeout(() => res(null), 1500); }) : null;
  const a = fromCloud && unpack(fromCloud), b = lsGet() && unpack(lsGet());
  // keep whichever copy has progressed further
  return a && b ? (a.xp + a.coins >= b.xp + b.coins ? a : b) : a || b || fresh();
}

let timer = 0, latest = null;
export function save(s) {
  latest = s;
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}
export function flush() {
  if (!latest) return;
  const raw = pack(latest);
  lsSet(raw);
  try { tg.cloud?.setItem(KEY, raw, () => {}); } catch {}
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.hidden && flush());

export const QUESTS = [
  { id: "play3", text: "۳ بازی انجام بده", goal: 3, reward: 60, ev: "play" },
  { id: "win2", text: "۲ بار ببر", goal: 2, reward: 90, ev: "win" },
  { id: "ludo1", text: "یک دست منچ بازی کن", goal: 1, reward: 50, ev: "ludo" },
  { id: "capture", text: "یک مهره حریف رو بزن", goal: 1, reward: 70, ev: "capture" },
  { id: "hard1", text: "با ربات سخت بازی کن", goal: 1, reward: 80, ev: "hard" },
];
export function ensureQuests(s) {
  if (s.quest.day === today()) return;
  const pool = [...QUESTS].sort(() => Math.random() - 0.5).slice(0, 3);
  s.quest = { day: today(), items: pool.map((q) => ({ id: q.id, n: 0, done: false })) };
}
export function questEvent(s, ev) {
  ensureQuests(s);
  for (const it of s.quest.items) {
    const q = QUESTS.find((x) => x.id === it.id);
    if (q.ev === ev && !it.done) it.n = Math.min(q.goal, it.n + 1);
  }
}

// Called when a game ends. outcome: "win" | "loss" | "draw".
export function recordResult(s, game, outcome, { level = "medium", reward = 0 } = {}) {
  const g = (s.games[game] ||= { p: 0, w: 0 });
  g.p++; s.draws += outcome === "draw";
  questEvent(s, "play"); questEvent(s, game === "ludo" ? "ludo" : "_");
  if (level === "hard") questEvent(s, "hard");
  const mult = { easy: 0.6, medium: 1, hard: 1.6 }[level] || 1;
  let coins = 0, xp = 0;
  if (outcome === "win") {
    g.w++; s.wins++; s.streak++; s.best = Math.max(s.best, s.streak);
    coins = Math.round((30 + reward) * mult + Math.min(s.streak, 5) * 4); xp = Math.round(30 * mult);
    questEvent(s, "win");
  } else if (outcome === "loss") { s.losses++; s.streak = 0; coins = 8; xp = 10; }
  else { coins = 15; xp = 15; }
  s.coins += coins; s.xp += xp;
  save(s);
  return { coins, xp };
}
