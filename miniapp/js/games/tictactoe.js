import * as T from "../logic/tictactoe.js";
import { sfx, sleep, confetti } from "../core/fx.js";
import { LEVELS, el, playersBar, shell } from "./common.js";

const X = `<svg class="mark" viewBox="0 0 100 100"><path d="M24 24 76 76M76 24 24 76" fill="none" stroke="#4de1ff" stroke-width="12" stroke-linecap="round"/></svg>`;
const O = `<svg class="mark" viewBox="0 0 100 100"><circle cx="50" cy="50" r="27" fill="none" stroke="#ffd36b" stroke-width="12" stroke-linecap="round"/></svg>`;

export function mount(host, ctx) {
  const lv = LEVELS[ctx.level];
  const sh = shell(host, "دوز");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const bar = playersBar([{ color: "#4de1ff", name: "تو (ضربدر)", icon: "😎" }, { color: "#ffd36b", name: `${lv.bot} (دایره)`, icon: lv.emoji }]);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const b = T.newBoard();
  let busy = false, alive = true, turn = Math.random() < 0.5 ? 1 : 2;
  const grid = el(`<div class="ttt"></div>`);
  const cells = b.map((_, i) => { const c = el(`<button class="cell" aria-label="خانه ${i + 1}"></button>`); c.onclick = () => human(i); grid.appendChild(c); return c; });
  sh.stage.append(grid, hint);

  const put = (i, who) => { b[i] = who; cells[i].innerHTML = who === 1 ? X : O; sfx.tap(); };
  async function end() {
    const w = T.winner(b);
    if (w) {
      w.line.forEach((i) => cells[i].classList.add("win")); busy = true; bar.turn(-1);
      w.who === 1 ? (sfx.win(), confetti()) : sfx.lose();
      await sleep(1000); if (alive) ctx.finish(w.who === 1 ? "win" : "loss"); return true;
    }
    if (T.isFull(b)) { busy = true; await sleep(500); if (alive) ctx.finish("draw"); return true; }
    return false;
  }
  async function human(i) {
    if (busy || b[i] || turn !== 1) return;
    busy = true; put(i, 1);
    if (await end()) return;
    turn = 2; await bot();
  }
  async function bot() {
    bar.turn(1); busy = true; hint.textContent = `${lv.bot} داره فکر می‌کنه…`;
    await sleep(550); if (!alive) return;
    put(T.botMove(b, 2, ctx.level), 2);
    if (await end()) return;
    turn = 1; busy = false; bar.turn(0); hint.textContent = "نوبت توئه";
  }
  if (turn === 2) bot(); else { bar.turn(0); hint.textContent = "تو شروع می‌کنی"; }
  return () => { alive = false; };
}
