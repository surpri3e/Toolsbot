import * as C from "../logic/chess.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

import { DEFS, pieceSvg } from "./chessart.js";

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
  const MOVE_MS = 820;
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  const sh = shell(host, online ? "شطرنج آنلاین" : "شطرنج");
  sh.back.onclick = () => ctx.exit();
  sh.again.onclick = () => (online ? ctx.toast("در بازی آنلاین شروع دوباره ممکن نیست") : ctx.restart());
  const bar = playersBar([
    { color: mySide === 1 ? "#f4efe0" : "#8a74d6", name: "تو", icon: (ctx.meIcon || "😎") },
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
  let k = 0;
  st.b.forEach((v, sq) => {
    if (!v) return;
    const n = el(`<div class="ch-pc drop" style="--d:${(k++) * 28}ms">${pieceSvg(Math.abs(v), v)}</div>`);
    place(n, sq); layer.appendChild(n); pieces.set(sq, n);
    setTimeout(() => n.classList.remove("drop"), 1200);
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

  // sparks flying out of the square where a piece was taken
  function burst(sq, col) {
    const [x, y] = pos(sq), b = el(`<div class="ch-burst" style="left:${x * 12.5}%;top:${y * 12.5}%"></div>`);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + Math.random() * 0.5, d = 26 + Math.random() * 24;
      b.appendChild(el(`<i style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;background:${col > 0 ? "#fff3c9" : "#9b86ff"}"></i>`));
    }
    layer.appendChild(b); later(() => b.remove(), 800);
  }
  // glowing comet trail from the origin to the destination square, and a ripple where the piece lands
  function trail(a, b, col) {
    const [x0, y0] = pos(a), [x1, y1] = pos(b), dx = (x1 - x0), dy = (y1 - y0), len = Math.hypot(dx, dy) * 12.5, ang = Math.atan2(dy, dx) * 180 / Math.PI;
    layer.appendChild(el(`<div class="ch-trail ${col > 0 ? "w" : "b"}" style="left:${(x0 + 0.5) * 12.5}%;top:${(y0 + 0.5) * 12.5}%;width:${len}%;transform:rotate(${ang}deg)"></div>`));
    const d = el(`<div class="ch-from" style="left:${x0 * 12.5}%;top:${y0 * 12.5}%"></div>`); layer.appendChild(d);
    later(() => layer.querySelectorAll(".ch-trail,.ch-from").forEach((n) => n.remove()), MOVE_MS + 700);
  }
  function ripple(sq, col) {
    const [x, y] = pos(sq), r = el(`<div class="ch-ripple ${col > 0 ? "w" : "b"}" style="left:${x * 12.5}%;top:${y * 12.5}%"></div>`);
    layer.appendChild(r); later(() => r.remove(), 800);
  }
  // before any move (bot or remote) the piece is lifted for a moment so the player can see what is about to move
  function preview(m, fn) {
    const n = pieces.get(m.from); n?.classList.add("up", "pre"); sqEl[m.from].classList.add("sel");
    later(() => { n?.classList.remove("up", "pre"); if (alive) fn(); }, 520);
  }
  function banner(text, bad) {
    const n = el(`<div class="ch-banner ${bad ? "bad" : ""}">${text}</div>`);
    board.appendChild(n); later(() => n.remove(), 1500);
  }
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
      if (ce) { later(() => { ce.classList.add("gone"); burst(capSq, col); }, MOVE_MS * 0.78); later(() => ce.remove(), MOVE_MS * 0.78 + 600); }
      later(() => { board.classList.add("shake"); later(() => board.classList.remove("shake"), 420); }, MOVE_MS * 0.78);
    }
    const node = pieces.get(m.from);
    pieces.delete(m.from); pieces.set(m.to, node);
    trail(m.from, m.to, col);
    place(node, m.to);
    node.style.setProperty("--hop", t === 2 ? "-52%" : "-34%");
    node.classList.add("lift", "hop"); later(() => node.classList.remove("lift", "hop"), MOVE_MS + 60);
    later(() => ripple(m.to, col), MOVE_MS * 0.82);
    if (t === 6 && Math.abs(m.to - m.from) === 2) {
      const [rf, rt] = m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
      const rn = pieces.get(rf); pieces.delete(rf); pieces.set(rt, rn); rn.classList.add("lift", "hop", "late"); place(rn, rt); later(() => rn.classList.remove("lift", "hop", "late"), MOVE_MS + 300);
    }
    if (promoType) later(() => { node.innerHTML = pieceSvg(promoType, col); ripple(m.to, col); }, MOVE_MS * 0.8);
    return capSq >= 0;
  }

  function clearSel() { pieces.forEach((n) => n.classList.remove("up")); sel = -1; targets = []; paint(); }
  function select(sq) { pieces.forEach((n) => n.classList.remove("up")); pieces.get(sq)?.classList.add("up"); sel = sq; targets = C.legalMoves(st, sq); paint(); }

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
    if (!over && !online) later(botTurn, MOVE_MS + 350);
    else if (!over) busy = true, later(() => { busy = false; }, MOVE_MS * 0.5);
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
    later(() => { if (alive) took ? sfx.capture() : sfx.land(); }, MOVE_MS * 0.8);
    paint(); trays();
    bar.turn(st.turn === mySide ? 0 : 1);
    pieces.forEach((n) => n.classList.remove("chk-k"));
    if (s.check && !s.over) later(() => { if (!alive) return; pieces.get(chkSq)?.classList.add("chk-k"); banner("کیش!", st.turn === mySide); sfx.capture(); }, MOVE_MS * 0.85);
    if (s.over) { if (s.reason === "checkmate") { later(() => { pieces.get(chkSq)?.classList.add("fall"); banner("کیش‌ومات!", st.turn === mySide); }, MOVE_MS); } return finish(s, MOVE_MS + 500); }
    hint.textContent = s.check ? (st.turn === mySide ? "کیش! پادشاهت در خطره ⚠️" : "کیش! 💥") : st.turn === mySide ? "نوبت توئه؛ یک مهره رو لمس کن" : online ? `${opp.name} داره بازی می‌کنه…` : "";
  }

  function botTurn() {
    busy = true; hint.textContent = `${opp.name} داره فکر می‌کنه…`;
    later(() => {
      if (!alive) return;
      const m = C.botMove(st, ctx.level);
      later(() => { if (!alive) return; if (!m) { busy = false; return; } preview(m, () => { busy = false; move(m); }); }, 350 + Math.random() * 450);
    }, 60);
  }

  function finish(s, wait = 0) {
    over = true; clearSel();
    const outcome = s.result === "draw" ? "draw" : (s.result === "white") === (mySide === 1) ? "win" : "loss";
    hint.textContent = (REASONS[s.reason] || "") + (outcome === "win" ? " 🏆 بردی!" : outcome === "loss" ? " باختی" : "");
    bar.turn(-1);
    outcome === "win" ? (sfx.win(), confetti()) : outcome === "loss" ? sfx.lose() : sfx.home();
    later(() => ctx.finish(outcome, { reward: 0 }), 900 + wait);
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
        if (C.isLegal(st, m)) preview(m, () => move(m)); else ctx.toast("حرکت نامعتبر از حریف دریافت شد");
      }
    }
  })();

  return () => { alive = false; timers.forEach(clearTimeout); timers.clear(); };
}
