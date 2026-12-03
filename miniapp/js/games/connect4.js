import * as C from "../logic/connect4.js";
import { sfx, sleep, confetti } from "../core/fx.js";
import { LEVELS, el, playersBar, shell } from "./common.js";

export function mount(host, ctx) {
  const lv = LEVELS[ctx.level];
  const sh = shell(host, "چهار در ردیف");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const bar = playersBar([{ color: "#ff3d5a", name: "تو", icon: "😎" }, { color: "#ffc61a", name: lv.bot, icon: lv.emoji }]);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const b = C.newBoard();
  let turn = Math.random() < 0.5 ? 1 : 2, busy = false, alive = true;
  const grid = el(`<div class="c4"></div>`);
  const cols = [], slots = [];
  for (let c = 0; c < C.COLS; c++) {
    const col = el(`<div class="col" role="button" aria-label="ستون ${c + 1}"></div>`);
    for (let r = 0; r < C.ROWS; r++) { const sl = el(`<div class="slot"></div>`); col.appendChild(sl); slots[r * C.COLS + c] = sl; }
    col.onclick = () => human(c);
    grid.appendChild(col); cols.push(col);
  }
  sh.stage.append(el(`<div class="gboard"></div>`), hint);
  sh.stage.firstElementChild.appendChild(grid);

  async function place(col, who) {
    const r = C.drop(b, col, who);
    const d = el(`<div class="disc ${who === 1 ? "r" : "y"}" style="--from:${-(r + 1) * 112}%"></div>`);
    slots[r * C.COLS + col].appendChild(d);
    sfx.drop(); await sleep(520); sfx.land();
    return d;
  }
  async function after(who) {
    const w = C.winLine(b);
    if (w) {
      w.cells.forEach((i) => slots[i].firstElementChild.classList.add("win"));
      busy = true; bar.turn(-1);
      w.who === 1 ? (sfx.win(), confetti()) : sfx.lose();
      await sleep(900);
      if (alive) ctx.finish(w.who === 1 ? "win" : "loss");
      return true;
    }
    if (C.isFull(b)) { busy = true; await sleep(400); if (alive) ctx.finish("draw"); return true; }
    return false;
  }
  async function human(c) {
    if (busy || turn !== 1 || b[c]) return;
    busy = true;
    await place(c, 1); if (!alive) return;
    if (await after(1)) return;
    turn = 2; await bot();
  }
  async function bot() {
    bar.turn(1); hint.textContent = `${lv.bot} داره فکر می‌کنه…`; busy = true;
    await sleep(500);
    const m = C.botMove(b, 2, ctx.level);
    await place(m, 2); if (!alive) return;
    if (await after(2)) return;
    turn = 1; busy = false; bar.turn(0); hint.textContent = "نوبت توئه، ستون رو انتخاب کن";
  }
  if (turn === 2) bot(); else { bar.turn(0); hint.textContent = "تو شروع می‌کنی، ستون رو انتخاب کن"; }
  return () => { alive = false; };
}
