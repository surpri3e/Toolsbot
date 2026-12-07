// Persistent account for the Arena: localStorage + Telegram CloudStorage (same pattern as the hub save).
import { tg } from '../../core/tg.js';
import { STARTER, IDS, MISSIONS, CHESTS, RARITY, CARDS, levelOf, xpFor, upNeed, upCoins, MAXLV } from './data.js';
const KEY = 'rg_arena_v1';
export const today = () => new Date().toISOString().slice(0, 10);

export function fresh() {
  const cards = {}; STARTER.forEach((id) => (cards[id] = { lv: 1, n: 0 }));
  return { v: 1, rev: 0, name: '', lang: 'fa', sound: true, xp: 0, tr: 0, best: 0, coins: 300, gems: 20, cards, deck: STARTER.slice(), chests: [{ k: 'wood', st: 0 }, null, null, null], mis: { day: '', list: [] }, hist: [], st: { p: 0, w: 0, t: 0, c: 0 }, shop: { day: '', bought: [] }, seen: 0 };
}
function norm(o) {
  const d = fresh(); const s = { ...d, ...o, st: { ...d.st, ...o.st }, shop: { ...d.shop, ...o.shop }, mis: { ...d.mis, ...o.mis } };
  s.cards = {}; for (const id of IDS) { const c = o.cards?.[id]; if (c) s.cards[id] = { lv: Math.max(1, Math.min(MAXLV, c.lv | 0 || 1)), n: Math.max(0, c.n | 0) }; }
  if (!Object.keys(s.cards).length) s.cards = d.cards;
  s.deck = (Array.isArray(o.deck) ? o.deck : d.deck).filter((id, i, a) => s.cards[id] && a.indexOf(id) === i).slice(0, 8);
  for (const id of STARTER) if (s.deck.length < 8 && !s.deck.includes(id) && s.cards[id]) s.deck.push(id);
  for (const id of Object.keys(s.cards)) if (s.deck.length < 8 && !s.deck.includes(id)) s.deck.push(id);
  s.chests = [0, 1, 2, 3].map((i) => { const c = o.chests?.[i]; return c && CHESTS[c.k] ? { k: c.k, st: c.st | 0 } : null; });
  s.hist = Array.isArray(o.hist) ? o.hist.slice(0, 12) : [];
  return s;
}
const lsGet = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export async function load() {
  const cloud = tg.cloud;
  const fromCloud = cloud ? await new Promise((res) => { try { cloud.getItem(KEY, (e, v) => res(e ? null : v || null)); } catch { res(null); } setTimeout(() => res(null), 1500); }) : null;
  const parse = (r) => { try { return r ? norm(JSON.parse(r)) : null; } catch { return null; } };
  const a = parse(fromCloud), b = parse(lsGet());
  return a && b ? (a.rev >= b.rev ? a : b) : a || b || fresh();
}
let timer = 0, latest = null;
export function save(s) { latest = s; s.rev++; clearTimeout(timer); timer = setTimeout(flush, 300); }
export function flush() {
  if (!latest) return; let raw = JSON.stringify(latest);
  while (raw.length > 3900 && latest.hist.length) { latest.hist.pop(); raw = JSON.stringify(latest); }
  try { localStorage.setItem(KEY, raw); } catch {}
  try { tg.cloud?.setItem(KEY, raw, () => {}); } catch {}
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.hidden && flush());

// ---- helpers over the state
export const plvl = (s) => levelOf(s.xp);
export const deckAvg = (s) => Math.max(1, Math.round(s.deck.reduce((a, id) => a + (s.cards[id]?.lv || 1), 0) / Math.max(1, s.deck.length)));
const dayNum = (d) => Math.floor(Date.parse(d) / 864e5);
export function ensureDaily(s) {
  const d = today(); let ch = false;
  if (s.mis.day !== d) {
    const pool = MISSIONS.slice(); const seed = dayNum(d); const pick = [];
    for (let i = 0; i < 3; i++) { const j = (seed * 7 + i * 13) % pool.length; pick.push(pool.splice(j, 1)[0]); }
    s.mis = { day: d, list: pick.map((m) => ({ k: m.k, h: 0, c: 0 })) }; ch = true;
  }
  if (s.shop.day !== d) { s.shop = { day: d, bought: [] }; ch = true; }
  return ch;
}
export function missionEvent(s, k, n = 1) { for (const m of s.mis.list) if (m.k === k && !m.c) m.h = Math.min(99, m.h + n); }
export function claimMission(s, i) {
  const m = s.mis.list[i]; const def = MISSIONS.find((x) => x.k === m?.k); if (!m || m.c || m.h < def.need) return null;
  m.c = 1; s.coins += def.coins; s.gems += def.gems; save(s); return def;
}
// shop offers are deterministic per day so they can't be rerolled by reopening the app
export function dailyOffers(s) {
  const seed = dayNum(s.shop.day || today()); const out = [];
  const ids = IDS.slice();
  for (let i = 0; i < 3; i++) { const id = ids.splice((seed * 11 + i * 17) % ids.length, 1)[0]; const r = CARDS[id].r; const n = { common: 20, rare: 8, epic: 3, legendary: 1 }[r]; out.push({ id, n, price: n * { common: 6, rare: 28, epic: 120, legendary: 600 }[r] }); }
  return out;
}
export function addCards(s, id, n) {
  const had = !!s.cards[id]; if (!had) s.cards[id] = { lv: 1, n: 0 };
  if (had) s.cards[id].n += n; else s.cards[id].n += Math.max(0, n - 1);
  return !had;
}
export function canUpgrade(s, id) { const c = s.cards[id]; if (!c || c.lv >= MAXLV) return 'max'; if (c.n < upNeed(c.lv)) return 'cards'; if (s.coins < upCoins(c.lv)) return 'coins'; return ''; }
export function upgrade(s, id) { if (canUpgrade(s, id)) return false; const c = s.cards[id]; c.n -= upNeed(c.lv); s.coins -= upCoins(c.lv); c.lv++; s.xp += 15 * c.lv; save(s); return true; }
export function rollChest(kind, s) {
  const ch = CHESTS[kind], rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const total = rnd(ch.cards[0], ch.cards[1]), got = {}, fresh = [];
  const w = (r) => RARITY[r].w * (r === 'common' ? 1 - ch.rare * 0.8 : 1 + ch.rare * 3);
  const pool = IDS.map((id) => [id, w(CARDS[id].r)]), sum = pool.reduce((a, b) => a + b[1], 0);
  // spread the card count over a few different cards, rarer cards come in smaller stacks
  let left = total, guard = 0;
  while (left > 0 && guard++ < 40) {
    let x = Math.random() * sum, id = pool[0][0]; for (const [i, wt] of pool) { x -= wt; if (x <= 0) { id = i; break; } }
    const r = CARDS[id].r, k = Math.min(left, r === 'common' ? rnd(2, 6) : r === 'rare' ? rnd(1, 3) : r === 'epic' ? 1 + (Math.random() < 0.3) : 1);
    got[id] = (got[id] || 0) + k; left -= k;
  }
  for (const id of Object.keys(got)) if (addCards(s, id, got[id])) fresh.push(id);
  const coins = rnd(ch.coins[0], ch.coins[1]), gems = rnd(ch.gems[0], ch.gems[1]); s.coins += coins; s.gems += gems;
  return { got, fresh, coins, gems };
}
export function grantXp(s, n) { const a = plvl(s); s.xp += n; const b = plvl(s); let gems = 0; for (let l = a + 1; l <= b; l++) { s.gems += 3 + Math.floor(l / 5); gems += 3 + Math.floor(l / 5); } return b > a ? { from: a, to: b, gems } : null; }
export function randomChestKind() { const x = Math.random(); return x < 0.6 ? 'wood' : x < 0.86 ? 'silver' : x < 0.97 ? 'gold' : 'magic'; }
