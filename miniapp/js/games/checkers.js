import * as K from "../logic/checkers.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";
import { addResign } from "./boardkit.js";

const CROWN = `<svg viewBox="0 0 24 24"><path d="M3.5 18.5h17l-1.4-9.2-4.6 4.1L12 6.5l-2.5 6.9-4.6-4.1z" fill="#fff3b0" stroke="#8a5a00" stroke-width="1.3" stroke-linejoin="round"/><circle cx="12" cy="5.6" r="1.4" fill="#ffd36b" stroke="#8a5a00" stroke-width=".8"/></svg>`;
const P_COLOR = ["", "#ff5d73", "#4de1ff"];

export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx), rnd = Math.random;
  const me = online ? ctx.net.seat : ctx.side === "second" ? 2 : ctx.side === "random" ? (rnd() < 0.5 ? 1 : 2) : 1;
  const flip = me === 2; // the human always sits at the bottom
  let alive = true, over = false, s = K.newState();
  let awaiting = null, moves = [], sel = null, cand = [], k = 0, lastSqs = [];

  const sh = shell(host, "دامه");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  addResign(sh, () => { if (over) return; over = true; if (online) ctx.net.send({ t: "resign" }); ctx.finish("loss"); });
  const bar = playersBar([{ color: P_COLOR[me], name: "تو", icon: (ctx.meIcon || "😎") }, { color: P_COLOR[3 - me], name: opp.name, icon: opp.icon }]);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);

  // ---- board
  const board = el(`<div class="ckboard"></div>`);
  const sqLayer = el(`<div class="cksqs"></div>`), pieceLayer = el(`<div class="cklayer"></div>`), hintLayer = el(`<div class="cklayer"></div>`);
  const sqEls = [];
  const vis = (sq) => { const r = sq >> 3, c = sq & 7; return flip ? [7 - r, 7 - c] : [r, c]; };
  const place = (node, sq) => { const [r, c] = vis(sq); node.style.left = `${c * 12.5}%`; node.style.top = `${r * 12.5}%`; };
  for (let i = 0; i < 64; i++) { const [r, c] = [i >> 3, i & 7]; const d = el(`<div class="cksq ${(r + c) % 2 ? "d" : ""}"></div>`); sqEls.push(d); }
  // squares are laid out in display order
  for (let vr = 0; vr < 8; vr++) for (let vc = 0; vc < 8; vc++) { const sq = flip ? (7 - vr) * 8 + (7 - vc) : vr * 8 + vc; sqLayer.appendChild(sqEls[sq]); }
  board.append(sqLayer, pieceLayer, hintLayer);
  sh.stage.append(board, hint);

  const els = new Map();
  function makePiece(sq, p) {
    const d = el(`<div class="ckp p${K.owner(p)}${K.isKing(p) ? " k" : ""}"><i>${K.isKing(p) ? CROWN : ""}</i></div>`);
    place(d, sq); pieceLayer.appendChild(d); els.set(sq, d); return d;
  }
  function sync() {
    for (const [sq, d] of [...els]) if (!s.b[sq]) { d.remove(); els.delete(sq); }
    for (let sq = 0; sq < 64; sq++) {
      const p = s.b[sq]; if (!p) continue;
      let d = els.get(sq);
      if (!d) d = makePiece(sq, p);
      const king = K.isKing(p);
      if (king !== d.classList.contains("k")) { d.classList.toggle("k", king); d.firstElementChild.innerHTML = king ? CROWN : ""; if (king) { sfx.home(); d.classList.add("crowned"); setTimeout(() => d.classList.remove("crowned"), 700); } }
      place(d, sq);
    }
    const c = K.counts(s);
    bar.sub(0, `${fa(c[me - 1])} مهره`); bar.sub(1, `${fa(c[2 - me])} مهره`);
  }
  const clearHints = () => { hintLayer.innerHTML = ""; els.forEach((d) => d.classList.remove("sel")); };
  const markLast = () => sqEls.forEach((d, i) => d.classList.toggle("last", lastSqs.includes(i)));
  function markMust() {
    els.forEach((d) => d.classList.remove("must"));
    if (!awaiting || !moves.length || !moves[0].captures.length) return;
    new Set(moves.map((m) => m.from)).forEach((sq) => els.get(sq)?.classList.add("must"));
  }
  function showHints() {
    hintLayer.innerHTML = "";
    const dests = new Map();
    cand.forEach((m) => dests.set(m.path[k], m.captures.length > 0));
    dests.forEach((cap, sq) => { const h = el(`<div class="ckh ${cap ? "cap" : ""}"></div>`); place(h, sq); hintLayer.appendChild(h); });
  }

  // ---- animation of one hop (from -> to, optionally capturing the piece on `jumped`)
  async function hop(from, to, jumped) {
    const d = els.get(from); if (!d) return;
    els.delete(from); els.set(to, d);
    d.classList.add("moving"); place(d, to); sfx.step();
    if (jumped !== undefined) setTimeout(() => { const g = els.get(jumped); if (g) { els.delete(jumped); g.classList.add("gone"); setTimeout(() => g.remove(), 320); sfx.capture(); } }, 140);
    await sleep(300);
    d.classList.remove("moving"); sfx.land();
  }
  async function animate(m, from = m.from) {
    let at = from;
    for (let i = 0; i < m.path.length; i++) {
      if (!alive) return;
      await hop(at, m.path[i], m.captures[i]);
      at = m.path[i];
    }
  }
  function applyState(m) {
    s = K.apply(s, m);
    lastSqs = [m.from, m.path[m.path.length - 1]];
    markLast(); sync();
  }

  // ---- input
  function reset() { sel = null; cand = []; k = 0; clearHints(); markMust(); }
  function tap(sq) {
    if (!awaiting || over) return;
    const p = s.b[sq];
    if (sel !== null && cand.some((m) => m.path[k] === sq)) return step(sq);
    if (k > 0) return;
    if (p && K.owner(p) === me) {
      const ms = moves.filter((m) => m.from === sq);
      clearHints();
      if (!ms.length) { sfx.tap(); hint.textContent = moves[0]?.captures.length ? "گرفتن اجباریه! یکی از مهره‌های درخشان رو بزن" : "این مهره حرکتی نداره"; return; }
      sel = sq; cand = ms; k = 0; els.get(sq)?.classList.add("sel"); sfx.tap(); showHints();
      hint.textContent = ms[0].captures.length ? "نقطه‌های طلایی = محل فرود بعد از گرفتن مهره" : "روی یکی از نقطه‌ها بزن";
    } else if (sel !== null) { reset(); hint.textContent = "روی یک مهره بزن تا حرکت‌هاش رو ببینی"; }
  }
  async function step(sq) {
    const from = k === 0 ? sel : cand[0].path[k - 1];
    cand = cand.filter((m) => m.path[k] === sq);
    const jumped = cand[0].captures[k];
    hintLayer.innerHTML = ""; awaiting_lock = true;
    await hop(from, sq, jumped);
    awaiting_lock = false;
    k++;
    const done = cand.find((m) => m.path.length === k);
    if (done) { const r = awaiting; awaiting = null; clearHints(); els.forEach((d) => d.classList.remove("must")); r(done); }
    else { showHints(); hint.textContent = "ادامه بده، هنوز می‌تونی مهره بگیری ⛓️"; }
  }
  let awaiting_lock = false;
  board.addEventListener("click", (e) => {
    if (awaiting_lock) return;
    const r = board.getBoundingClientRect();
    const vc = Math.min(7, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 8))), vr = Math.min(7, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * 8)));
    tap(flip ? (7 - vr) * 8 + (7 - vc) : vr * 8 + vc);
  });

  async function end(w) {
    over = true; bar.turn(-1); clearHints();
    const out = w === 3 ? "draw" : w === me ? "win" : "loss";
    if (out === "win") { sfx.win(); confetti(); } else if (out === "loss") sfx.lose();
    await sleep(900);
    if (alive) ctx.finish(out);
  }

  async function loop() {
    sync(); markLast();
    while (alive && !over) {
      const ms = K.legalMoves(s), w = K.winner(s, ms);
      if (w) return end(w);
      const mine = s.turn === me;
      bar.turn(mine ? 0 : 1);
      if (mine) {
        moves = ms; reset();
        hint.textContent = ms[0].captures.length ? "گرفتن اجباریه! مهره‌های درخشان رو ببین ✨" : "نوبت توئه؛ روی یک مهره بزن تا حرکت‌هاش رو ببینی";
        const m = await new Promise((r) => { awaiting = r; markMust(); });
        if (!alive) return;
        if (online) ctx.net.send({ t: "move", from: m.from, path: m.path, captures: m.captures });
        applyState(m);
      } else if (online) {
        hint.textContent = `منتظر حرکت ${opp.name}…`;
        const msg = await ctx.net.next();
        if (!alive || !msg) return;
        if (msg.t === "resign") return end(me);
        if (msg.t !== "move") continue;
        const m = ms.find((x) => K.sameMove(x, msg));
        if (!m) { ctx.toast("حرکت نامعتبر از حریف"); continue; }
        await animate(m); if (!alive) return; applyState(m);
      } else {
        hint.textContent = `${opp.name} داره فکر می‌کنه…`;
        await sleep(500 + rnd() * 300); if (!alive) return;
        const m = K.botMove(s, s.turn, ctx.level, rnd);
        await animate(m); if (!alive) return; applyState(m);
      }
    }
  }
  loop();
  return () => { alive = false; const r = awaiting; awaiting = null; r?.(null); };
}
