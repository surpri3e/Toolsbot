import * as T from "../logic/tictactoe.js";
import { sfx, sleep, confetti } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const X = `<svg class="mark" viewBox="0 0 100 100"><path d="M24 24 76 76M76 24 24 76" fill="none" stroke="#4de1ff" stroke-width="12" stroke-linecap="round"/></svg>`;
const O = `<svg class="mark" viewBox="0 0 100 100"><circle cx="50" cy="50" r="27" fill="none" stroke="#ffd36b" stroke-width="12" stroke-linecap="round"/></svg>`;

// X always moves first. The user picks X or O (or random); online, seat 1 is X.
export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx);
  const me = online ? ctx.net.seat : ctx.side === "o" ? 2 : ctx.side === "random" ? (Math.random() < 0.5 ? 1 : 2) : 1;
  const sh = shell(host, "دوز");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => (online ? ctx.exit() : ctx.restart());
  const colors = ["#4de1ff", "#ffd36b"], sym = ["ضربدر", "دایره"];
  const bar = playersBar([1, 2].map((s) => ({ color: colors[s - 1], name: s === me ? `تو (${sym[s - 1]})` : `${opp.name} (${sym[s - 1]})`, icon: s === me ? "😎" : opp.icon })));
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const b = T.newBoard();
  let busy = false, alive = true, turn = 1;
  const grid = el(`<div class="ttt big"></div>`);
  const cells = b.map((_, i) => { const c = el(`<button class="cell" aria-label="خانه ${i + 1}"></button>`); c.onclick = () => mine(i); grid.appendChild(c); return c; });
  sh.stage.append(grid, hint);

  const put = (i, who) => { b[i] = who; cells[i].innerHTML = who === 1 ? X : O; sfx.tap(); };
  async function end() {
    const w = T.winner(b);
    if (w) {
      w.line.forEach((i) => cells[i].classList.add("win")); busy = true; bar.turn(-1);
      w.who === me ? (sfx.win(), confetti()) : sfx.lose();
      await sleep(1000); if (alive) ctx.finish(w.who === me ? "win" : "loss"); return true;
    }
    if (T.isFull(b)) { busy = true; await sleep(500); if (alive) ctx.finish("draw"); return true; }
    return false;
  }
  async function mine(i) {
    if (busy || b[i] || turn !== me) return;
    busy = true; put(i, me);
    if (online) ctx.net.send({ t: "move", i });
    if (await end()) return;
    turn = 3 - me; await theirs();
  }
  async function theirs() {
    bar.turn(2 - me); busy = true; hint.textContent = `${opp.name} ${online ? "داره بازی می‌کنه…" : "داره فکر می‌کنه…"}`;
    let m;
    if (online) {
      const msg = await ctx.net.next(); if (!msg || !alive) return;
      if (msg.t === "resign") return ctx.finish("win");
      m = msg.i;
    } else { await sleep(550); if (!alive) return; m = T.botMove(b, 3 - me, ctx.level); }
    put(m, 3 - me);
    if (await end()) return;
    turn = me; busy = false; bar.turn(me - 1); hint.textContent = "نوبت توئه";
  }
  if (me === 2) theirs(); else { bar.turn(0); hint.textContent = "تو شروع می‌کنی"; }
  return () => { alive = false; };
}
