import * as C from "../logic/chess.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

// ---- piece artwork: inline SVG silhouettes (no image assets). 1 pawn .. 6 king
const ART = {
  1: `<circle cx="25" cy="14" r="6.5"/><path d="M19.5 22.5h11l-1 3c3 2.5 5 6.5 5.5 12H15c.5-5.5 2.5-9.5 5.5-12z"/><rect x="12" y="37.5" width="26" height="6" rx="2.8"/>`,
  2: `<path d="M15 41c0-8 1.5-14 6.5-17-2.5-.5-5 .8-7 3.5l-2.5-2.5c2-5 6-10 11-12.5l1-5.5 3.5 3.5c8 1.5 12 9 11.5 17-.5 5-.5 9 .5 12.5z"/><rect x="12" y="39.5" width="27" height="5" rx="2.4"/>`,
  3: `<circle cx="25" cy="7.5" r="2.8"/><path d="M25 10c6.5 4.5 9 11 5 16.5-1 1.5-1.2 3 0 4.5H20c1.2-1.5 1-3 0-4.5-4-5.5-1.5-12 5-16.5z"/><path d="M17.5 31h15l1.5 4.5H16z"/><rect x="12" y="35.5" width="26" height="7" rx="2.8"/>`,
  4: `<path d="M13 9h6v4h3V9h6v4h3V9h6v8.5H13z"/><path d="M16 17.5h18l1.5 18.5h-21z"/><rect x="11" y="36" width="28" height="6.5" rx="2.8"/>`,
  5: `<path d="M10 35 8 15l8 9 3-13 6 12 6-12 3 13 8-9-2 20z"/><circle cx="8" cy="13" r="2.5"/><circle cx="19" cy="9.5" r="2.5"/><circle cx="31" cy="9.5" r="2.5"/><circle cx="42" cy="13" r="2.5"/><rect x="11" y="35" width="28" height="7.5" rx="3"/>`,
  6: `<path d="M23 3h4v4.5h4.5v4H27V16h-4v-4.5h-4.5v-4H23z"/><path d="M25 17.5c8.5 0 13.5 5.5 11.5 13L38.5 37h-27l2-6.5C11.5 23 16.5 17.5 25 17.5z"/><rect x="10.5" y="37" width="29" height="6.5" rx="3"/>`,
};
const DETAIL = { 2: `<circle cx="26" cy="16.5" r="1.6" class="ch-eye"/>`, 3: `<path d="M22 21.5l7-6.5" class="ch-cut"/>` };
const pieceSvg = (t, col) => `<svg viewBox="0 0 50 50" class="ch-p ${col > 0 ? "w" : "b"}"><g fill="url(#chg-${col > 0 ? "w" : "b"})" stroke-linejoin="round">${ART[t]}</g>${DETAIL[t] || ""}</svg>`;
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="chg-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9cfb9"/></linearGradient>
<linearGradient id="chg-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d68bd"/><stop offset="1" stop-color="#21183f"/></linearGradient></defs></svg>`;

const REASONS = { checkmate: "کیش‌ومات!", stalemate: "پات؛ بازی مساوی شد", insufficient: "مهره کافی نیست؛ مساوی", fifty: "قانون ۵۰ حرکت؛ مساوی", repetition: "تکرار سه‌باره؛ مساوی" };
const FILES = "abcdefgh";

export function mount(host, ctx) {
  const online = !!ctx.net;
  const choice = online ? (ctx.net.seat === 2 ? "black" : "white") : ctx.side || "white";
  const mySide = choice === "black" ? -1 : choice === "random" ? (Math.random() < 0.5 ? 1 : -1) : 1;
  const flip = mySide === -1;
  const opp = oppOf(ctx);
  let st = C.newGame(), alive = true, over = false, busy = false, picking = false;
  let sel = -1, targets = [], last = [], chkSq = -1, resignArm = 0;
  const lost = { 1: [], [-1]: [] }; // pieces taken from each colour, by type
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  const sh = shell(host, online ? "شطرنج آنلاین" : "شطرنج");
  sh.back.onclick = () => ctx.exit();
  sh.again.onclick = () => (online ? ctx.toast("در بازی آنلاین شروع دوباره ممکن نیست") : ctx.restart());
  const bar = playersBar([
    { color: mySide === 1 ? "#f4efe0" : "#8a74d6", name: "تو", icon: "😎" },
    { color: mySide === 1 ? "#8a74d6" : "#f4efe0", name: opp.name, icon: opp.icon },
  ]);
  bar.sub(0, mySide === 1 ? "سفید" : "سیاه"); bar.sub(1, mySide === 1 ? "سیاه" : "سفید");
  sh.stage.before(bar.el);

  // ---- board
  const wrap = el(`<div class="ch-wrap"></div>`);
  const trayTop = el(`<div class="ch-tray"></div>`), trayBot = el(`<div class="ch-tray"></div>`);
  const board = el(`<div class="ch-board" dir="ltr">${DEFS}<div class="ch-grid"></div><div class="ch-pieces"></div></div>`);
  const grid = board.querySelector(".ch-grid"), layer = board.querySelector(".ch-pieces");
  const hint = el(`<div class="hint"></div>`);
  const resign = el(`<button class="btn ghost ch-resign">🏳️ تسلیم</button>`);
  wrap.append(trayTop, board, trayBot, hint, resign);
  sh.stage.append(wrap);

  const pos = (sq) => { const r = sq >> 3, c = sq & 7; return [flip ? 7 - c : c, flip ? 7 - r : r]; }; // [x, y] on screen
  const sqEl = [];
  for (let dr = 0; dr < 8; dr++) for (let dc = 0; dc < 8; dc++) {
    const sq = flip ? (7 - dr) * 8 + (7 - dc) : dr * 8 + dc;
    const d = el(`<div class="ch-sq"></div>`);
    if (dc === 0) d.appendChild(el(`<i class="ch-rk">${fa(8 - (sq >> 3))}</i>`));
    if (dr === 7) d.appendChild(el(`<i class="ch-fl">${FILES[sq & 7]}</i>`));
    d.onclick = () => onSquare(sq);
    grid.appendChild(d); sqEl[sq] = d;
  }
  const pieces = new Map();
  const place = (node, sq) => { const [x, y] = pos(sq); node.style.transform = `translate(${x * 100}%,${y * 100}%)`; };
  st.b.forEach((v, sq) => {
    if (!v) return;
    const n = el(`<div class="ch-pc">${pieceSvg(Math.abs(v), v)}</div>`);
    place(n, sq); layer.appendChild(n); pieces.set(sq, n);
  });

  function paint() {
    const tset = new Map(targets.map((m) => [m.to, m]));
    for (let sq = 0; sq < 64; sq++) {
      let cls = "ch-sq " + (((sq >> 3) + (sq & 7)) & 1 ? "d" : "l");
      if (sq === sel) cls += " sel";
      if (last.includes(sq)) cls += " lm";
      if (sq === chkSq) cls += " chk";
      if (tset.has(sq)) cls += isCapture(st, tset.get(sq)) ? " cap" : " tgt";
      sqEl[sq].className = cls;
    }
  }
  const isCapture = (s, m) => s.b[m.to] !== 0 || (Math.abs(s.b[m.from]) === 1 && m.to === s.ep);

  function trays() {
    const mk = (types, adv) => types.slice().sort((a, b) => b - a).map((t, i) => `<span class="ch-ct" style="z-index:${i}">${pieceSvg(t, 0 - 1 * 0 || 0)}</span>`).join("");
    const render = (node, takenColour, adv) => {
      // pieces of colour `takenColour` that the *other* side has captured
      node.innerHTML = lost[takenColour].slice().sort((a, b) => b - a).map((t) => `<span class="ch-ct">${pieceSvg(t, takenColour)}</span>`).join("") + (adv > 0 ? `<b class="ch-adv">+${fa(adv)}</b>` : "");
    };
    const m = C.material(st), diff = (m.white - m.black) * mySide;   // >0: I lead
    // top row = what the opponent has captured (my lost pieces); bottom row = what I captured
    render(trayTop, mySide, diff < 0 ? -diff : 0);
    render(trayBot, -mySide, diff > 0 ? diff : 0);
  }

  function animate(before, m, promoType) {
    const p = before.b[m.from], col = Math.sign(p), t = Math.abs(p);
    let capSq = before.b[m.to] ? m.to : -1;
    if (t === 1 && m.to === before.ep && !before.b[m.to]) capSq = m.to + (col === 1 ? 8 : -8);
    if (capSq >= 0) {
      const ce = pieces.get(capSq);
      lost[-col].push(Math.abs(before.b[capSq]));
      pieces.delete(capSq);
      if (ce) { ce.classList.add("gone"); later(() => ce.remove(), 260); }
    }
    const node = pieces.get(m.from);
    pieces.delete(m.from); pieces.set(m.to, node);
    place(node, m.to);
    node.classList.add("lift"); later(() => node.classList.remove("lift"), 300);
    if (t === 6 && Math.abs(m.to - m.from) === 2) {
      const [rf, rt] = m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
      const rn = pieces.get(rf); pieces.delete(rf); pieces.set(rt, rn); place(rn, rt);
    }
    if (promoType) later(() => { node.innerHTML = pieceSvg(promoType, col); }, 200);
    return capSq >= 0;
  }

  function clearSel() { sel = -1; targets = []; paint(); }
  function select(sq) { sel = sq; targets = C.legalMoves(st, sq); paint(); }

  function onSquare(sq) {
    if (!alive || over || busy || picking || st.turn !== mySide) return;
    if (sel >= 0) {
      const ms = targets.filter((m) => m.to === sq);
      if (ms.length > 1) return askPromo(ms);
      if (ms.length === 1) return play(ms[0]);
    }
    const p = st.b[sq];
    if (p && Math.sign(p) === mySide && sq !== sel) { select(sq); sfx.tap(); } else clearSel();
  }

  function askPromo(ms) {
    picking = true;
    const box = el(`<div class="ch-promo"><div class="ch-pbox glass">${["q", "r", "b", "n"].map((k) => `<button data-k="${k}" aria-label="${k}">${pieceSvg({ q: 5, r: 4, b: 3, n: 2 }[k], mySide)}</button>`).join("")}</div></div>`);
    board.appendChild(box);
    const close = () => { picking = false; box.remove(); };
    box.onclick = (e) => {
      const k = e.target.closest("button")?.dataset.k;
      if (!k) { close(); clearSel(); return; }
      close(); play({ ...ms[0], promo: k });
    };
  }

  function play(m) {
    clearSel();
    if (online) ctx.net.send({ t: "move", from: m.from, to: m.to, ...(m.promo ? { promo: m.promo } : {}) });
    move(m);
    if (!over && !online) botTurn();
  }

  // Applies a move to the state and the screen (mine, the bot's or the remote player's).
  function move(m) {
    const before = st;
    st = C.apply(st, m);
    const promoType = m.promo ? { q: 5, r: 4, b: 3, n: 2 }[m.promo] : Math.abs(before.b[m.from]) === 1 && (m.to >> 3) === (before.turn === 1 ? 0 : 7) ? 5 : 0;
    const took = animate(before, m, promoType);
    last = [m.from, m.to];
    const s = C.status(st);
    chkSq = s.check ? (st.turn === 1 ? st.kw : st.kb) : -1;
    took ? sfx.capture() : sfx.land();
    paint(); trays();
    bar.turn(st.turn === mySide ? 0 : 1);
    if (s.over) return finish(s);
    hint.textContent = s.check ? (st.turn === mySide ? "کیش! پادشاهت در خطره ⚠️" : "کیش! 💥") : st.turn === mySide ? "نوبت توئه؛ یک مهره رو لمس کن" : online ? `${opp.name} داره بازی می‌کنه…` : "";
  }

  function botTurn() {
    busy = true; hint.textContent = `${opp.name} داره فکر می‌کنه…`;
    later(() => {
      if (!alive) return;
      const m = C.botMove(st, ctx.level);
      later(() => { if (!alive) return; busy = false; if (m) move(m); }, 250);
    }, 60);
  }

  function finish(s) {
    over = true; clearSel();
    const outcome = s.result === "draw" ? "draw" : (s.result === "white") === (mySide === 1) ? "win" : "loss";
    hint.textContent = (REASONS[s.reason] || "") + (outcome === "win" ? " 🏆 بردی!" : outcome === "loss" ? " باختی" : "");
    bar.turn(-1);
    outcome === "win" ? (sfx.win(), confetti()) : outcome === "loss" ? sfx.lose() : sfx.home();
    later(() => ctx.finish(outcome, { reward: 0 }), 900);
  }
  function endByResign(win) {
    if (over) return; over = true; clearSel(); bar.turn(-1);
    hint.textContent = win ? `${opp.name} تسلیم شد 🏆` : "تسلیم شدی";
    win ? (sfx.win(), confetti()) : sfx.lose();
    later(() => ctx.finish(win ? "win" : "loss", { reward: 0 }), 900);
  }
  resign.onclick = () => {
    if (over) return;
    if (!resignArm) { resignArm = 1; resign.textContent = "مطمئنی؟ دوباره بزن"; later(() => { resignArm = 0; resign.textContent = "🏳️ تسلیم"; }, 3000); return; }
    if (online) ctx.net.send({ t: "resign" });
    endByResign(false);
  };

  // ---- start
  paint(); trays(); bar.turn(st.turn === mySide ? 0 : 1);
  if (st.turn === mySide) hint.textContent = "تو با مهره‌های " + (mySide === 1 ? "سفید" : "سیاه") + " شروع کن؛ یک مهره رو لمس کن";
  else if (!online) botTurn();
  else hint.textContent = `${opp.name} داره بازی می‌کنه…`;

  if (online) (async () => {
    while (alive) {
      const msg = await ctx.net.next();
      if (!msg || !alive) return;
      if (msg.t === "resign") endByResign(true);
      else if (msg.t === "move" && !over && st.turn !== mySide) {
        const m = { from: msg.from, to: msg.to, ...(msg.promo ? { promo: msg.promo } : {}) };
        if (C.isLegal(st, m)) move(m); else ctx.toast("حرکت نامعتبر از حریف دریافت شد");
      }
    }
  })();

  return () => { alive = false; timers.forEach(clearTimeout); timers.clear(); };
}
