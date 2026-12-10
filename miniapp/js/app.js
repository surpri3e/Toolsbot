import { tg } from "./core/tg.js";
import { ADMINS } from "./config.js";
import * as HUB from "./core/hub.js";
import { sfx, setSound, fa, sleep, confetti } from "./core/fx.js";
import * as S from "./core/store.js";
import * as NET from "./core/net.js";
import { LEVELS, el } from "./games/common.js";
import { openPodSheet } from "./pod.js";
import { ART as PIECES } from "./games/chessart.js";

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
let st = null, view = "hub", destroyGame = null, lastGame = null, activeNet = null, netDone = false;
const me = tg.user();
const myName = () => st.profile.name || me.name;
const myEmoji = () => st.profile.emoji || "";
const myIcon = () => (st.profile.emoji && st.profile.emoji !== "📷" ? st.profile.emoji : me.photo) || "😎";

const SIDE = (a, b) => ({ key: "side", label: "انتخاب تو", choices: [[a[0], a[1]], [b[0], b[1]], ["random", "شانسی 🎲"]] });
const GAMES = {
  chess: { name: "شطرنج", desc: "مهره‌های سه‌بعدی؛ با نمایش حرکت‌های ممکن", cls: "t4 big", tag: "ویژه", mod: "./games/chess.js", emoji: "♞", opt: SIDE(["white", "سفید ⚪"], ["black", "سیاه ⚫"]) },
  ludo: { name: "منچ", desc: "کلاسیک‌ترین بازی؛ با ربات یا ۴ نفره", cls: "t0 wide", tag: "محبوب", mod: "./games/ludo.js", emoji: "🎲", modes: [[2, "۲ نفره", "تو و یک حریف"], [4, "۴ نفره", "تو و ۳ ربات"]] },
  airhockey: { name: "هاکی هوایی", desc: "سریع و پرهیجان؛ ۵ گل اول", cls: "t8", tag: "جدید", mod: "./games/airhockey.js", emoji: "🏒", net: false },
  rps: { name: "سنگ کاغذ قیچی", desc: "۵ دست؛ ذهن حریف رو بخون", cls: "t9", tag: "جدید", mod: "./games/rps.js", emoji: "✌️" },
  memory: { name: "حافظه", desc: "جفت‌ها رو پیدا کن", cls: "t10", tag: "جدید", mod: "./games/memory.js", emoji: "🧠", net: false },
  shoot: { name: "تیرانداز", desc: "بی‌پایان؛ هدشات بزن، رکورد بشکن", cls: "t13", tag: "جدید", mod: "./games/shoot.js", emoji: "🎯", net: false, solo: true },
  archer: { name: "تیرکمان و سیب", desc: "سیب روی سر رو بزن؛ باد و فاصله هر مرحله سخت‌تر می‌شه", cls: "t14 big", tag: "جدید", mod: "./games/archer.js", emoji: "🏹", net: false, solo: true },
  ballz: { name: "توپ‌باز", desc: "توپ بزن؛ مستطیل‌ها رو بشکن", cls: "t12", tag: "جدید", mod: "./games/ballz.js", emoji: "⚪", net: false, solo: true },
  g2048: { name: "۲۰۴۸", desc: "تک‌نفره؛ رکورد بزن", cls: "t7", tag: "جدید", mod: "./games/g2048.js", emoji: "🔢", net: false, solo: true },
  connect4: { name: "چهار در ردیف", desc: "۴ تا مهره رو به‌هم وصل کن", cls: "t1", mod: "./games/connect4.js", emoji: "🔴" },
  ttt: { name: "دوز", desc: "سریع و حرفه‌ای", cls: "t2", mod: "./games/tictactoe.js", emoji: "❌", opt: SIDE(["x", "ضربدر ❌"], ["o", "دایره ⭕"]), modes: [[3, "کلاسیک ۳×۳", "سه تا در ردیف"], [5, "بزرگ ۵×۵", "چهار تا در ردیف"]] },
  dots: { name: "نقطه‌جعبه", desc: "با کشیدن انگشت خط بکش", cls: "t3", mod: "./games/dots.js", emoji: "🔲" },
  checkers: { name: "دامه", desc: "بپر و بزن؛ شاه شو", cls: "t5", mod: "./games/checkers.js", emoji: "⚫", opt: SIDE(["first", "اول شروع کن"], ["second", "دوم"]) },
  reversi: { name: "اتللو", desc: "مهره‌ها رو برگردون", cls: "t6", mod: "./games/reversi.js", emoji: "⚪", opt: SIDE(["first", "اول شروع کن"], ["second", "دوم"]) },
  snakes: { name: "مار و پله", desc: "شانس و هیجان", cls: "t11", mod: "./games/snakes.js", emoji: "🐍", modes: [[2, "۲ نفره", "تو و یک حریف"], [4, "۴ نفره", "تو و ۳ ربات"]] },
};
const ART = {
  ludo: `<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9cc4ff"/><stop offset="1" stop-color="#3b82f6"/></linearGradient><linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe28a"/><stop offset="1" stop-color="#f5b301"/></linearGradient><linearGradient id="gc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9c9c"/><stop offset="1" stop-color="#ef4444"/></linearGradient><linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff0ad"/><stop offset="1" stop-color="#22c55e"/></linearGradient><radialGradient id="gs" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#ffd36b"/><stop offset="1" stop-color="#b87400"/></radialGradient></defs><g transform="rotate(-8 60 60)"><rect x="8" y="8" width="104" height="104" rx="16" fill="#fff" opacity=".92"/><rect x="12" y="12" width="44" height="44" rx="11" fill="url(#ga)"/><rect x="64" y="12" width="44" height="44" rx="11" fill="url(#gb)"/><rect x="64" y="64" width="44" height="44" rx="11" fill="url(#gc)"/><rect x="12" y="64" width="44" height="44" rx="11" fill="url(#gd)"/><polygon points="48,48 72,48 60,60" fill="#3b82f6"/><polygon points="72,48 72,72 60,60" fill="#ef4444"/><polygon points="48,72 72,72 60,60" fill="#22c55e"/><polygon points="48,48 48,72 60,60" fill="#f5b301"/><circle cx="32" cy="34" r="8" fill="#fff" opacity=".9"/><circle cx="32" cy="34" r="5.5" fill="url(#ga)"/><circle cx="88" cy="86" r="8" fill="#fff" opacity=".9"/><circle cx="88" cy="86" r="5.5" fill="url(#gc)"/></g></svg>`,
  connect4: `<svg class="art" viewBox="0 0 120 120"><rect x="8" y="14" width="104" height="92" rx="14" fill="#3a2c9a"/>${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => { const k = [[0, 3, "y"], [1, 3, "r"], [1, 2, "y"], [2, 3, "r"], [2, 2, "y"], [2, 1, "r"], [3, 3, "y"], [3, 2, "r"], [3, 1, "r"], [3, 0, "y"]].find((x) => x[0] === c && x[1] === r); const f = k ? (k[2] === "r" ? "#ff4d6a" : "#ffc61a") : "#0f0a40"; return `<circle cx="${25 + c * 24}" cy="${30 + r * 22}" r="9" fill="${f}"/>`; }).join("")).join("")}</svg>`,
  ttt: `<svg class="art" viewBox="0 0 120 120"><g stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"><path d="M44 12v96M80 12v96M12 44h96M12 80h96"/></g><path d="M18 18 38 38M38 18 18 38" stroke="#4de1ff" stroke-width="7" stroke-linecap="round"/><circle cx="62" cy="62" r="11" fill="none" stroke="#ffd36b" stroke-width="7"/><path d="M86 86 104 104M104 86 86 104" stroke="#4de1ff" stroke-width="7" stroke-linecap="round"/><circle cx="26" cy="98" r="9" fill="none" stroke="#ffd36b" stroke-width="7"/></svg>`,
  dots: `<svg class="art" viewBox="0 0 120 120">${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => `<circle cx="${22 + c * 26}" cy="${22 + r * 26}" r="4.5" fill="#fff"/>`).join("")).join("")}<path d="M22 22H74M22 22V74M22 74H48M48 48V74M48 48H74M74 22V48" stroke="#ff9bd2" stroke-width="5" stroke-linecap="round" fill="none"/><rect x="25" y="25" width="20" height="20" rx="5" fill="#ff5fa2" opacity=".55"/></svg>`,
  chess: `<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="kgw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffefa"/><stop offset=".35" stop-color="#f1e8d2"/><stop offset=".75" stop-color="#cdbf9d"/><stop offset="1" stop-color="#8c7d5f"/></linearGradient><linearGradient id="kgb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9380d6"/><stop offset=".35" stop-color="#53428f"/><stop offset=".75" stop-color="#1c1342"/><stop offset="1" stop-color="#07041a"/></linearGradient></defs><ellipse cx="60" cy="108" rx="52" ry="7" fill="rgba(0,0,0,.35)"/><g transform="translate(-4 8) scale(.78)" fill="url(#kgb)" stroke="#04020f" stroke-width="1.8" stroke-linejoin="round">${PIECES[6]}</g><g transform="translate(46 22) scale(.7)" fill="url(#kgw)" stroke="#5d4f33" stroke-width="1.8" stroke-linejoin="round">${PIECES[2]}</g></svg>`,
  airhockey: `<svg class="art" viewBox="0 0 120 120"><rect x="22" y="6" width="76" height="108" rx="12" fill="#1d1766" stroke="#4de1ff" stroke-width="3"/><path d="M22 60h76" stroke="#4de1ff" stroke-width="2" opacity=".7"/><circle cx="60" cy="60" r="14" fill="none" stroke="#4de1ff" stroke-width="2" opacity=".7"/><circle cx="60" cy="30" r="11" fill="#ff5fa2"/><circle cx="60" cy="30" r="6" fill="none" stroke="#fff" opacity=".6"/><circle cx="48" cy="86" r="11" fill="#4de1ff"/><circle cx="48" cy="86" r="6" fill="none" stroke="#fff" opacity=".6"/><circle cx="66" cy="62" r="6" fill="#ffd36b"/></svg>`,
  rps: `<svg class="art" viewBox="0 0 120 120"><text x="6" y="62" font-size="46">✊</text><text x="58" y="62" font-size="46">✋</text><text x="30" y="108" font-size="46">✌️</text></svg>`,
  memory: `<svg class="art" viewBox="0 0 120 120"><g transform="rotate(-10 40 60)"><rect x="12" y="24" width="46" height="62" rx="9" fill="#7c5cff"/><text x="35" y="66" font-size="26" text-anchor="middle" fill="#fff" opacity=".8">❔</text></g><g transform="rotate(9 84 60)"><rect x="60" y="30" width="46" height="62" rx="9" fill="#fff"/><text x="83" y="70" font-size="30" text-anchor="middle">🦊</text></g></svg>`,
  shoot: `<svg class="art" viewBox="0 0 120 120"><circle cx="60" cy="40" r="17" fill="#14141c" stroke="#fff" stroke-width="3"/><path d="M48 36l8 3-8 2zM72 36l-8 3 8 2z" fill="#ff3b4d"/><rect x="40" y="56" width="40" height="22" rx="8" fill="#14141c" stroke="#fff" stroke-width="3"/><g fill="#d9a066" stroke="#2a1a0c" stroke-width="2.5"><rect x="12" y="72" width="44" height="22" rx="11"/><rect x="62" y="72" width="44" height="22" rx="11"/><rect x="34" y="92" width="44" height="22" rx="11"/></g><circle cx="60" cy="40" r="26" fill="none" stroke="#ff7a8a" stroke-width="3" stroke-dasharray="6 5"/></svg>`,
  archer: `<svg class="art" viewBox="0 0 120 120"><rect y="92" width="120" height="28" fill="#3a8a4a"/><g stroke="#1b1230" stroke-width="2.5" stroke-linecap="round"><circle cx="92" cy="46" r="10" fill="#f2c6a0"/><rect x="84" y="56" width="16" height="30" rx="6" fill="#ffb347"/><circle cx="92" cy="30" r="8" fill="#e8283c"/><path d="M92 23q2-6 6-7" fill="none"/><path d="M16 78q-14-18 0-40" fill="none" stroke-width="5"/><path d="M16 38L8 58l8 20" fill="none" stroke-width="1.5" stroke="#fff"/><path d="M8 58L74 36" stroke-width="3" stroke="#e9c98a"/><path d="M74 36l-9-1 5 7z" fill="#cfd6e8"/></g></svg>`,
  ballz: `<svg class="art" viewBox="0 0 120 120"><rect x="12" y="12" width="44" height="34" rx="8" fill="#ff5fa2"/><rect x="64" y="12" width="44" height="34" rx="8" fill="#7c5cff"/><rect x="38" y="52" width="44" height="34" rx="8" fill="#4de1ff"/><g fill="#fff" font-size="18" font-weight="800" text-anchor="middle"><text x="34" y="36">12</text><text x="86" y="36">7</text><text x="60" y="76">3</text></g><circle cx="60" cy="106" r="6" fill="#ffd36b"/><path d="M60 100 82 88M60 100 40 58" stroke="#fff" stroke-dasharray="3 5" stroke-width="3" stroke-linecap="round"/></svg>`,
  g2048: `<svg class="art" viewBox="0 0 120 120"><rect x="10" y="10" width="100" height="100" rx="14" fill="rgba(255,255,255,.14)"/><rect x="16" y="16" width="44" height="44" rx="8" fill="#f2b179"/><text x="38" y="46" font-size="20" font-weight="900" text-anchor="middle" fill="#fff">8</text><rect x="64" y="16" width="44" height="44" rx="8" fill="#f65e3b"/><text x="86" y="46" font-size="20" font-weight="900" text-anchor="middle" fill="#fff">64</text><rect x="16" y="64" width="44" height="44" rx="8" fill="#eee4da"/><text x="38" y="94" font-size="20" font-weight="900" text-anchor="middle" fill="#776e65">2</text><rect x="64" y="64" width="44" height="44" rx="8" fill="#edc22e"/><text x="86" y="94" font-size="17" font-weight="900" text-anchor="middle" fill="#fff">512</text></svg>`,
  checkers: `<svg class="art" viewBox="0 0 120 120"><defs><radialGradient id="ck1" cx=".35" cy=".3"><stop offset="0" stop-color="#ffb3bd"/><stop offset=".6" stop-color="#ef4444"/><stop offset="1" stop-color="#7a0f1e"/></radialGradient><radialGradient id="ck2" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#c7c2ea"/><stop offset="1" stop-color="#5a5490"/></radialGradient></defs>${[0,1,2,3].map((r)=>[0,1,2,3].map((c)=>(r+c)%2?`<rect x="${12+c*24}" y="${12+r*24}" width="24" height="24" fill="rgba(124,92,255,.5)"/>`:`<rect x="${12+c*24}" y="${12+r*24}" width="24" height="24" fill="rgba(255,255,255,.14)"/>`).join("")).join("")}<circle cx="60" cy="36" r="9.5" fill="url(#ck1)" stroke="#fff" stroke-opacity=".6"/><circle cx="84" cy="60" r="9.5" fill="url(#ck2)" stroke="#fff" stroke-opacity=".6"/><circle cx="36" cy="84" r="9.5" fill="url(#ck1)" stroke="#fff" stroke-opacity=".6"/><path d="M30 80l6-5 6 5-1 5H31Z" fill="#ffd36b"/></svg>`,
  reversi: `<svg class="art" viewBox="0 0 120 120"><defs><radialGradient id="rb" cx=".35" cy=".3"><stop offset="0" stop-color="#7a7aa8"/><stop offset=".5" stop-color="#1b1740"/><stop offset="1" stop-color="#000"/></radialGradient><radialGradient id="rw" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#d7d2f5"/><stop offset="1" stop-color="#8d86c9"/></radialGradient></defs><rect x="10" y="10" width="100" height="100" rx="14" fill="#1f9d6b" opacity=".85"/>${[1,2,3].map((i)=>`<path d="M${10+i*25} 10v100M10 ${10+i*25}h100" stroke="rgba(0,0,0,.25)"/>`).join("")}<circle cx="47" cy="47" r="14" fill="url(#rw)"/><circle cx="73" cy="47" r="14" fill="url(#rb)"/><circle cx="47" cy="73" r="14" fill="url(#rb)"/><circle cx="73" cy="73" r="14" fill="url(#rw)"/><circle cx="99" cy="47" r="4" fill="#ffd36b" opacity=".9"/></svg>`,
  snakes: `<svg class="art" viewBox="0 0 120 120"><rect x="8" y="8" width="104" height="104" rx="14" fill="rgba(255,255,255,.16)"/><path d="M30 100 C 44 76, 74 84, 62 60 S 50 30, 86 18" fill="none" stroke="#7CFF9B" stroke-width="9" stroke-linecap="round"/><path d="M30 100 C 44 76, 74 84, 62 60 S 50 30, 86 18" fill="none" stroke="#0a8f4a" stroke-width="3.5" stroke-dasharray="2 6" stroke-linecap="round"/><circle cx="86" cy="18" r="8" fill="#7CFF9B"/><circle cx="83" cy="16" r="2" fill="#111"/><circle cx="89" cy="16" r="2" fill="#111"/><g stroke="#d9a05b" stroke-width="4" stroke-linecap="round"><path d="M92 106 100 54M108 106 116 54" transform="translate(-24 -4)"/></g><g stroke="#b87a35" stroke-width="3"><path d="M72 96h16M74 84h16M76 72h16M78 60h16" /></g><circle cx="40" cy="30" r="8" fill="#ef4444" stroke="#fff" stroke-opacity=".7"/></svg>`,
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
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function avatar(size = 52, withLevel = true) {
  const photo = !st.profile.emoji || st.profile.emoji === "📷" ? me.photo : "";
  const face = photo ? "" : st.profile.emoji && st.profile.emoji !== "📷" ? st.profile.emoji : esc([...myName()][0] || "؟");
  return `<div class="ava" style="--frame:${frameCss()};width:${size}px;height:${size}px"><span style="font-size:${size * 0.5}px">${photo ? `<img src="${photo}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}${face}</span>${withLevel ? `<b>${fa(lvl())}</b>` : ""}</div>`;
}
function topbar() {
  const l = lvl(), lo = S.XP_FOR(l), hi = S.XP_FOR(l + 1), pct = Math.round(((st.xp - lo) / (hi - lo)) * 100);
  return `<div class="top"><button data-v="profile" style="all:unset;cursor:pointer">${avatar()}</button>
  <div class="who"><h2>${esc(myName())}</h2><div class="xp"><i style="width:${pct}%"></i></div><div class="xpt">${S.titleOf(st)} · ${fa(st.xp - lo)} / ${fa(hi - lo)} تجربه</div></div>
  <div class="coins glass"><span class="coin"></span><span id="coinN">${fa(st.coins)}</span></div></div>`;
}
function nav() {
  const b = (id, t) => `<button data-v="${id}" class="${view === id ? "on" : ""}">${id === "admin" ? `<span style="font-size:22px;line-height:1">👑</span>` : ICON[{ hub: "home", store: "shop", profile: "user" }[id]]}<span>${t}</span></button>`;
  return `<nav class="nav glass">${b("hub", "بازی‌ها")}${b("store", "فروشگاه")}${b("profile", "پروفایل")}${isAdmin() ? b("admin", "مدیریت") : ""}</nav>`;
}

// ---------------------------------------------------------------- views
function hubView() {
  S.ensureQuests(st);
  const can = st.daily !== S.today();
  const tiles = Object.entries(GAMES).map(([id, g], idx) => {
    const p = st.games[id];
    return `<button class="tile glass ${g.cls}" data-game="${id}" style="--i:${idx + 3}">${g.tag ? `<span class="tag">${g.tag}</span>` : ""}${ART[id]}<h4>${g.name}</h4><span class="d">${p ? `${fa(p.w)} برد از ${fa(p.p)} بازی` : g.desc}</span></button>`;
  }).join("");
  const quests = st.quest.items.map((it) => {
    const q = S.QUESTS.find((x) => x.id === it.id);
    return `<div class="quest glass ${it.done ? "done" : ""}"><div class="q">${q.text}<div class="bar"><i style="width:${(it.n / q.goal) * 100}%"></i></div></div>${it.n >= q.goal && !it.done ? `<button class="btn" style="padding:7px 14px;font-size:13px" data-claim="${it.id}">بگیر</button>` : `<div class="rw"><span class="coin"></span>${fa(rewardOf(q.reward))}</div>`}</div>`;
  }).join("");
  return `${topbar()}<div class="screen">
   ${cfg().announce ? `<div class="glass" style="padding:12px 14px;margin-bottom:10px;border:1px solid rgba(255,211,107,.5)">📢 ${esc(cfg().announce)}</div>` : ""}<div class="hero glass" style="--i:0"><div class="gift">🎁</div><div style="flex:1"><h3>هدیه روزانه</h3><p>${can ? "هر روز سر بزن، جایزه‌ات بزرگ‌تر میشه" : "امروز گرفتی؛ فردا دوباره بیا"}</p></div><button class="btn" id="daily" ${can ? "" : "disabled"}>${can ? "بگیر" : "✓"}</button></div>
   ${isAdmin() ? `<button class="onl glass" id="pod" style="--i:1"><span class="radar"><b>✂️</b></span><span style="flex:1;text-align:right"><b>تقطیع پادکست و موزیک</b><small>فقط برای ادمین؛ MP3 رو تکه‌تکه کن و بگیر</small></span><span class="go">◀</span></button>` : ""}
   <button class="onl glass" id="online" style="--i:1"><span class="radar"><i></i><i></i><b>🌐</b></span><span style="flex:1;text-align:right"><b>بازی آنلاین با آدم‌ها</b><small>حریف واقعی پیدا کن؛ ۳۰٪ جایزه بیشتر</small></span><span class="go">◀</span></button>
   <div class="sec"><h3>🎮 بازی کن</h3><small>با ربات یا آنلاین</small></div><div class="tiles">${tiles}</div>
   <div class="sec"><h3>🎯 ماموریت‌های امروز</h3></div>${quests}</div>${nav()}`;
}
function storeView(tab = "theme") {
  const cat = { theme: S.THEMES, dice: S.DICE, frame: S.FRAMES, ball: S.BALLS }[tab];
  const pv = (it) => tab === "theme" ? `<div class="pv" style="background:linear-gradient(145deg,${it.a},${it.b})"><div style="width:56px;height:56px;border-radius:14px;background:${it.board};box-shadow:inset 0 0 0 2px rgba(255,255,255,.25)"></div></div>`
    : tab === "ball" ? `<div class="pv" style="background:linear-gradient(145deg,#1b1458,#0a0728)"><div class="bpv" style="background:radial-gradient(circle at 35% 30%,${it.c1},${it.c2});box-shadow:0 0 18px ${it.c2},-26px 6px 10px -4px ${it.c2}55,-44px 10px 8px -6px ${it.c2}22"></div></div>`
    : tab === "dice" ? `<div class="pv" style="background:rgba(255,255,255,.06)"><div class="dpv" style="--dface:${it.face};--dpip:${it.pip}"></div></div>`
    : `<div class="pv" style="background:rgba(255,255,255,.06)"><div class="ava" style="--frame:${it.css};width:64px;height:64px"><span style="font-size:30px">${st.profile.emoji && st.profile.emoji !== "📷" ? st.profile.emoji : esc([...myName()][0] || "؟")}</span></div></div>`;
  const items = cat.map((it) => {
    const own = isAdmin() || st.owned[tab].includes(it.id), eq = st.eq[tab] === it.id;
    const miss = isAdmin() || own ? [] : S.missing(st, it, refs(), cfg().gates);
    const act = miss.length ? `<button class="btn ghost" data-buy="${it.id}" style="box-shadow:none;font-size:12px;line-height:1.5">🔒 ${miss[0]}${miss.length > 1 ? " و…" : ""}</button>` : eq ? `<button class="btn ghost" disabled style="box-shadow:none">انتخاب‌شده ✓</button>` : own ? `<button class="btn violet" data-eq="${it.id}" style="box-shadow:0 3px 0 #3d24a8">استفاده</button>` : `<button class="btn" data-buy="${it.id}"><span class="coin" style="width:16px;height:16px"></span>${fa(it.price)}</button>`;
    return `<div class="item glass ${eq ? "eq" : ""}">${pv(it)}<h5>${it.name}</h5>${act}</div>`;
  }).join("");
  const tb = (id, t) => `<button data-tab="${id}" class="${tab === id ? "on" : ""}">${t}</button>`;
  return `${topbar()}<div class="screen"><div class="sec"><h3>🛍️ فروشگاه</h3></div><div class="tabs">${tb("theme", "تم")}${tb("dice", "تاس")}${tb("frame", "قاب")}${tb("ball", "توپ‌باز ⚪")}</div><div class="glass" style="padding:12px 14px;margin:0 0 12px;display:flex;align-items:center;gap:10px"><span style="font-size:24px">🎁</span><span style="flex:1;font-size:13px">آیتم‌های ویژه با بازی کردنِ طولانی و دعوت دوستان باز می‌شن. دعوت‌های تو: <b>${fa(refs())}</b></span><button class="btn violet" id="share2" style="padding:8px 14px;font-size:12px">دعوت</button></div>${isAdmin() ? `<div class="chip" style="margin:0 0 10px">👑 حالت ادمین: همه‌چیز رایگان و باز است</div>` : ""}<div class="grid2">${items}</div></div>${nav()}`;
}
const OUT = { w: ["#34d399", "برد"], l: ["#ff5d73", "باخت"], d: ["#ffd36b", "مساوی"] };
function profileView() {
  const total = st.wins + st.losses + st.draws, rate = total ? Math.round((st.wins / total) * 100) : 0;
  const l = lvl(), lo = S.XP_FOR(l), hi = S.XP_FOR(l + 1), pct = Math.round(((st.xp - lo) / (hi - lo)) * 100);
  const rows = Object.entries(GAMES).map(([id, g]) => {
    const p = st.games[id] || { p: 0, w: 0 }, r = p.p ? Math.round((p.w / p.p) * 100) : 0;
    return `<div class="grow"><span class="gi">${g.emoji}</span><div style="flex:1"><div class="gn"><span>${g.name}</span><small>${fa(p.w)} برد / ${fa(p.p)} بازی</small></div><div class="bar"><i style="width:${r}%"></i></div></div></div>`;
  }).join("");
  const badges = S.BADGES.map((b) => `<div class="badge ${b.test(st) ? "on" : ""}"><span>${b.icon}</span><small>${b.name}</small></div>`).join("");
  const hist = st.hist.length ? st.hist.map((h) => `<div class="row"><span>${GAMES[h.g]?.emoji || "🎮"} ${GAMES[h.g]?.name || h.g}${h.on ? ` <span class="chip">آنلاین${h.p ? ` · ${esc(h.p)}` : ""}</span>` : ""}</span><b style="color:${OUT[h.o][0]}">${OUT[h.o][1]}</b></div>`).join("") : `<div class="row"><span style="color:var(--mute)">هنوز بازی‌ای انجام ندادی</span></div>`;
  const onl = st.online.w + st.online.l + st.online.d;
  return `<div class="screen" style="padding-top:18px"><div class="pcard glass"><button class="edit" id="edit" aria-label="ویرایش">✏️</button>${avatar(92)}<h2>${esc(myName())}</h2><div class="ttl">${S.titleOf(st)} · سطح ${fa(l)}</div>${st.profile.bio ? `<p class="bio">${esc(st.profile.bio)}</p>` : `<p class="bio" style="opacity:.5">یه معرفی کوتاه بنویس (✏️)</p>`}<div class="xp" style="width:80%;margin:10px auto 0"><i style="width:${pct}%"></i></div><div class="xpt">${fa(st.xp - lo)} / ${fa(hi - lo)} تجربه تا سطح بعد</div></div>
  <div class="stats four"><div class="stat glass"><b style="color:var(--ok)">${fa(st.wins)}</b><small>برد</small></div><div class="stat glass"><b style="color:var(--bad)">${fa(st.losses)}</b><small>باخت</small></div><div class="stat glass"><b style="color:var(--cyan)">${fa(rate)}٪</b><small>درصد برد</small></div><div class="stat glass"><b style="color:var(--gold)">${fa(st.best)}</b><small>رکورد پیاپی</small></div></div>
  <div class="glass"><div class="row"><span>🌐 سابقه آنلاین</span><span class="chip">${fa(st.online.w)} برد · ${fa(st.online.l)} باخت · ${fa(onl)} بازی</span></div><div class="row"><span>📅 عضویت از</span><span style="color:var(--mute)">${fa(st.since)}</span></div></div>
  <div class="sec"><h3>🏆 دستاوردها</h3><small>${fa(S.BADGES.filter((b) => b.test(st)).length)} از ${fa(S.BADGES.length)}</small></div><div class="badges glass">${badges}</div>
  <div class="sec"><h3>📊 آمار بازی‌ها</h3></div><div class="glass" style="padding:6px 14px">${rows}</div>
  <div class="sec"><h3>🕘 آخرین بازی‌ها</h3></div><div class="glass">${hist}</div>
  <div class="sec"><h3>⚙️ تنظیمات</h3></div><div class="glass"><div class="row"><span>صدا و لرزش</span><button class="sw ${st.sound ? "on" : ""}" id="snd" aria-label="صدا"></button></div>
  <div class="row"><span>دعوت دوستان</span><button class="btn violet" id="share" style="padding:8px 16px;font-size:13px">اشتراک‌گذاری</button></div></div></div>${nav()}`;
}

function render() {
  killGame(); tg.onBack(null);
  applyLook();
  app.innerHTML = view === "hub" ? hubView() : view === "store" ? storeView(render.tab) : view === "admin" ? adminShell() : profileView();
  wire();
  if (view === "admin") loadAdmin();
}
function wire() {
  app.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { sfx.tap(); view = b.dataset.v; render(); }));
  app.querySelectorAll("[data-game]").forEach((b) => (b.onclick = () => { sfx.tap(); pickGame(b.dataset.game); }));
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { sfx.tap(); render.tab = b.dataset.tab; render(); }));
  app.querySelectorAll("[data-buy]").forEach((b) => (b.onclick = () => buy(b.dataset.buy)));
  app.querySelectorAll("[data-eq]").forEach((b) => (b.onclick = () => { st.eq[render.tab || "theme"] = b.dataset.eq; S.save(st); sfx.tap(); render(); }));
  app.querySelectorAll("[data-claim]").forEach((b) => (b.onclick = () => claim(b.dataset.claim)));
  app.querySelectorAll(".tile").forEach((t) => {
    t.addEventListener("pointermove", (e) => { const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; t.style.transition = "transform .08s"; t.style.transform = `perspective(600px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg) scale(1.02)`; });
    const reset = () => { t.style.transition = "transform .3s"; t.style.transform = ""; };
    t.addEventListener("pointerleave", reset); t.addEventListener("pointerup", reset); t.addEventListener("pointercancel", reset);
  });
  const d = app.querySelector("#daily"); if (d) d.onclick = daily;
  const pd = app.querySelector("#pod"); if (pd) pd.onclick = () => { sfx.tap(); openPodSheet({ el, toast, fa, sfx, initData: () => window.Telegram?.WebApp?.initData || "" }); };
  const on = app.querySelector("#online"); if (on) on.onclick = () => { sfx.tap(); pickOnline(); };
  const ed = app.querySelector("#edit"); if (ed) ed.onclick = () => { sfx.tap(); editProfile(); };
  const sn = app.querySelector("#snd"); if (sn) sn.onclick = () => { st.sound = !st.sound; S.save(st); render(); sfx.tap(); };
  const sh2 = app.querySelector("#share2"); if (sh2) sh2.onclick = () => tg.share("بیا توی بازی‌خانه ریون باهم بازی کنیم! 🎲♞🎯");
  const sh = app.querySelector("#share"); if (sh) sh.onclick = () => tg.share("بیا توی بازی‌خانه ریون باهم بازی کنیم! 🎲♞");
}
const isAdmin = () => ADMINS.includes(tg.user().id) || HUB.state.admin;
const cfg = () => HUB.state.config, refs = () => HUB.state.refs, gate = (k) => cfg().gates[k] || 0;
const rewardOf = (n) => Math.max(1, Math.round(n * S.REWARD));
function inviteSheet(title, need) {
  const have = refs(), left = Math.max(0, need - have);
  const m = sheet(`<div class="emoji">🔒</div><h2>${title}</h2><p>برای باز شدنش باید <b>${fa(need)}</b> دوست رو به بازی‌خانه دعوت کنی. تا الان <b>${fa(have)}</b> نفر دعوت کردی${left ? ` و ${fa(left)} نفر دیگه مونده` : ""}.</p>
   <p style="font-size:12px;color:var(--mute)">دوستت باید با لینک تو ربات رو استارت کنه یا مینی‌اپ رو باز کنه.</p>
   <div class="btns"><button class="btn ghost" id="x">بعدا</button><button class="btn" id="inv">دعوت دوستان 🎁</button></div>`);
  m.querySelector("#x").onclick = () => m.remove();
  m.querySelector("#inv").onclick = () => { tg.share("بیا توی بازی‌خانه ریون باهم بازی کنیم! 🎲♞🎯"); };
  m.onclick = (e) => { if (e.target === m) m.remove(); };
}
const onlineLocked = () => !isAdmin() && refs() < gate("online");
function buy(id) {
  const tab = render.tab || "theme", it = { theme: S.THEMES, dice: S.DICE, frame: S.FRAMES, ball: S.BALLS }[tab].find((x) => x.id === id);
  const miss = isAdmin() ? [] : S.missing(st, it, refs(), cfg().gates);
  if (miss.length) { tg.haptic("error"); if (miss.some((x) => x.startsWith("دعوت"))) inviteSheet(`«${it.name}» قفله`, it.tier === 3 ? gate("tier3") : gate("tier2")); else toast("🔒 لازمه: " + miss.join(" · ")); return; }
  if (!isAdmin() && st.coins < it.price) { tg.haptic("error"); return toast("سکه‌ات کافی نیست — چند دست بازی کن 🙂"); }
  if (!isAdmin()) st.coins -= it.price; if (!st.owned[tab].includes(id)) st.owned[tab].push(id); st.eq[tab] = id; S.save(st); sfx.coin(); tg.haptic("success"); toast(`«${it.name}» مال تو شد!`); render();
}
function daily() {
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  st.dayStreak = st.daily === y ? st.dayStreak + 1 : 1;
  const amount = rewardOf(50 + Math.min(st.dayStreak, 7) * 10);
  st.daily = S.today(); st.coins += amount; S.save(st); sfx.coin(); confetti(document.body, 50); toast(`🎁 ${fa(amount)} سکه گرفتی! (روز ${fa(st.dayStreak)} پیاپی)`); render();
}
function claim(id) {
  const it = st.quest.items.find((x) => x.id === id), q = S.QUESTS.find((x) => x.id === id);
  if (!it || it.done || it.n < q.goal) return;
  it.done = true; const rw = rewardOf(q.reward); st.coins += rw; S.save(st); sfx.coin(); toast(`+${fa(rw)} سکه`); render();
}

// ---------------------------------------------------------------- sheets
function sheet(html) {
  const m = el(`<div class="modal"><div class="sheet">${html}</div></div>`);
  document.body.appendChild(m);
  return m;
}
const AVATARS = ["📷", "😎", "🦊", "🐯", "🦁", "🐼", "🦄", "🐲", "👑", "🔥", "🚀", "🎮", "🧠", "🥷", "🧙", "🤖", "👻"];
function editProfile() {
  let emoji = st.profile.emoji || "📷";
  const m = sheet(`<h2>ویرایش پروفایل</h2><p>اسمت توی بازی آنلاین به حریف نشون داده میشه</p>
   <div class="avgrid">${AVATARS.map((a) => `<button data-a="${a}" class="${a === emoji ? "on" : ""}">${a === "📷" ? "عکس تلگرام" : a}</button>`).join("")}</div>
   <input class="inp" id="nm" maxlength="16" placeholder="اسم نمایشی" value="${esc(st.profile.name)}">
   <input class="inp" id="bio" maxlength="50" placeholder="معرفی کوتاه (اختیاری)" value="${esc(st.profile.bio)}">
   <div class="btns"><button class="btn ghost" id="x">بستن</button><button class="btn" id="ok">ذخیره</button></div>`);
  m.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => { emoji = b.dataset.a; sfx.tap(); m.querySelectorAll("[data-a]").forEach((x) => x.classList.toggle("on", x === b)); }));
  m.querySelector("#x").onclick = () => m.remove();
  m.querySelector("#ok").onclick = () => {
    st.profile = { name: m.querySelector("#nm").value.trim().slice(0, 16), emoji: emoji === "📷" ? "" : emoji, bio: m.querySelector("#bio").value.trim().slice(0, 50) };
    S.save(st); m.remove(); sfx.coin(); render();
  };
}
// One sheet for both ways to play: against a bot, or against a real player found online.
function pickGame(id, startTab = "bot") {
  const G = GAMES[id];
  if (G.solo) { startGame(id, { level: st.level }); return; }
  let level = st.level, mode = G.modes ? G.modes[0][0] : 2, side = "random", tab = startTab;
  const m = sheet("");
  const paint = () => {
    const opts = (G.modes ? `<div class="lv" id="md">${G.modes.map(([v, t, s]) => `<button data-m="${v}" class="${v === mode ? "on" : ""}">${t}<small>${s}</small></button>`).join("")}</div>` : "")
      + (G.opt ? `<div class="lbl">${G.opt.label}</div><div class="lv">${G.opt.choices.map(([v, t]) => `<button data-s="${v}" class="${v === side ? "on" : ""}">${t}</button>`).join("")}</div>` : "");
    m.firstChild.innerHTML = `<div class="emoji">${G.emoji}</div><h2>${G.name}</h2>
     ${G.net === false ? "" : `<div class="seg"><button data-t="bot" class="${tab === "bot" ? "on" : ""}">🤖 با ربات</button><button data-t="net" class="${tab === "net" ? "on" : ""}">🌐 آنلاین</button></div>`}
     ${tab === "bot" ? `<div class="lv" id="lv">${Object.entries(LEVELS).map(([k, v]) => `<button data-l="${k}" class="${k === level ? "on" : ""}">${v.emoji} ${v.name}<small>${v.sub}</small></button>`).join("")}</div>${opts}`
       : `<p style="margin:14px 0">با یک بازیکن واقعی که همین الان آنلاینه بازی کن. اگه کسی پیدا نشد می‌تونی با ربات ادامه بدی.${id === "ludo" || id === "snakes" ? "<br><small>آنلاین فقط ۲ نفره است</small>" : ""}</p>`}
     <div class="btns"><button class="btn ghost" id="x">بعدا</button><button class="btn" id="go">${tab === "bot" ? "شروع بازی ▶" : "جستجوی حریف 🔎"}</button></div>`;
    m.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { tab = b.dataset.t; sfx.tap(); paint(); }));
    m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { level = b.dataset.l; sfx.tap(); paint(); }));
    m.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { mode = +b.dataset.m; sfx.tap(); paint(); }));
    m.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { side = b.dataset.s; sfx.tap(); paint(); }));
    m.querySelector("#x").onclick = () => m.remove();
    m.querySelector("#go").onclick = () => {
      m.remove();
      if (tab === "bot" && level === "hard" && !isAdmin() && refs() < gate("hard")) return inviteSheet("سطح سخت قفله", gate("hard"));
      if (tab === "bot") { st.level = level; S.save(st); startGame(id, { level, mode, side }); } else searchOnline(id);
    };
  };
  paint();
  m.onclick = (e) => { if (e.target === m) m.remove(); };
}
function pickOnline() {
  if (onlineLocked()) return inviteSheet("بازی آنلاین قفله", gate("online"));
  const m = sheet(`<div class="emoji">🌐</div><h2>بازی آنلاین</h2><p>یک بازی انتخاب کن تا حریف پیدا کنیم</p><div class="ogrid">${Object.entries(GAMES).filter(([, g]) => g.net !== false).map(([id, g]) => `<button data-o="${id}" class="glass"><span>${g.emoji}</span>${g.name}</button>`).join("")}</div><div class="btns" style="margin-top:14px"><button class="btn ghost" id="x">بستن</button></div>`);
  m.querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => { m.remove(); searchOnline(b.dataset.o); }));
  m.querySelector("#x").onclick = () => m.remove();
  m.onclick = (e) => { if (e.target === m) m.remove(); };
}
function searchOnline(id) {
  if (onlineLocked()) return inviteSheet("بازی آنلاین قفله", gate("online"));
  const G = GAMES[id];
  const m = sheet(`<div class="emoji">${G.emoji}</div><h2>دنبال حریف می‌گردیم…</h2><p id="sst">در حال اتصال به سرور (بار اول ممکنه تا یک دقیقه طول بکشه)</p>
   <div class="radar big"><i></i><i></i><i></i><b>🔎</b></div><div class="rew" style="margin:10px 0"><div id="tm">۰ ثانیه</div></div>
   <div class="btns"><button class="btn ghost" id="x">انصراف</button><button class="btn violet" id="bot" style="display:none">با ربات بازی کن 🤖</button></div>`);
  const t0 = Date.now();
  const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); m.querySelector("#tm").textContent = `${fa(s)} ثانیه`; if (s >= 15) m.querySelector("#bot").style.display = ""; }, 1000);
  const s = NET.search(id, { name: myName(), emoji: myEmoji(), photo: st.profile.emoji ? "" : me.photo }, (k) => { const p = m.querySelector("#sst"); if (p) p.textContent = k === "search" ? "به سرور وصل شدیم؛ منتظر یک بازیکن دیگه‌ایم…" : "در حال اتصال به سرور…"; });
  const stop = () => { clearInterval(tick); m.remove(); };
  m.querySelector("#x").onclick = () => { s.cancel(); stop(); };
  m.querySelector("#bot").onclick = () => { s.cancel(); stop(); pickGame(id, "bot"); };
  s.result.then(async (r) => {
    if (!r) return;
    clearInterval(tick);
    m.firstChild.innerHTML = `<div class="emoji">🤝</div><h2>حریف پیدا شد!</h2><p style="font-size:18px">${esc(r.opp.emoji)} ${esc(r.opp.name)}</p>`;
    sfx.win(); await sleep(1300); m.remove();
    startGame(id, { online: true, net: r.net, opp: r.opp });
  }).catch((e) => {
    stop(); sfx.lose();
    toast(e.message === "offline" ? "به سرور بازی وصل نشدیم. اینترنتت رو چک کن یا با ربات بازی کن" : e.message);
  });
}

// ---------------------------------------------------------------- running a game
function killGame() { destroyGame?.(); destroyGame = null; }
async function startGame(id, opts) {
  lastGame = { id, opts };
  killGame();
  if (!opts.online) { activeNet?.close(); activeNet = null; } else { activeNet = opts.net; netDone = false; }
  app.innerHTML = `<div class="screen" id="gamehost" style="display:flex;flex-direction:column;padding:8px 0 0;overflow:hidden"></div>`;
  applyLook();
  tg.onBack(requestExit);
  const host = app.querySelector("#gamehost");
  let mod;
  try { mod = await import(GAMES[id].mod); } catch (e) { toast("خطا در بارگذاری بازی"); return exitGame(); }
  const ctx = {
    ...opts, meIcon: myIcon(), stageLocked: !isAdmin() && refs() < gate("stage"), ball: S.BALLS.find((b) => b.id === (isAdmin() || st.owned.ball?.includes(st.eq.ball) ? st.eq.ball : "pearl")) || S.BALLS[0], net: opts.online ? opts.net : null, exit: requestExit, toast,
    restart: () => startGame(id, opts),
    event: (ev) => { S.questEvent(st, ev); S.save(st); },
    finish: (outcome, extra = {}) => showResult(id, opts, outcome, extra),
  };
  destroyGame = mod.mount(host, ctx);
}
async function requestExit() {
  if (activeNet && !netDone) {
    const m = sheet(`<div class="emoji">🏳️</div><h2>بازی رو ترک می‌کنی؟</h2><p>وسط بازی آنلاین، حساب میشه که باختی</p><div class="btns"><button class="btn ghost" id="n">نه، ادامه</button><button class="btn" id="y">آره، خروج</button></div>`);
    m.querySelector("#n").onclick = () => m.remove();
    m.querySelector("#y").onclick = () => {
      m.remove(); const g = lastGame; netDone = true; activeNet.leave(); activeNet = null;
      S.recordResult(st, g.id, "loss", { online: true, opp: g.opts.opp?.name });
      exitGame();
    };
    return;
  }
  exitGame();
}
function exitGame() { document.querySelectorAll(".modal").forEach((m) => m.remove()); if (activeNet) { activeNet.close(); activeNet = null; } view = "hub"; render(); }
function showResult(id, opts, outcome, extra) {
  if (netDone) return;
  const before = lvl(), online = !!opts.online;
  if (online) { netDone = true; activeNet?.close(); }
  const r = S.recordResult(st, id, outcome, { level: opts.level, reward: extra.reward || 0, online, opp: opts.opp?.name });
  const up = lvl() > before; HUB.stat(id, outcome);
  const T = { win: ["🏆", "بردی!", online ? "حریف واقعی رو شکست دادی!" : "عالی بود، حریف رو شکست دادی"], loss: ["💪", "این بار نشد", "یه بار دیگه، قطعا می‌بری"], draw: ["🤝", "مساوی شد", "حریف سرسختی بود"] }[outcome];
  const m = sheet(`<div class="emoji">${T[0]}</div><h2>${T[1]}</h2><p>${T[2]}</p>${up ? `<p style="color:var(--gold);font-weight:800">⭐ سطح ${fa(lvl())} شدی!</p>` : ""}
   <div class="rew"><div class="g">+${fa(r.coins)} 🪙</div><div class="x">+${fa(r.xp)} ⚡</div></div>
   <div class="btns"><button class="btn ghost" id="h">خانه</button><button class="btn" id="a">${online ? "حریف جدید 🔎" : "دوباره ▶"}</button></div>`);
  if (r.coins) sfx.coin();
  m.querySelector("#h").onclick = exitGame;
  m.querySelector("#a").onclick = () => { m.remove(); if (online) { netDone = false; activeNet = null; searchOnline(id); } else startGame(id, opts); };
}

// ---------------------------------------------------------------- boot

// ---------------------------------------------------------------- admin panel (👑)
let adminTab = "over", adminQ = "", adminPage = 0;
const ago = (t) => { if (!t) return "—"; const d = Math.max(0, Date.now() / 1000 - t); return d < 90 ? "الان" : d < 5400 ? `${fa(Math.round(d / 60))} دقیقه پیش` : d < 129600 ? `${fa(Math.round(d / 3600))} ساعت پیش` : `${fa(Math.round(d / 86400))} روز پیش`; };
function adminShell() {
  const t = (id, n) => `<button data-at="${id}" class="${adminTab === id ? "on" : ""}">${n}</button>`;
  return `${topbar()}<div class="screen"><div class="sec"><h3>👑 پنل مدیریت</h3><small>فقط برای ادمین</small></div>
   <div class="tabs">${t("over", "نمای کلی")}${t("users", "کاربران")}${t("set", "تنظیمات")}${t("msg", "پیام/هدیه")}</div><div id="ab" class="glass" style="padding:14px;min-height:120px">⏳ در حال بارگذاری…</div></div>${nav()}`;
}
function ask(title, placeholder, cb, value = "", type = "text") {
  const m = sheet(`<h2>${title}</h2><input class="inp" id="v" type="${type}" placeholder="${placeholder}" value="${esc(value)}"><div class="btns"><button class="btn ghost" id="x">بستن</button><button class="btn" id="ok">تایید</button></div>`);
  m.querySelector("#x").onclick = () => m.remove();
  m.querySelector("#ok").onclick = () => { const v = m.querySelector("#v").value.trim(); m.remove(); cb(v); };
}
async function loadAdmin() {
  app.querySelectorAll("[data-at]").forEach((b) => (b.onclick = () => { sfx.tap(); adminTab = b.dataset.at; render(); }));
  const box = app.querySelector("#ab"); if (!box) return;
  const fail = (r) => { box.innerHTML = `<p style="color:var(--bad)">${esc(r.error || "خطا")}</p><button class="btn violet" id="rt">تلاش دوباره</button>`; box.querySelector("#rt").onclick = loadAdmin; };
  if (adminTab === "over") {
    const r = await HUB.admin("overview"); if (!r.ok) return fail(r);
    const card = (n, l) => `<div class="stat glass"><b>${fa(n)}</b><small>${l}</small></div>`, a = r.arena || {};
    box.innerHTML = `<div class="stats four" style="grid-template-columns:repeat(2,1fr)">${card(r.total, "کل کاربران")}${card(r.online_now, "آنلاین (۵ دقیقه)")}${card(r.active_24h, "فعال ۲۴ ساعت")}${card(r.new_24h, "جدید ۲۴ ساعت")}${card(r.bot_users, "استارت‌کرده‌ی ربات")}${card(r.invites, "کل دعوت‌ها")}${card(r.plays, "کل بازی‌ها")}${card(a.rooms ?? 0, "اتاق آنلاین فعال")}</div>
     <div class="sec"><h3>🎮 محبوب‌ترین بازی‌ها</h3></div>${(r.games.length ? r.games : []).map(([g, n]) => `<div class="row"><span>${GAMES[g]?.emoji || "🎮"} ${GAMES[g]?.name || g}</span><b>${fa(n)}</b></div>`).join("") || `<p style="color:var(--mute)">هنوز آماری ثبت نشده</p>`}
     <p style="font-size:11px;color:var(--mute);margin-top:10px">آمار روی سرور ربات نگه‌داری می‌شه و با ری‌دیپلوی رایگان Render ممکنه صفر بشه (مگر HUB_FILE روی دیسک دائمی باشه).</p>`;
  } else if (adminTab === "users") {
    box.innerHTML = `<input class="inp" id="q" placeholder="جستجو: نام، یوزرنیم یا آیدی" value="${esc(adminQ)}"><div id="ul">⏳</div><div class="btns"><button class="btn ghost" id="pv">قبلی</button><button class="btn ghost" id="nx">بعدی</button></div>`;
    const q = box.querySelector("#q"); let tmr; q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { adminQ = q.value.trim(); adminPage = 0; loadAdmin(); }, 500); };
    box.querySelector("#pv").onclick = () => { if (adminPage > 0) { adminPage--; loadAdmin(); } };
    box.querySelector("#nx").onclick = () => { adminPage++; loadAdmin(); };
    const r = await HUB.admin("users", { q: adminQ, page: adminPage }); const ul = box.querySelector("#ul"); if (!r.ok) return fail(r);
    ul.innerHTML = `<p style="font-size:12px;color:var(--mute)">${fa(r.count)} کاربر</p>` + r.users.map((u) => `<div class="row" style="flex-wrap:wrap;gap:6px"><div style="flex:1;min-width:150px"><b>${esc(u.name)}</b> ${u.username ? `<small>@${esc(u.username)}</small>` : ""}${u.banned ? " 🚫" : ""}<br><small style="color:var(--mute)">${u.id} · ${fa(u.plays)} بازی · ${fa(u.wins)} برد · ${fa(u.refs)} دعوت · ${ago(u.last)}</small></div>
      <button class="chip" data-msg="${u.id}">💬</button><button class="chip" data-gift="${u.id}">🪙</button><button class="chip" data-ban="${u.id}" data-on="${u.banned ? 0 : 1}">${u.banned ? "✅ رفع بن" : "🚫"}</button></div>`).join("");
    ul.querySelectorAll("[data-msg]").forEach((b) => (b.onclick = () => ask("پیام به کاربر", "متن پیام (از طرف ربات)", async (v) => { if (!v) return; const x = await HUB.admin("message", { uid: b.dataset.msg, text: v }); toast(x.ok ? "ارسال شد (اگه ربات رو استارت کرده باشه می‌رسه)" : x.error); })));
    ul.querySelectorAll("[data-gift]").forEach((b) => (b.onclick = () => ask("هدیه‌ی سکه", "تعداد سکه", async (v) => { const x = await HUB.admin("grant", { uid: b.dataset.gift, coins: +v }); toast(x.ok ? "هدیه ثبت شد؛ دفعه‌ی بعد که وارد شد می‌گیره" : x.error); }, "", "number")));
    ul.querySelectorAll("[data-ban]").forEach((b) => (b.onclick = async () => { const x = await HUB.admin("ban", { uid: b.dataset.ban, on: b.dataset.on === "1" }); toast(x.ok ? (x.banned ? "کاربر بسته شد" : "رفع بن شد") : x.error); loadAdmin(); }));
  } else if (adminTab === "set") {
    const c = HUB.state.config, g = c.gates;
    const num = (id, l, v, hint = "") => `<label style="display:block;margin:8px 0"><span style="font-size:13px">${l}</span><small style="color:var(--mute);display:block">${hint}</small><input class="inp" id="${id}" type="number" min="0" step="any" value="${v}"></label>`;
    box.innerHTML = `<label style="display:block;margin:0 0 8px"><span style="font-size:13px">📢 اعلان روی صفحه‌ی اصلی (خالی = بدون اعلان)</span><input class="inp" id="an" maxlength="400" value="${esc(c.announce)}"></label>
     ${num("rm", "ضریب سکه‌ی برد (کندی پیشرفت)", c.reward_mult, "۱ = عادی ؛ ۰٫۵ = نصف ؛ کمتر = کندتر")}
     ${num("g_online", "دعوت لازم برای بازی آنلاین", g.online)}${num("g_tier2", "دعوت لازم برای آیتم‌های سطح ۲", g.tier2)}${num("g_tier3", "دعوت لازم برای آیتم‌های سطح ۳ (ماهانه)", g.tier3)}
     ${num("g_stage", "دعوت لازم برای رفتن به مرحله‌ی بعد (توپ‌باز بعد مرحله ۱۰)", g.stage)}${num("g_hard", "دعوت لازم برای سطح سخت ربات", g.hard)}
     <button class="btn" id="sv" style="width:100%;margin-top:10px">ذخیره و اعمال برای همه</button>`;
    box.querySelector("#sv").onclick = async () => {
      const v = (id) => +box.querySelector("#" + id).value || 0;
      const r = await HUB.admin("config", { config: { announce: box.querySelector("#an").value, reward_mult: v("rm") || 0.5, gates: { online: v("g_online"), tier2: v("g_tier2"), tier3: v("g_tier3"), stage: v("g_stage"), hard: v("g_hard") } } });
      if (r.ok) { S.setRewardMult(HUB.state.config.reward_mult); toast("ذخیره شد ✅"); sfx.coin(); } else toast(r.error);
    };
  } else {
    box.innerHTML = `<div class="sec" style="margin-top:0"><h3>📣 پیام همگانی</h3></div><p style="font-size:12px;color:var(--mute)">برای همه‌ی کسانی که ربات رو استارت کرده‌ان ارسال می‌شه.</p><textarea class="inp" id="bt" rows="3" maxlength="1500" placeholder="متن پیام…"></textarea><button class="btn" id="bs" style="width:100%">ارسال به همه</button>
     <div class="sec"><h3>🪙 هدیه‌ی سکه به همه</h3></div><input class="inp" id="gc" type="number" min="1" placeholder="تعداد سکه برای هر نفر"><input class="inp" id="gn" maxlength="60" placeholder="توضیح (مثلا: هدیه‌ی شب یلدا)"><button class="btn violet" id="gs" style="width:100%">ثبت هدیه</button>`;
    box.querySelector("#bs").onclick = () => { const t = box.querySelector("#bt").value.trim(); if (!t) return; ask("ارسال به همه؟", "برای تایید «بله» بنویس", async (v) => { if (v !== "بله") return toast("لغو شد"); const r = await HUB.admin("broadcast", { text: t }); toast(r.ok ? `در صف ارسال: ${fa(r.queued)} نفر` : r.error); }); };
    box.querySelector("#gs").onclick = async () => { const c = +box.querySelector("#gc").value; if (!c) return; const r = await HUB.admin("grant", { uid: "all", coins: c, note: box.querySelector("#gn").value || "هدیه از مدیر" }); toast(r.ok ? `برای ${fa(r.granted)} نفر ثبت شد` : r.error); };
  }
}

(async function boot() {
  const t0 = Date.now();
  tg.ready();
  st = await S.load();
  S.ensureQuests(st);
  render.tab = "theme";
  const left = 1900 - (Date.now() - t0);
  if (left > 0 && !location.search.includes("nosplash")) await sleep(left);
  render();
  const sp = document.getElementById("splash");
  if (sp) { sp.classList.add("out"); setTimeout(() => sp.remove(), 800); }
  S.setRewardMult(HUB.state.config.reward_mult);
  HUB.hello().then(async (r) => {
    S.setRewardMult(HUB.state.config.reward_mult);
    if (r.ok && r.grants?.length) {
      const total = r.grants.reduce((a, x) => a + (x.coins || 0), 0); st.coins += total; S.save(st); HUB.ack(r.grants.map((x) => x.id));
      toast(`🎁 ${fa(total)} سکه هدیه از مدیر گرفتی!`); sfx.coin();
    }
    if (r.banned) { app.innerHTML = `<div class="screen" style="display:grid;place-items:center;text-align:center"><div><div style="font-size:48px">🚫</div><h2>دسترسی شما بسته شده</h2></div></div>`; return; }
    if (!document.querySelector(".modal") && (view === "hub" || view === "store")) render();
  });
  window.__app = { get st() { return st; }, go: (v) => { view = v; render(); }, start: startGame };
})();
