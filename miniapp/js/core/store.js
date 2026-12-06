// Player save. No database: Telegram CloudStorage (follows the user across devices) with localStorage / memory fallbacks.
import { tg } from "./tg.js";

const KEY = "rg_save_v1";
export const THEMES = [
  { id: "night", name: "شب سلطنتی", price: 0, a: "#7c5cff", b: "#2b1b6b", board: "#1a1245" },
  { id: "ocean", name: "اقیانوس", price: 600, tier: 1, a: "#22d3ee", b: "#0a3d62", board: "#0b2a4a" },
  { id: "sunset", name: "غروب آتشین", price: 1200, tier: 2, a: "#ff7a45", b: "#5b1a3a", board: "#3a1233" },
  { id: "forest", name: "جنگل جادویی", price: 2400, tier: 3, a: "#34d399", b: "#0b3b2c", board: "#0d2e25" },
];
export const DICE = [
  { id: "ivory", name: "عاج", price: 0, face: "#fdf6e3", pip: "#2a2250" },
  { id: "ruby", name: "یاقوت", price: 500, tier: 1, face: "#ff5d73", pip: "#fff" },
  { id: "gold", name: "طلایی", price: 2200, tier: 3, face: "#ffd36b", pip: "#4a2f00" },
  { id: "onyx", name: "عقیق سیاه", price: 1100, tier: 2, face: "#2a2a3d", pip: "#7cf7ff" },
];
export const FRAMES = [
  { id: "plain", name: "ساده", price: 0, css: "linear-gradient(135deg,#8b8fb8,#4b4f78)" },
  { id: "gold", name: "قاب طلا", price: 400, tier: 1, css: "linear-gradient(135deg,#fff3b0,#ffb800,#a86a00)" },
  { id: "neon", name: "نئون", price: 1000, tier: 2, css: "linear-gradient(135deg,#00f5ff,#7c5cff,#ff3dcb)" },
  { id: "flame", name: "شعله", price: 2000, tier: 3, css: "linear-gradient(135deg,#fff200,#ff7a00,#e0002a)" },
];
export const BALLS = [
  { id: "pearl", name: "مروارید", price: 0, c1: "#ffffff", c2: "#8fd6ff", trail: [160, 210, 255] },
  { id: "fire", name: "آتشین", price: 500, tier: 1, c1: "#fff3b0", c2: "#ff6a00", trail: [255, 120, 30] },
  { id: "ice", name: "یخ", price: 600, tier: 1, c1: "#eafcff", c2: "#22d3ee", trail: [80, 220, 255] },
  { id: "toxic", name: "سمی", price: 1200, tier: 2, c1: "#efffd0", c2: "#84ff2a", trail: [140, 255, 60] },
  { id: "gold", name: "طلایی", price: 1500, tier: 2, c1: "#fff8c9", c2: "#ffb800", trail: [255, 200, 60] },
  { id: "rainbow", name: "رنگین‌کمان", price: 2800, tier: 3, c1: "#ffffff", c2: "#ff5fa2", trail: [255, 95, 162], rainbow: true },
];
// Slow progression: premium items need playing time, activity and invited friends on top of coins.
export const TIERS = { 1: { lvl: 1, days: 0, plays: 0 }, 2: { lvl: 4, days: 7, plays: 15 }, 3: { lvl: 8, days: 30, plays: 60 } };
export let REWARD = 0.5;
export const setRewardMult = (m) => { if (m > 0) REWARD = m; };
export const daysSince = (s) => Math.max(0, Math.floor((Date.now() - Date.parse(s.since || today())) / 864e5));
// What is still missing before `it` can be bought: array of human-readable reasons (empty = unlocked).
export function missing(s, it, refs = 0, gates = {}) {
  const t = it.tier || 1, need = TIERS[t], out = [];
  if (LEVEL_OF(s.xp) < need.lvl) out.push(`سطح ${need.lvl}`);
  if (daysSince(s) < need.days) out.push(`${need.days} روز بازی (${daysSince(s)} روز گذشته)`);
  if (s.wins + s.losses + s.draws < need.plays) out.push(`${need.plays} بازی`);
  const r = t === 2 ? gates.tier2 || 0 : t === 3 ? gates.tier3 || 0 : 0;
  if (refs < r) out.push(`دعوت ${r} دوست (${refs} تا دعوت کردی)`);
  return out;
}
export const LEVEL_OF = (xp) => Math.floor(Math.sqrt(xp / 40)) + 1;
export const XP_FOR = (lvl) => 40 * (lvl - 1) * (lvl - 1);

const fresh = () => ({
  coins: 200, xp: 0, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, daily: "", dayStreak: 0,
  owned: { theme: ["night"], dice: ["ivory"], frame: ["plain"], ball: ["pearl"] }, eq: { theme: "night", dice: "ivory", frame: "plain", ball: "pearl" },
  games: {}, quest: { day: "", items: [] }, sound: true, level: "medium",
  profile: { name: "", emoji: "", bio: "" }, online: { w: 0, l: 0, d: 0 }, hist: [], since: today(),
});

const lsGet = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const lsSet = (v) => { try { localStorage.setItem(KEY, v); } catch {} };

export const today = () => new Date().toISOString().slice(0, 10);

function pack(s) {
  // Telegram CloudStorage values are capped at 4096 characters: shed the oldest history first.
  let raw = JSON.stringify(s);
  while (raw.length > 3900 && s.hist.length) { s.hist.pop(); raw = JSON.stringify(s); }
  return raw;
}
function unpack(raw) {
  try {
    const o = JSON.parse(raw), d = fresh();
    if (o.profile && o.profile.emoji === "😎" && !o.profile.name && !o.profile.bio) o.profile.emoji = ""; // old default: use the Telegram photo instead
    return { ...d, ...o, owned: { ...d.owned, ...o.owned }, eq: { ...d.eq, ...o.eq }, quest: { ...d.quest, ...o.quest }, profile: { ...d.profile, ...o.profile }, online: { ...d.online, ...o.online }, hist: Array.isArray(o.hist) ? o.hist : [] };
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
export function recordResult(s, game, outcome, { level = "medium", reward = 0, online = false, opp = "" } = {}) {
  const g = (s.games[game] ||= { p: 0, w: 0 });
  g.p++; s.draws += outcome === "draw";
  questEvent(s, "play"); questEvent(s, game === "ludo" ? "ludo" : "_");
  if (level === "hard") questEvent(s, "hard");
  const mult = online ? 1.3 : { easy: 0.6, medium: 1, hard: 1.6 }[level] || 1;
  if (online) { s.online[{ win: "w", loss: "l", draw: "d" }[outcome]]++; }
  let coins = 0, xp = 0;
  if (outcome === "win") {
    g.w++; s.wins++; s.streak++; if (level === "hard" && !online) s.hardWin = (s.hardWin || 0) + 1; s.best = Math.max(s.best, s.streak);
    coins = Math.round((30 + reward) * mult + Math.min(s.streak, 5) * 4); xp = Math.round(30 * mult);
    questEvent(s, "win");
  } else if (outcome === "loss") { s.losses++; s.streak = 0; coins = 8; xp = 10; }
  else { coins = 15; xp = 15; }
  coins = outcome === "win" ? Math.max(5, Math.round(coins * REWARD)) : Math.round(coins * REWARD);
  s.coins += coins; s.xp += xp;
  s.hist.unshift({ g: game, o: outcome[0], on: online ? 1 : 0, p: String(opp).slice(0, 14), d: today().slice(5) });
  s.hist.length = Math.min(s.hist.length, 10);
  save(s);
  return { coins, xp };
}

// Achievements are derived from the save, so nothing extra has to be stored.
export const BADGES = [
  { id: "first", icon: "🥇", name: "اولین برد", test: (s) => s.wins >= 1 },
  { id: "w10", icon: "🏅", name: "۱۰ برد", test: (s) => s.wins >= 10 },
  { id: "w50", icon: "👑", name: "۵۰ برد", test: (s) => s.wins >= 50 },
  { id: "st3", icon: "🔥", name: "۳ برد پیاپی", test: (s) => s.best >= 3 },
  { id: "st7", icon: "⚡", name: "۷ برد پیاپی", test: (s) => s.best >= 7 },
  { id: "on1", icon: "🌐", name: "برد آنلاین", test: (s) => s.online.w >= 1 },
  { id: "hard", icon: "🐉", name: "شکست ربات استاد", test: (s) => s.hardWin >= 1 },
  { id: "all", icon: "🎮", name: "همه‌بازی‌ها", test: (s) => Object.keys(s.games).length >= 8 },
  { id: "lv5", icon: "⭐", name: "سطح ۵", test: (s) => LEVEL_OF(s.xp) >= 5 },
  { id: "rich", icon: "💰", name: "۱۰۰۰ سکه", test: (s) => s.coins >= 1000 },
];
export const TITLES = ["تازه‌وارد", "بازیکن", "حرفه‌ای", "استاد", "قهرمان", "اسطوره"];
export const titleOf = (s) => TITLES[Math.min(TITLES.length - 1, Math.floor((LEVEL_OF(s.xp) - 1) / 3))];
