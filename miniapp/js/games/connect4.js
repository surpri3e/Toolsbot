import * as C from "../logic/connect4.js";
import { sfx, sleep, confetti } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx), me = online ? ctx.net.seat : 1;
  const sh = shell(host, "چهار در ردیف");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => (online ? ctx.exit() : ctx.restart());
  const col = (who) => (who === 1 ? "#ff3d5a" : "#ffc61a");
  const bar = playersBar([1, 2].map((s) => ({ color: col(s), name: s === me ? "تو" : opp.name, icon: s === me ? (ctx.meIcon || "😎") : opp.icon })));
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const b = C.newBoard();
  let turn = online ? 1 : Math.random() < 0.5 ? 1 : 2, busy = false, alive = true;
  const grid = el(`<div class="c4"></div>`), slots = [];
  for (let c = 0; c < C.COLS; c++) {
    const colEl = el(`<div class="col" role="button" aria-label="ستون ${c + 1}"></div>`);
    for (let r = 0; r < C.ROWS; r++) { const sl = el(`<div class="slot"></div>`); colEl.appendChild(sl); slots[r * C.COLS + c] = sl; }
    colEl.onclick = () => mine(c);
    grid.appendChild(colEl);
  }
  const frame = el(`<div class="gboard"></div>`); frame.appendChild(grid);
  sh.stage.append(frame, hint);

  async function place(c, who) {
    const r = C.drop(b, c, who);
    slots[r * C.COLS + c].appendChild(el(`<div class="disc ${who === 1 ? "r" : "y"}" style="--from:${-(r + 1) * 112}%"></div>`));
    sfx.drop(); await sleep(520); sfx.land();
  }
  async function after() {
    const w = C.winLine(b);
    if (w) {
      w.cells.forEach((i) => slots[i].firstElementChild.classList.add("win"));
      busy = true; bar.turn(-1); w.who === me ? (sfx.win(), confetti()) : sfx.lose();
      await sleep(900); if (alive) ctx.finish(w.who === me ? "win" : "loss"); return true;
    }
    if (C.isFull(b)) { busy = true; await sleep(400); if (alive) ctx.finish("draw"); return true; }
    return false;
  }
  async function mine(c) {
    if (busy || turn !== me || b[c]) return;
    busy = true;
    if (online) ctx.net.send({ t: "move", c });
    await place(c, me); if (!alive) return;
    if (await after()) return;
    turn = 3 - me; await theirs();
  }
  async function theirs() {
    bar.turn(me === 1 ? 1 : 0); busy = true; hint.textContent = `${opp.name} ${online ? "داره بازی می‌کنه…" : "داره فکر می‌کنه…"}`;
    let m;
    if (online) {
      const msg = await ctx.net.next(); if (!msg || !alive) return;
      if (msg.t === "resign") { busy = true; return ctx.finish("win"); }
      m = msg.c;
    } else { await sleep(500); m = C.botMove(b, 3 - me, ctx.level); }
    await place(m, 3 - me); if (!alive) return;
    if (await after()) return;
    turn = me; busy = false; bar.turn(me - 1); hint.textContent = "نوبت توئه، ستون رو انتخاب کن";
  }
  if (turn !== me) theirs(); else { bar.turn(me - 1); hint.textContent = "تو شروع می‌کنی، ستون رو انتخاب کن"; }
  return () => { alive = false; };
}
