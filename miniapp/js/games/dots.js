import * as D from "../logic/dots.js";
import { sfx, sleep, confetti } from "../core/fx.js";
import { LEVELS, el, playersBar, shell } from "./common.js";

const NS = "http://www.w3.org/2000/svg";
const S = 20, O = 10;
const COL = ["", "#4de1ff", "#ff5fa2"];
const mk = (tag, a, p) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); p?.appendChild(n); return n; };

export function mount(host, ctx) {
  const lv = LEVELS[ctx.level];
  const sh = shell(host, "نقطه‌جعبه");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const bar = playersBar([{ color: COL[1], name: "تو", icon: "😎" }, { color: COL[2], name: lv.bot, icon: lv.emoji }]);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const s = D.newState();
  let turn = Math.random() < 0.5 ? 1 : 2, busy = false, alive = true;
  const wrap = el(`<div class="gboard"></div>`);
  const svg = mk("svg", { viewBox: "0 0 100 100", class: "dotsvg" }, wrap);
  const boxLayer = mk("g", {}, svg), edgeLayer = mk("g", {}, svg), dotLayer = mk("g", {}, svg);
  const lines = [];
  for (let e = 0; e < D.EDGES; e++) {
    const { h, r, c } = D.edgeGeometry(e);
    const x1 = O + c * S, y1 = O + r * S, x2 = h ? x1 + S : x1, y2 = h ? y1 : y1 + S;
    const g = mk("g", { class: "edge free" }, edgeLayer);
    const vis = mk("line", { class: "vis", x1, y1, x2, y2, stroke: "rgba(255,255,255,.16)", "stroke-width": 2, "stroke-linecap": "round" }, g);
    mk("line", { x1, y1, x2, y2, stroke: "transparent", "stroke-width": 11 }, g);
    g.addEventListener("click", () => human(e));
    lines[e] = { g, vis };
  }
  for (let r = 0; r <= D.N; r++) for (let c = 0; c <= D.N; c++) mk("circle", { cx: O + c * S, cy: O + r * S, r: 2.3, fill: "#fff" }, dotLayer);
  sh.stage.append(wrap, hint);

  function draw(e, who, boxes) {
    const l = lines[e]; l.g.classList.remove("free");
    l.vis.setAttribute("stroke", COL[who]); l.vis.setAttribute("stroke-width", 3.4);
    boxes.forEach((b) => {
      const r = Math.floor(b / D.N), c = b % D.N;
      const g = mk("g", { class: "box", style: `transform-origin:${O + c * S + S / 2}px ${O + r * S + S / 2}px` }, boxLayer);
      mk("rect", { x: O + c * S + 2.5, y: O + r * S + 2.5, width: S - 5, height: S - 5, rx: 4, fill: COL[who], opacity: 0.35 }, g);
      const t = mk("text", { x: O + c * S + S / 2, y: O + r * S + S / 2 + 3.5, "text-anchor": "middle", "font-size": 9, fill: "#fff", "font-weight": 800 }, g);
      t.textContent = who === 1 ? "ت" : "ر";
    });
    boxes.length ? sfx.home() : sfx.tap();
    const sc = D.score(s); bar.score(0, sc[0]); bar.score(1, sc[1]);
  }
  async function finishCheck() {
    if (!D.isOver(s)) return false;
    busy = true; bar.turn(-1);
    const [a, b] = D.score(s);
    a > b ? (sfx.win(), confetti()) : a < b && sfx.lose();
    await sleep(900); if (alive) ctx.finish(a > b ? "win" : a < b ? "loss" : "draw");
    return true;
  }
  async function human(e) {
    if (busy || turn !== 1 || s.edges[e]) return;
    const done = D.play(s, e, 1); draw(e, 1, done);
    if (await finishCheck()) return;
    if (done.length) { hint.textContent = "جعبه گرفتی! دوباره بازی کن"; return; }
    turn = 2; await bot();
  }
  async function bot() {
    busy = true;
    while (alive && turn === 2) {
      bar.turn(1); hint.textContent = `${lv.bot} داره بازی می‌کنه…`;
      await sleep(600); if (!alive) return;
      const e = D.botMove(s, 2, ctx.level);
      const done = D.play(s, e, 2); draw(e, 2, done);
      if (await finishCheck()) return;
      if (!done.length) turn = 1;
    }
    busy = false; bar.turn(0); hint.textContent = "نوبت توئه، یک خط بکش";
  }
  bar.score(0, 0); bar.score(1, 0);
  if (turn === 2) bot(); else { bar.turn(0); hint.textContent = "تو شروع می‌کنی، یک خط بکش"; }
  return () => { alive = false; };
}
