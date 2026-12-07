// Client for the bot service's hub API: player registry, referrals, remote config, grants and the admin panel.
import { API } from "../config.js";

const initData = () => { try { return window.Telegram?.WebApp?.initData || ""; } catch { return ""; } };
const startParam = () => { try { return window.Telegram?.WebApp?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get("tgWebAppStartParam") || ""; } catch { return ""; } };
export const DEFAULT_CFG = { announce: "", reward_mult: 0.5, gates: { online: 1, tier2: 1, tier3: 2, stage: 1, hard: 0 } };

let cached = null;
try { cached = JSON.parse(localStorage.getItem("rg_cfg") || "null"); } catch {}
export const state = { refs: 0, admin: false, banned: false, config: { ...DEFAULT_CFG, ...(cached || {}), gates: { ...DEFAULT_CFG.gates, ...(cached?.gates || {}) } }, ok: false };

async function post(path, body, timeout = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, initData: initData() }), signal: c.signal });
    return await r.json();
  } catch { return { ok: false, error: "ارتباط با سرور برقرار نشد (شاید سرور خواب باشه؛ چند لحظه بعد دوباره امتحان کن)" }; }
  finally { clearTimeout(t); }
}
const setCfg = (c) => { if (!c) return; state.config = { ...DEFAULT_CFG, ...c, gates: { ...DEFAULT_CFG.gates, ...(c.gates || {}) } }; try { localStorage.setItem("rg_cfg", JSON.stringify(state.config)); } catch {} };

export async function hello() {
  const r = await post("/api/hello", { start: startParam() }, 20000);
  setCfg(r.config);
  if (r.ok) { state.ok = true; state.refs = r.refs || 0; state.admin = !!r.admin; state.banned = !!r.banned; }
  return r;
}
export const ack = (ids) => post("/api/ack", { ids });
export const stat = (game, outcome) => { post("/api/stat", { game, outcome }, 8000); };
export async function admin(op, data = {}) { const r = await post("/api/admin", { op, ...data }, 20000); if (r.config) setCfg(r.config); return r; }
export const arenaSubmit = (tr, name, lvl) => { post("/api/arena/submit", { tr, name, lvl }, 8000); };
export const arenaTop = () => post("/api/arena/top", {}, 10000);
