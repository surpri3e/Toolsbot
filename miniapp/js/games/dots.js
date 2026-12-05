import * as D from "../logic/dots.js";
const D_N = D.N;
import { sfx, sleep, confetti } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const NS = "http://www.w3.org/2000/svg";
const O = 10, S = 80 / D_N;
const COL = ["", "#4de1ff", "#ff5fa2"];
const mk = (tag, a, p) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); p?.appendChild(n); return n; };

export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx), me = online ? ctx.net.seat : 1;
  const sh = shell(host, "نقطه‌جعبه");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => (online ? ctx.exit() : ctx.restart());
  const bar = playersBar([1, 2].map((q) => ({ color: COL[q], name: q === me ? "تو" : opp.name, icon: q === me ? (ctx.meIcon || "😎") : opp.icon })));
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);
  const s = D.newState();
  let turn = online ? 1 : Math.random() < 0.5 ? 1 : 2, busy = false, alive = true;
  const wrap = el(`<div class="gboard"></div>`);
  const svg = mk("svg", { viewBox: "0 0 100 100", class: "dotsvg" }, wrap);
  const boxLayer = mk("g", {}, svg), edgeLayer = mk("g", {}, svg), dotLayer = mk("g", {}, svg);
  const lines = [];
  for (let e = 0; e < D.EDGES; e++) {
    const { h, r, c } = D.edgeGeometry(e);
    const x1 = O + c * S, y1 = O + r * S, x2 = h ? x1 + S : x1, y2 = h ? y1 : y1 + S;
    const g = mk("g", { class: "edge free" }, edgeLayer);
    const vis = mk("line", { class: "vis", x1, y1, x2, y2, stroke: "rgba(255,255,255,.16)", "stroke-width": 2, "stroke-linecap": "round" }, g);
    lines[e] = { g, vis };
  }
  for (let r = 0; r <= D.N; r++) for (let c = 0; c <= D.N; c++) mk("circle", { cx: O + c * S, cy: O + r * S, r: 2, fill: "#fff" }, dotLayer);
  sh.stage.append(wrap, hint);

  // Drag from a dot toward a neighbour to draw the line (no taps, so a stray touch never draws anything).
  const preview = mk("line", { stroke: "#fff", "stroke-width": 3.4, "stroke-linecap": "round", "stroke-dasharray": "1 5", opacity: 0, "pointer-events": "none" }, svg);
  const dotAt = (x, y) => {
    let best = null, bd = 1e9;
    for (let r = 0; r <= D.N; r++) for (let c = 0; c <= D.N; c++) { const d = Math.hypot(O + c * S - x, O + r * S - y); if (d < bd) { bd = d; best = { r, c }; } }
    return bd < S * 0.45 ? best : null;
  };
  const pt = (ev) => { const m = svg.getScreenCTM().inverse(), q = svg.createSVGPoint(); q.x = ev.clientX; q.y = ev.clientY; const r = q.matrixTransform(m); return [r.x, r.y]; };
  let drag = null;
  const target = (x, y) => {
    const dx = x - (O + drag.c * S), dy = y - (O + drag.r * S);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < S * 0.3) return null;
    const { r, c } = drag;
    const e = Math.abs(dx) >= Math.abs(dy)
      ? (dx > 0 ? (c < D.N ? D.hId(r, c) : -1) : (c > 0 ? D.hId(r, c - 1) : -1))
      : (dy > 0 ? (r < D.N ? D.vId(r, c) : -1) : (r > 0 ? D.vId(r - 1, c) : -1));
    return e >= 0 && !s.edges[e] ? e : null;
  };
  const geo = (e) => { const { h, r, c } = D.edgeGeometry(e); const x1 = O + c * S, y1 = O + r * S; return h ? [x1, y1, x1 + S, y1] : [x1, y1, x1, y1 + S]; };
  svg.addEventListener("pointerdown", (ev) => {
    if (busy || turn !== me) return;
    const [x, y] = pt(ev), d = dotAt(x, y);
    if (!d) return;
    drag = d; svg.setPointerCapture(ev.pointerId); sfx.tap();
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const [x, y] = pt(ev), e = target(x, y);
    if (e === null) { preview.setAttribute("opacity", 0); return; }
    const [x1, y1, x2, y2] = geo(e);
    for (const [k, v] of [["x1", x1], ["y1", y1], ["x2", x2], ["y2", y2]]) preview.setAttribute(k, v);
    preview.setAttribute("stroke", COL[me]); preview.setAttribute("opacity", 0.9);
  });
  const end = (ev) => {
    if (!drag) return;
    const [x, y] = pt(ev), e = target(x, y);
    drag = null; preview.setAttribute("opacity", 0);
    if (e !== null && ev.type === "pointerup") human(e);
  };
  svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);

  function draw(e, who, boxes) {
    const l = lines[e]; l.g.classList.remove("free");
    l.vis.setAttribute("stroke", COL[who]); l.vis.setAttribute("stroke-width", 3.4);
    boxes.forEach((b) => {
      const r = Math.floor(b / D.N), c = b % D.N;
      const g = mk("g", { class: "box", style: `transform-origin:${O + c * S + S / 2}px ${O + r * S + S / 2}px` }, boxLayer);
      mk("rect", { x: O + c * S + 2.5, y: O + r * S + 2.5, width: S - 5, height: S - 5, rx: 4, fill: COL[who], opacity: 0.35 }, g);
      const t = mk("text", { x: O + c * S + S / 2, y: O + r * S + S / 2 + 3.5, "text-anchor": "middle", "font-size": 7.5, fill: "#fff", "font-weight": 800 }, g);
      t.textContent = who === me ? "ت" : "ر";
    });
    boxes.length ? sfx.home() : sfx.tap();
    const sc = D.score(s); bar.score(0, sc[0]); bar.score(1, sc[1]);
  }
  async function finishCheck() {
    if (!D.isOver(s)) return false;
    busy = true; bar.turn(-1);
    const [a, b] = D.score(s);
    const mineScore = me === 1 ? a : b, theirs = me === 1 ? b : a;
    mineScore > theirs ? (sfx.win(), confetti()) : mineScore < theirs && sfx.lose();
    await sleep(900); if (alive) ctx.finish(mineScore > theirs ? "win" : mineScore < theirs ? "loss" : "draw");
    return true;
  }
  async function human(e) {
    if (busy || turn !== me || s.edges[e]) return;
    const done = D.play(s, e, me); draw(e, me, done);
    if (online) ctx.net.send({ t: "move", e });
    if (await finishCheck()) return;
    if (done.length) { hint.textContent = "جعبه گرفتی! دوباره بازی کن"; return; }
    turn = 3 - me; await bot();
  }
  async function bot() {
    busy = true;
    const them = 3 - me;
    while (alive && turn === them) {
      bar.turn(them - 1); hint.textContent = `${opp.name} داره بازی می‌کنه…`;
      let e;
      if (online) {
        const msg = await ctx.net.next(); if (!msg || !alive) return;
        if (msg.t === "resign") return ctx.finish("win");
        e = msg.e;
      } else { await sleep(600); if (!alive) return; e = D.botMove(s, them, ctx.level); }
      const done = D.play(s, e, them); draw(e, them, done);
      if (await finishCheck()) return;
      if (!done.length) turn = me;
    }
    busy = false; bar.turn(me - 1); hint.textContent = "نوبت توئه؛ از یک نقطه انگشتت رو بکش";
  }
  bar.score(0, 0); bar.score(1, 0);
  if (turn !== me) bot(); else { bar.turn(me - 1); hint.textContent = "تو شروع می‌کنی؛ از یک نقطه انگشتت رو به نقطه کناری بکش"; }
  return () => { alive = false; };
}
