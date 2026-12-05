import * as R from "../logic/reversi.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";
import { addResign } from "./boardkit.js";

export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx), rnd = Math.random;
  const me = online ? ctx.net.seat : ctx.side === "second" ? 2 : ctx.side === "random" ? (rnd() < 0.5 ? 1 : 2) : 1;
  let alive = true, over = false, s = R.newState(), awaiting = null, legal = [], last = -1;

  const sh = shell(host, "اتللو");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  addResign(sh, () => { if (over) return; over = true; if (online) ctx.net.send({ t: "resign" }); ctx.finish("loss"); });
  const bar = playersBar([{ color: me === 1 ? "#6b6b9a" : "#f1f1ff", name: `تو (${me === 1 ? "سیاه" : "سفید"})`, icon: (ctx.meIcon || "😎") },
    { color: me === 1 ? "#f1f1ff" : "#6b6b9a", name: `${opp.name} (${me === 1 ? "سفید" : "سیاه"})`, icon: opp.icon }]);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const board = el(`<div class="rvboard"></div>`);
  const cells = [];
  for (let i = 0; i < 64; i++) { const c = el(`<div class="rvc" data-sq="${i}"></div>`); cells.push(c); board.appendChild(c); }
  sh.stage.append(board, hint);

  const discs = new Map();
  function addDisc(sq, who, pop) {
    const d = el(`<div class="rvd ${who === 2 ? "w" : ""} ${pop ? "pop" : ""}"><b class="f"></b><b class="k"></b></div>`);
    cells[sq].appendChild(d); discs.set(sq, d); return d;
  }
  const clearHints = () => board.querySelectorAll(".rvh").forEach((h) => h.remove());
  function showHints() {
    clearHints();
    if (!awaiting) return;
    legal.forEach((m) => cells[m.sq].appendChild(el(`<div class="rvh"></div>`)));
  }
  function scoreBar() {
    const [b, w] = R.score(s);
    bar.score(0, me === 1 ? b : w); bar.score(1, me === 1 ? w : b);
  }
  function showScore(counts) { bar.score(0, counts[me - 1]); bar.score(1, counts[2 - me]); }
  function markLast() { cells.forEach((c, i) => c.classList.toggle("last", i === last)); }

  async function animatePlay(sq, who, flips) {
    clearHints();
    last = sq; markLast();
    addDisc(sq, who, true); sfx.land();
    const counts = R.score(s);                       // score before the move
    counts[who - 1]++;
    showScore(counts);
    const r0 = sq >> 3, c0 = sq & 7;
    const order = flips.slice().sort((a, b) => Math.max(Math.abs((a >> 3) - r0), Math.abs((a & 7) - c0)) - Math.max(Math.abs((b >> 3) - r0), Math.abs((b & 7) - c0)));
    await sleep(160);
    for (const f of order) {
      if (!alive) return;
      const d = discs.get(f); d.classList.toggle("w", who === 2);
      cells[f].classList.add("lift"); setTimeout(() => cells[f]?.classList.remove("lift"), 600);
      counts[who - 1]++; counts[2 - who]--; showScore(counts); sfx.step();
      await sleep(110);
    }
    await sleep(350);
  }
  async function commit(sq) {
    const who = s.turn, r = R.play(s, sq);
    await animatePlay(sq, who, r.flips);
    if (!alive) return null;
    s = r.state; scoreBar();
    if (r.passed) {
      const mine = r.passed === me;
      ctx.toast(mine ? "تو حرکتی نداری؛ نوبت حریفه" : `${opp.name} حرکتی نداشت و پاس داد`);
    }
    return r;
  }

  board.addEventListener("click", (e) => {
    if (!awaiting || over) return;
    const c = e.target.closest(".rvc"); if (!c) return;
    const sq = +c.dataset.sq;
    if (legal.some((m) => m.sq === sq)) { const r = awaiting; awaiting = null; r(sq); }
    else if (!s.b[sq]) { sfx.tap(); hint.textContent = "اینجا نمی‌تونی بذاری؛ فقط نقطه‌های روشن مجازن"; }
  });

  async function end() {
    over = true; bar.turn(-1); clearHints();
    const [b, w] = R.score(s), mine = me === 1 ? b : w, theirs = me === 1 ? w : b;
    const out = mine > theirs ? "win" : mine < theirs ? "loss" : "draw";
    hint.textContent = `نتیجه نهایی: ${fa(mine)} - ${fa(theirs)}`;
    if (out === "win") { sfx.win(); confetti(); } else if (out === "loss") sfx.lose();
    await sleep(1100);
    if (alive) ctx.finish(out);
  }

  async function loop() {
    for (let i = 0; i < 64; i++) if (s.b[i]) addDisc(i, s.b[i], false);
    scoreBar();
    while (alive && !over) {
      legal = R.legalMoves(s);
      if (!legal.length) return end();
      const mine = s.turn === me;
      bar.turn(mine ? 0 : 1);
      let r;
      if (mine) {
        hint.textContent = `نوبت توئه؛ ${fa(legal.length)} خانه مجاز (نقطه‌های روشن)`;
        const sq = await new Promise((res) => { awaiting = res; showHints(); });
        if (!alive || sq === null) return;
        if (online) ctx.net.send({ t: "move", sq });
        r = await commit(sq);
      } else if (online) {
        hint.textContent = `منتظر حرکت ${opp.name}…`;
        const msg = await ctx.net.next();
        if (!alive || !msg) return;
        if (msg.t === "resign") { over = true; bar.turn(-1); sfx.win(); confetti(); await sleep(700); return alive && ctx.finish("win"); }
        if (msg.t !== "move" || !legal.some((m) => m.sq === msg.sq)) { if (msg.t === "move") ctx.toast("حرکت نامعتبر از حریف"); continue; }
        r = await commit(msg.sq);
      } else {
        hint.textContent = `${opp.name} داره فکر می‌کنه…`;
        await sleep(550 + rnd() * 300); if (!alive) return;
        r = await commit(R.botMove(s, s.turn, ctx.level, rnd).sq);
      }
      if (!alive) return;
      if (r?.over) return end();
    }
  }
  loop();
  return () => { alive = false; const r = awaiting; awaiting = null; r?.(null); };
}
