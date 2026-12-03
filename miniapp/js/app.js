import { tg } from "./core/tg.js";
import { sfx, setSound, fa, sleep, confetti } from "./core/fx.js";
import * as S from "./core/store.js";
import { LEVELS, el } from "./games/common.js";

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
let st = null, view = "hub", destroyGame = null, lastGame = null;
const me = tg.user();

const GAMES = {
  ludo: { name: "منچ", desc: "کلاسیک‌ترین بازی؛ با ربات یا ۴ نفره", cls: "t0 big", tag: "محبوب", mod: "./games/ludo.js" },
  connect4: { name: "چهار در ردیف", desc: "۴ تا مهره رو به‌هم وصل کن", cls: "t1", mod: "./games/connect4.js" },
  ttt: { name: "دوز", desc: "سریع و حرفه‌ای", cls: "t2", mod: "./games/tictactoe.js" },
  dots: { name: "نقطه‌جعبه", desc: "جعبه‌ها رو بدزد", cls: "t3 wide", mod: "./games/dots.js" },
};
const ART = {
  ludo: `<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9cc4ff"/><stop offset="1" stop-color="#3b82f6"/></linearGradient><linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe28a"/><stop offset="1" stop-color="#f5b301"/></linearGradient><linearGradient id="gc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9c9c"/><stop offset="1" stop-color="#ef4444"/></linearGradient><linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff0ad"/><stop offset="1" stop-color="#22c55e"/></linearGradient><radialGradient id="gs" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#ffd36b"/><stop offset="1" stop-color="#b87400"/></radialGradient></defs><g transform="rotate(-8 60 60)"><rect x="8" y="8" width="104" height="104" rx="16" fill="#fff" opacity=".92"/><rect x="12" y="12" width="44" height="44" rx="11" fill="url(#ga)"/><rect x="64" y="12" width="44" height="44" rx="11" fill="url(#gb)"/><rect x="64" y="64" width="44" height="44" rx="11" fill="url(#gc)"/><rect x="12" y="64" width="44" height="44" rx="11" fill="url(#gd)"/><polygon points="48,48 72,48 60,60" fill="#3b82f6"/><polygon points="72,48 72,72 60,60" fill="#ef4444"/><polygon points="48,72 72,72 60,60" fill="#22c55e"/><polygon points="48,48 48,72 60,60" fill="#f5b301"/><circle cx="32" cy="34" r="8" fill="#fff" opacity=".9"/><circle cx="32" cy="34" r="5.5" fill="url(#ga)"/><circle cx="88" cy="86" r="8" fill="#fff" opacity=".9"/><circle cx="88" cy="86" r="5.5" fill="url(#gc)"/></g></svg>`,
  connect4: `<svg class="art" viewBox="0 0 120 120"><rect x="8" y="14" width="104" height="92" rx="14" fill="#3a2c9a"/>${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => { const k = [[0, 3, "y"], [1, 3, "r"], [1, 2, "y"], [2, 3, "r"], [2, 2, "y"], [2, 1, "r"], [3, 3, "y"], [3, 2, "r"], [3, 1, "r"], [3, 0, "y"]].find((x) => x[0] === c && x[1] === r); const f = k ? (k[2] === "r" ? "#ff4d6a" : "#ffc61a") : "#0f0a40"; return `<circle cx="${25 + c * 24}" cy="${30 + r * 22}" r="9" fill="${f}"/>`; }).join("")).join("")}</svg>`,
  ttt: `<svg class="art" viewBox="0 0 120 120"><g stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"><path d="M44 12v96M80 12v96M12 44h96M12 80h96"/></g><path d="M18 18 38 38M38 18 18 38" stroke="#4de1ff" stroke-width="7" stroke-linecap="round"/><circle cx="62" cy="62" r="11" fill="none" stroke="#ffd36b" stroke-width="7"/><path d="M86 86 104 104M104 86 86 104" stroke="#4de1ff" stroke-width="7" stroke-linecap="round"/><circle cx="26" cy="98" r="9" fill="none" stroke="#ffd36b" stroke-width="7"/></svg>`,
  dots: `<svg class="art" viewBox="0 0 120 120">${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => `<circle cx="${22 + c * 26}" cy="${22 + r * 26}" r="4.5" fill="#fff"/>`).join("")).join("")}<path d="M22 22H74M22 22V74M22 74H48M48 48V74M48 48H74M74 22V48" stroke="#ff9bd2" stroke-width="5" stroke-linecap="round" fill="none"/><rect x="25" y="25" width="20" height="20" rx="5" fill="#ff5fa2" opacity=".55"/></svg>`,
};
const ICON = {
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h16l-1.3 11a2 2 0 0 1-2 1.8H7.3a2 2 0 0 1-2-1.8L4 8Z"/><path d="M8 8a4 4 0 0 1 8 0"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`,
};

function toast(t) { toastEl.textContent = t; toastEl.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove("show"), 2200); }
function applyLook() {
  const th = S.THEMES.find((t) => t.id === st.eq.theme) || S.THEMES[0], d = S.DICE.find((t) => t.id === st.eq.dice) || S.DICE[0];
  const r = document.documentElement.style;
  r.setProperty("--a", th.a); r.setProperty("--b", th.b); r.setProperty("--board", th.board);
  r.setProperty("--dface", d.face); r.setProperty("--dpip", d.pip);
  setSound(st.sound);
}
const frameCss = () => (S.FRAMES.find((f) => f.id === st.eq.frame) || S.FRAMES[0]).css;
const lvl = () => S.LEVEL_OF(st.xp);

function topbar() {
  const l = lvl(), lo = S.XP_FOR(l), hi = S.XP_FOR(l + 1), pct = Math.round(((st.xp - lo) / (hi - lo)) * 100);
  const initial = [...me.name][0] || "؟";
  return `<div class="top"><div class="ava" style="--frame:${frameCss()}"><span>${me.photo ? `<img src="${me.photo}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}${initial}</span><b>${fa(l)}</b></div>
  <div class="who"><h2>${me.name}</h2><div class="xp"><i style="width:${pct}%"></i></div><div class="xpt">${fa(st.xp - lo)} / ${fa(hi - lo)} امتیاز تجربه</div></div>
  <div class="coins glass"><span class="coin"></span><span id="coinN">${fa(st.coins)}</span></div></div>`;
}
function nav() {
  const b = (id, t) => `<button data-v="${id}" class="${view === id ? "on" : ""}">${ICON[{ hub: "home", store: "shop", profile: "user" }[id]]}<span>${t}</span></button>`;
  return `<nav class="nav glass">${b("hub", "بازی‌ها")}${b("store", "فروشگاه")}${b("profile", "پروفایل")}</nav>`;
}

// ---------------------------------------------------------------- views
function hubView() {
  S.ensureQuests(st);
  const can = st.daily !== S.today();
  const tiles = Object.entries(GAMES).map(([id, g]) => {
    const p = st.games[id];
    return `<button class="tile glass ${g.cls}" data-game="${id}">${g.tag ? `<span class="tag">${g.tag}</span>` : ""}${ART[id]}<h4>${g.name}</h4><span class="d">${p ? `${fa(p.w)} برد از ${fa(p.p)} بازی` : g.desc}</span></button>`;
  }).join("");
  const quests = st.quest.items.map((it) => {
    const q = S.QUESTS.find((x) => x.id === it.id);
    return `<div class="quest glass ${it.done ? "done" : ""}"><div class="q">${q.text}<div class="bar"><i style="width:${(it.n / q.goal) * 100}%"></i></div></div>${it.n >= q.goal && !it.done ? `<button class="btn" style="padding:7px 14px;font-size:13px" data-claim="${it.id}">بگیر</button>` : `<div class="rw"><span class="coin"></span>${fa(q.reward)}</div>`}</div>`;
  }).join("");
  return `${topbar()}<div class="screen">
   <div class="hero glass"><div class="gift">🎁</div><div style="flex:1"><h3>هدیه روزانه</h3><p>${can ? "هر روز سر بزن، جایزه‌ات بزرگ‌تر میشه" : "امروز گرفتی؛ فردا دوباره بیا"}</p></div><button class="btn" id="daily" ${can ? "" : "disabled"}>${can ? "بگیر" : "✓"}</button></div>
   <div class="sec"><h3>🎮 بازی کن</h3><small>همه با ربات</small></div><div class="tiles">${tiles}</div>
   <div class="sec"><h3>🎯 ماموریت‌های امروز</h3></div>${quests}
   <p style="text-align:center;color:var(--mute);font-size:12px;margin-top:18px">بازی آنلاین با دوستان به‌زودی ✨</p></div>${nav()}`;
}
function storeView(tab = "theme") {
  const cat = { theme: S.THEMES, dice: S.DICE, frame: S.FRAMES }[tab];
  const pv = (it) => tab === "theme" ? `<div class="pv" style="background:linear-gradient(145deg,${it.a},${it.b})"><div style="width:56px;height:56px;border-radius:14px;background:${it.board};box-shadow:inset 0 0 0 2px rgba(255,255,255,.25)"></div></div>`
    : tab === "dice" ? `<div class="pv" style="background:rgba(255,255,255,.06)"><div class="dpv" style="--dface:${it.face};--dpip:${it.pip}"></div></div>`
    : `<div class="pv" style="background:rgba(255,255,255,.06)"><div class="ava" style="--frame:${it.css};width:64px;height:64px"><span style="font-size:26px">${[...me.name][0] || "؟"}</span></div></div>`;
  const items = cat.map((it) => {
    const own = st.owned[tab].includes(it.id), eq = st.eq[tab] === it.id;
    const act = eq ? `<button class="btn ghost" disabled style="box-shadow:none">انتخاب‌شده ✓</button>` : own ? `<button class="btn violet" data-eq="${it.id}" style="box-shadow:0 3px 0 #3d24a8">استفاده</button>` : `<button class="btn" data-buy="${it.id}"><span class="coin" style="width:16px;height:16px"></span>${fa(it.price)}</button>`;
    return `<div class="item glass ${eq ? "eq" : ""}">${pv(it)}<h5>${it.name}</h5>${act}</div>`;
  }).join("");
  const tb = (id, t) => `<button data-tab="${id}" class="${tab === id ? "on" : ""}">${t}</button>`;
  return `${topbar()}<div class="screen"><div class="sec"><h3>🛍️ فروشگاه</h3></div><div class="tabs">${tb("theme", "تم")}${tb("dice", "تاس")}${tb("frame", "قاب")}</div><div class="grid2">${items}</div></div>${nav()}`;
}
function profileView() {
  const rows = Object.entries(GAMES).map(([id, g]) => { const p = st.games[id] || { p: 0, w: 0 }; return `<div class="row"><span>${g.name}</span><span class="chip">${fa(p.w)} برد / ${fa(p.p)} بازی</span></div>`; }).join("");
  const total = st.wins + st.losses + st.draws;
  return `${topbar()}<div class="screen"><div class="stats"><div class="stat glass"><b style="color:var(--ok)">${fa(st.wins)}</b><small>برد</small></div><div class="stat glass"><b style="color:var(--bad)">${fa(st.losses)}</b><small>باخت</small></div><div class="stat glass"><b style="color:var(--gold)">${fa(st.best)}</b><small>رکورد برد پیاپی</small></div></div>
  <div class="glass"><div class="row"><span>درصد برد</span><b>${fa(total ? Math.round((st.wins / total) * 100) : 0)}٪</b></div>${rows}</div>
  <div class="sec"><h3>⚙️ تنظیمات</h3></div><div class="glass"><div class="row"><span>صدا و لرزش</span><button class="sw ${st.sound ? "on" : ""}" id="snd" aria-label="صدا"></button></div>
  <div class="row"><span>دعوت دوستان</span><button class="btn violet" id="share" style="padding:8px 16px;font-size:13px">اشتراک‌گذاری</button></div></div></div>${nav()}`;
}

function render() {
  destroyGame?.(); destroyGame = null; tg.onBack(null);
  applyLook();
  app.innerHTML = view === "hub" ? hubView() : view === "store" ? storeView(render.tab) : profileView();
  wire();
}
function wire() {
  app.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { sfx.tap(); view = b.dataset.v; render(); }));
  app.querySelectorAll("[data-game]").forEach((b) => (b.onclick = () => { sfx.tap(); pickLevel(b.dataset.game); }));
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { sfx.tap(); render.tab = b.dataset.tab; render(); }));
  app.querySelectorAll("[data-buy]").forEach((b) => (b.onclick = () => buy(b.dataset.buy)));
  app.querySelectorAll("[data-eq]").forEach((b) => (b.onclick = () => { st.eq[render.tab || "theme"] = b.dataset.eq; S.save(st); sfx.tap(); render(); }));
  app.querySelectorAll("[data-claim]").forEach((b) => (b.onclick = () => claim(b.dataset.claim)));
  const d = app.querySelector("#daily"); if (d) d.onclick = daily;
  const sn = app.querySelector("#snd"); if (sn) sn.onclick = () => { st.sound = !st.sound; S.save(st); render(); sfx.tap(); };
  const sh = app.querySelector("#share"); if (sh) sh.onclick = () => tg.share("بیا با هم بازی کنیم! 🎲");
}
function buy(id) {
  const tab = render.tab || "theme", it = { theme: S.THEMES, dice: S.DICE, frame: S.FRAMES }[tab].find((x) => x.id === id);
  if (st.coins < it.price) { tg.haptic("error"); return toast("سکه‌ات کافی نیست — چند دست بازی کن 🙂"); }
  st.coins -= it.price; st.owned[tab].push(id); st.eq[tab] = id; S.save(st); sfx.coin(); tg.haptic("success"); toast(`«${it.name}» مال تو شد!`); render();
}
function daily() {
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  st.dayStreak = st.daily === y ? st.dayStreak + 1 : 1;
  const amount = 50 + Math.min(st.dayStreak, 7) * 10;
  st.daily = S.today(); st.coins += amount; S.save(st); sfx.coin(); confetti(document.body, 50); toast(`🎁 ${fa(amount)} سکه گرفتی! (روز ${fa(st.dayStreak)} پیاپی)`); render();
}
function claim(id) {
  const it = st.quest.items.find((x) => x.id === id), q = S.QUESTS.find((x) => x.id === id);
  if (!it || it.done || it.n < q.goal) return;
  it.done = true; st.coins += q.reward; S.save(st); sfx.coin(); toast(`+${fa(q.reward)} سکه`); render();
}

// ---------------------------------------------------------------- sheets
function sheet(html) {
  const m = el(`<div class="modal"><div class="sheet">${html}</div></div>`);
  document.body.appendChild(m);
  return m;
}
function pickLevel(id) {
  let level = st.level, mode = 2;
  const m = sheet(`<div class="emoji">${{ ludo: "🎲", connect4: "🔴", ttt: "❌", dots: "🔲" }[id]}</div><h2>${GAMES[id].name}</h2><p>حریفت رو انتخاب کن</p>
   ${id === "ludo" ? `<div class="lv" id="md"><button data-m="2" class="on">۲ نفره<small>تو و یک ربات</small></button><button data-m="4">۴ نفره<small>تو و ۳ ربات</small></button></div>` : ""}
   <div class="lv" id="lv">${Object.entries(LEVELS).map(([k, v]) => `<button data-l="${k}" class="${k === level ? "on" : ""}">${v.emoji} ${v.name}<small>${v.sub}</small></button>`).join("")}</div>
   <div class="btns"><button class="btn ghost" id="x">بعدا</button><button class="btn" id="go">شروع بازی ▶</button></div>`);
  m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { level = b.dataset.l; sfx.tap(); m.querySelectorAll("[data-l]").forEach((x) => x.classList.toggle("on", x === b)); }));
  m.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { mode = +b.dataset.m; sfx.tap(); m.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b)); }));
  m.querySelector("#x").onclick = () => m.remove();
  m.onclick = (e) => { if (e.target === m) m.remove(); };
  m.querySelector("#go").onclick = () => { st.level = level; S.save(st); m.remove(); startGame(id, { level, mode }); };
}
async function startGame(id, opts) {
  lastGame = { id, opts };
  destroyGame?.(); destroyGame = null;
  app.innerHTML = `<div class="screen" id="gamehost" style="display:flex;flex-direction:column;padding:8px 0 0;overflow:hidden"></div>`;
  applyLook();
  tg.onBack(exitGame);
  const host = app.querySelector("#gamehost");
  let mod;
  try { mod = await import(GAMES[id].mod); } catch (e) { toast("خطا در بارگذاری بازی"); return exitGame(); }
  const ctx = {
    ...opts, exit: exitGame, restart: () => startGame(id, opts), toast,
    event: (ev) => { S.questEvent(st, ev); S.save(st); },
    finish: (outcome, extra = {}) => showResult(id, opts, outcome, extra),
  };
  destroyGame = mod.mount(host, ctx);
}
function exitGame() { document.querySelectorAll(".modal").forEach((m) => m.remove()); view = "hub"; render(); }
function showResult(id, opts, outcome, extra) {
  const before = lvl();
  const r = S.recordResult(st, id, outcome, { level: opts.level, reward: extra.reward || 0 });
  const up = lvl() > before;
  const T = { win: ["🏆", "بردی!", "عالی بود، حریف رو شکست دادی"], loss: ["💪", "این بار نشد", "یه بار دیگه، قطعا می‌بری"], draw: ["🤝", "مساوی شد", "حریف سرسختی بود"] }[outcome];
  const m = sheet(`<div class="emoji">${T[0]}</div><h2>${T[1]}</h2><p>${T[2]}</p>${up ? `<p style="color:var(--gold);font-weight:800">⭐ سطح ${fa(lvl())} شدی!</p>` : ""}
   <div class="rew"><div class="g">+${fa(r.coins)} 🪙</div><div class="x">+${fa(r.xp)} ⚡</div></div>
   <div class="btns"><button class="btn ghost" id="h">خانه</button><button class="btn" id="a">دوباره ▶</button></div>`);
  if (r.coins) sfx.coin();
  m.querySelector("#h").onclick = exitGame;
  m.querySelector("#a").onclick = () => { m.remove(); startGame(id, opts); };
}

// ---------------------------------------------------------------- boot
(async function boot() {
  tg.ready();
  app.innerHTML = `<div class="screen" style="display:grid;place-items:center;font-size:48px">🎲</div>`;
  st = await S.load();
  S.ensureQuests(st);
  render.tab = "theme";
  render();
  window.__app = { get st() { return st; }, go: (v) => { view = v; render(); }, start: startGame };
})();
