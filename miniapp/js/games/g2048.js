import * as G from "../logic/g2048.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, shell } from "./common.js";

const COLORS = { 2: ["#eee4da", "#776e65"], 4: ["#ede0c8", "#776e65"], 8: ["#f2b179", "#fff"], 16: ["#f59563", "#fff"], 32: ["#f67c5f", "#fff"], 64: ["#f65e3b", "#fff"], 128: ["#edcf72", "#fff"], 256: ["#edcc61", "#fff"], 512: ["#edc850", "#fff"], 1024: ["#edc53f", "#fff"], 2048: ["#ffd36b", "#fff"] };
const bestKey = "rg_best2048";
const getBest = () => { try { return +localStorage.getItem(bestKey) || 0; } catch { return 0; } };

export function mount(host, ctx) {
  let alive = true, over = false, busy = false, score = 0, best = getBest(), g = G.emptyGrid();
  const sh = shell(host, "۲۰۴۸");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const head = el(`<div class="g48-head"><div class="glass"><small>امتیاز</small><b id="sc">۰</b></div><div class="glass"><small>رکورد</small><b id="bs">${fa(best)}</b></div></div>`);
  sh.stage.before(head);
  const board = el(`<div class="g48-board"></div>`);
  for (let i = 0; i < 16; i++) board.appendChild(el(`<i class="g48-cell"></i>`));
  const hint = el(`<div class="hint">انگشتت رو روی صفحه بکش تا مهره‌ها حرکت کنن</div>`);
  const endBtn = el(`<button class="btn ghost" style="padding:8px 20px;font-size:13px">پایان بازی و گرفتن جایزه</button>`);
  sh.stage.append(board, hint, endBtn);
  const nodes = new Map();
  const put = (n, r, c) => { n.style.transform = `translate(${c * 110.93}%,${r * 110.93}%)`; };
  function tileEl(t, r, c, cls = "") {
    const [bg, fg] = COLORS[t.v] || ["#ffd36b", "#fff"];
    const n = el(`<div class="g48-t ${cls}"><b style="background:${bg};color:${fg};font-size:${t.v >= 1024 ? 22 : t.v >= 128 ? 26 : 32}px">${fa(t.v)}</b></div>`);
    put(n, r, c); board.appendChild(n); nodes.set(t.id, n); return n;
  }
  function spawn() { const a = G.addRandom(g); if (a) tileEl(a.tile, a.r, a.c, "new"); }
  const refresh = () => { document.getElementById("sc") && (head.querySelector("#sc").textContent = fa(score)); if (score > best) { best = score; head.querySelector("#bs").textContent = fa(best); try { localStorage.setItem(bestKey, best); } catch {} } };
  spawn(); spawn();

  async function go(dir) {
    if (busy || over) return;
    const r = G.slide(g, dir);
    if (!r.moved) { sfx.tap(); return; }
    busy = true;
    r.moves.forEach((m) => { const n = nodes.get(m.id); n && put(n, m.r, m.c); });
    g = r.grid; score += r.gained; refresh(); sfx.step();
    await sleep(130); if (!alive) return;
    r.moves.filter((m) => m.into).forEach((m) => { nodes.get(m.id)?.remove(); nodes.delete(m.id); });
    r.merged.forEach((m) => { tileEl(m.tile, m.r, m.c, "merge"); });
    if (r.merged.length) sfx.home();
    spawn();
    busy = false;
    if (G.maxTile(g) >= 2048 && !over) { hint.textContent = "۲۰۴۸ شد! 🎉 ادامه بده یا بازی رو تموم کن"; confetti(); }
    if (!G.canMove(g)) end();
  }
  function end() {
    if (over) return; over = true;
    const mx = G.maxTile(g), win = mx >= 256;
    win ? (sfx.win(), confetti()) : sfx.lose();
    hint.textContent = `بازی تموم شد؛ بزرگ‌ترین مهره ${fa(mx)}`;
    setTimeout(() => alive && ctx.finish(win ? "win" : "loss", { reward: Math.min(120, Math.floor(score / 60)) }), 900);
  }
  endBtn.onclick = () => end();

  let sx = 0, sy = 0, down = false;
  board.addEventListener("pointerdown", (e) => { down = true; sx = e.clientX; sy = e.clientY; });
  const up = (e) => {
    if (!down) return; down = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    go(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 2) : dy < 0 ? 1 : 3);
  };
  board.addEventListener("pointerup", up); board.addEventListener("pointercancel", () => { down = false; });
  const key = (e) => { const d = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3 }[e.key]; if (d !== undefined) { e.preventDefault(); go(d); } };
  window.addEventListener("keydown", key);
  return () => { alive = false; window.removeEventListener("keydown", key); };
}
