import * as L from "../logic/ludo.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const NS = "http://www.w3.org/2000/svg";
const COLORS = ["#3b82f6", "#f5b301", "#ef4444", "#22c55e"];
const LIGHT = ["#9cc4ff", "#ffe28a", "#ff9c9c", "#8ff0ad"];
const NAMES = ["آبی", "زرد", "قرمز", "سبز"];
const C = ([c, r]) => [(c + 0.5) * 10, (r + 0.5) * 10];
const svg = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  parent?.appendChild(n);
  return n;
};
const STAR = "M0-3.6 1-1.1 3.6-1 1.6.6 2.2 3.3 0 1.8-2.2 3.3-1.6.6-3.6-1-1-1.1Z";
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const ROT = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };

export function mount(host, ctx) {
  const online = !!ctx.net;
  const four = !online && ctx.mode === 4;
  const colors = four ? [0, 1, 2, 3] : [1, 3];
  const human = 3;
  const rnd = Math.random;
  const g = L.newGame(colors, human, rnd);
  if (online) g.turn = ctx.net.seat === 1 ? colors.indexOf(human) : colors.indexOf(1); // seat 1 starts; each side sees itself as green
  let alive = true, captures = 0, resolveRoll = null, resolvePick = null, canPick = new Set();
  const disp = {};
  const sh = shell(host, four ? "منچ ۴ نفره" : "منچ ۲ نفره");
  sh.back.onclick = () => ctx.exit();
  sh.again.onclick = () => ctx.restart();

  const lv = oppOf(ctx);
  const bar = playersBar(colors.map((c) => ({ color: COLORS[c], name: c === human ? "تو" : four ? `ربات ${NAMES[c]}` : lv.name, icon: c === human ? (ctx.meIcon || "😎") : lv.icon })));
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);

  // ---- board
  const wrap = el(`<div class="lboard"></div>`);
  const s = svg("svg", { viewBox: "0 0 150 150" }, wrap);
  const defs = svg("defs", {}, s);
  COLORS.forEach((col, i) => {
    const rg = svg("radialGradient", { id: `tg${i}`, cx: "35%", cy: "30%", r: "75%" }, defs);
    svg("stop", { offset: "0", "stop-color": LIGHT[i] }, rg); svg("stop", { offset: ".55", "stop-color": col }, rg);
    svg("stop", { offset: "1", "stop-color": "#000", "stop-opacity": ".55" }, rg);
    const lg = svg("linearGradient", { id: `yg${i}`, x1: "0", y1: "0", x2: "1", y2: "1" }, defs);
    svg("stop", { offset: "0", "stop-color": LIGHT[i] }, lg); svg("stop", { offset: "1", "stop-color": col }, lg);
  });
  const sg = svg("radialGradient", { id: "sheen", cx: "30%", cy: "20%", r: "90%" }, defs);
  svg("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".35" }, sg); svg("stop", { offset: "1", "stop-color": "#fff", "stop-opacity": "0" }, sg);
  const flt = svg("filter", { id: "soft", x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs);
  svg("feDropShadow", { dx: "0", dy: "1.2", stdDeviation: "1", "flood-color": "#000", "flood-opacity": ".55" }, flt);

  svg("rect", { width: 150, height: 150, rx: 6, fill: "var(--board)" }, s);
  // yards
  const quad = [[0, 0], [90, 0], [90, 90], [0, 90]];
  colors.concat([0, 1, 2, 3].filter((c) => !colors.includes(c))).forEach((c) => {
    const [qx, qy] = quad[c], live = colors.includes(c);
    svg("rect", { x: qx + 1, y: qy + 1, width: 58, height: 58, rx: 8, fill: `url(#yg${c})`, opacity: live ? 1 : 0.28 }, s);
    svg("rect", { x: qx + 9, y: qy + 9, width: 42, height: 42, rx: 9, fill: "rgba(10,6,40,.35)" }, s);
    if (live) L.YARDS[c].forEach((p) => { const [x, y] = C(p); svg("circle", { cx: x, cy: y, r: 6.2, fill: "rgba(0,0,0,.28)", stroke: "rgba(255,255,255,.55)", "stroke-width": 0.8 }, s); });
  });
  // track
  const cell = (cx, cy, fill, op = 1) => svg("rect", { x: cx * 10 + 0.7, y: cy * 10 + 0.7, width: 8.6, height: 8.6, rx: 2.2, fill, opacity: op }, s);
  L.TRACK.forEach(([cx, cy], gi) => {
    const si = L.START.indexOf(gi);
    cell(cx, cy, si >= 0 ? `url(#yg${si})` : "rgba(255,255,255,.88)");
    if (si < 0 && L.SAFE.has(gi)) svg("path", { d: STAR, transform: `translate(${cx * 10 + 5} ${cy * 10 + 5.2}) scale(1.05)`, fill: "#b9a8ff" }, s);
    if (si >= 0) svg("path", { d: STAR, transform: `translate(${cx * 10 + 5} ${cy * 10 + 5.2}) scale(1.1)`, fill: "rgba(255,255,255,.9)" }, s);
  });
  L.LANES.forEach((lane, c) => lane.forEach(([cx, cy]) => cell(cx, cy, `url(#yg${c})`, colors.includes(c) ? 0.95 : 0.3)));
  // centre pinwheel
  [[[60, 60], [60, 90], [75, 75], 0], [[60, 60], [90, 60], [75, 75], 1], [[90, 60], [90, 90], [75, 75], 2], [[60, 90], [90, 90], [75, 75], 3]].forEach(([a, b, c, i]) =>
    svg("polygon", { points: [a, b, c].map((p) => p.join(",")).join(" "), fill: `url(#yg${i})`, stroke: "rgba(0,0,0,.25)", "stroke-width": 0.5 }, s));
  svg("rect", { width: 150, height: 150, rx: 6, fill: "url(#sheen)", "pointer-events": "none" }, s);

  // tokens
  const toks = {};
  const tokLayer = svg("g", {}, s);
  for (const c of colors) for (let i = 0; i < 4; i++) {
    const t = svg("g", { class: "tok" }, tokLayer);
    svg("ellipse", { cx: 0, cy: 3.4, rx: 4, ry: 1.6, fill: "rgba(0,0,0,.4)" }, t);
    svg("circle", { class: "halo", r: 5.6, fill: "none", stroke: "#fff", "stroke-width": 1.2, "stroke-dasharray": "2 1.6" }, t);
    const b = svg("g", { class: "body", filter: "url(#soft)" }, t);
    svg("circle", { r: 4.4, fill: `url(#tg${c})`, stroke: "rgba(255,255,255,.75)", "stroke-width": 0.7 }, b);
    svg("circle", { r: 2.2, fill: "none", stroke: "rgba(255,255,255,.45)", "stroke-width": 0.6 }, b);
    svg("ellipse", { cx: -1.3, cy: -1.7, rx: 1.4, ry: 0.8, fill: "#fff", opacity: 0.85 }, b);
    t.addEventListener("click", () => { if (c === human && canPick.has(i) && resolvePick) { const r = resolvePick; resolvePick = null; r(i); } });
    toks[`${c}-${i}`] = t;
  }
  function layout() {
    const stack = {};
    for (const c of colors) g.pos[c].forEach((_, i) => {
      const p = disp[`${c}-${i}`] ?? g.pos[c][i];
      const [x, y] = C(L.cellOf(c, p, i));
      (stack[`${x},${y}`] ||= []).push({ c, i, x, y });
    });
    for (const k in stack) {
      const list = stack[k], n = list.length;
      list.forEach((o, j) => {
        const sp = n === 1 ? [0, 0] : n === 2 ? [[-2.4, 0], [2.4, 0]][j] : [[-2.4, -2.2], [2.4, -2.2], [-2.4, 2.4], [2.4, 2.4]][j % 4];
        toks[`${o.c}-${o.i}`].style.transform = `translate(${o.x + sp[0]}px,${o.y + sp[1]}px) scale(${n > 1 ? 0.82 : 1})`;
      });
    }
    for (const c of colors) g.pos[c].forEach((_, i) => toks[`${c}-${i}`].classList.toggle("can", c === human && canPick.has(i)));
  }

  // dice
  const cube = el(`<div class="cube"></div>`);
  for (let v = 1; v <= 6; v++) {
    const f = el(`<div class="face f${v}"></div>`);
    for (let k = 1; k <= 9; k++) f.appendChild(el(`<s class="${PIPS[v].includes(k) ? "p" : ""}"></s>`));
    cube.appendChild(f);
  }
  const scene = el(`<div class="scene"></div>`); scene.appendChild(cube);
  const rollBtn = el(`<button class="btn rollbtn">🎲 تاس بنداز</button>`);
  const dicebar = el(`<div class="dicebar"></div>`); dicebar.append(scene, rollBtn);
  let rx = 0, ry = 0;
  async function showDice(v) {
    sfx.roll();
    const [x, y] = ROT[v];
    rx = Math.ceil(rx / 360) * 360 + 720 + x; ry = Math.ceil(ry / 360) * 360 + 720 + y;
    cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    await sleep(950);
    sfx.land();
  }
  cube.style.transform = "rotateX(-25deg) rotateY(30deg)";
  rollBtn.onclick = () => { if (resolveRoll) { const r = resolveRoll; resolveRoll = null; r(); } };
  scene.onclick = rollBtn.onclick;

  sh.stage.append(wrap, hint, dicebar);
  layout();

  const say = (t) => { hint.textContent = t; };
  async function animate(color, idx, roll) {
    const before = g.colors.map((c) => g.pos[c].slice());
    const res = L.applyMove(g, color, idx, roll);
    const key = `${color}-${idx}`;
    res.captured.forEach((o) => { disp[`${o.color}-${o.idx}`] = before[g.colors.indexOf(o.color)][o.idx]; });
    disp[key] = res.from; layout();
    for (const p of res.path) {
      if (!alive) return res;
      disp[key] = p; layout(); sfx.step();
      toks[key].classList.add("hop"); setTimeout(() => toks[key]?.classList.remove("hop"), 220);
      await sleep(190);
    }
    delete disp[key];
    if (res.captured.length) { sfx.capture(); await sleep(260); res.captured.forEach((o) => delete disp[`${o.color}-${o.idx}`]); if (color === human) { captures += res.captured.length; ctx.event("capture"); } }
    layout();
    if (res.finished) { sfx.home(); }
    return res;
  }

  async function loop() {
    while (alive && !g.winner) {
      const color = g.colors[g.turn], mine = color === human;
      bar.turn(g.turn);
      let roll;
      if (mine) {
        say("نوبت توئه! تاس رو بنداز"); rollBtn.disabled = false; rollBtn.classList.add("pulse");
        await new Promise((r) => { resolveRoll = r; });
        rollBtn.disabled = true; rollBtn.classList.remove("pulse");
      } else { say(`${online ? lv.name : NAMES[color]} ${online ? "داره بازی می‌کنه…" : "داره فکر می‌کنه…"}`); rollBtn.disabled = true; await sleep(700); }
      if (!alive) return;
      if (online) {
        if (mine) roll = await ctx.net.roll(L.sixChance(g, color) > 0.3 ? "yard" : "ludo");
        else { const m = await ctx.net.next(); if (!m || !alive) return; if (m.t === "resign") return ctx.finish("win"); roll = m.v; }
        if (!roll) return;
      } else roll = L.rollDie(rnd, L.sixChance(g, color));
      await showDice(roll);
      if (!alive) return;
      const moves = L.legalMoves(g, color, roll);
      let extra = false;
      if (!moves.length) { say(mine ? "حرکتی نداری 😅" : "حرکتی نداشت"); await sleep(800); }
      else {
        let idx;
        if (mine && moves.length > 1) {
          say("یه مهره رو انتخاب کن"); canPick = new Set(moves); layout();
          idx = await new Promise((r) => { resolvePick = r; });
          canPick = new Set(); layout();
        } else if (online && !mine) {
          const m = await ctx.net.next(); if (!m || !alive) return; if (m.t === "resign") return ctx.finish("win");
          idx = m.idx;
        } else { await sleep(mine ? 380 : 450); idx = mine ? moves[0] : L.botMove(g, color, roll, ctx.level, rnd); }
        if (online && mine) ctx.net.send({ t: "move", idx });
        if (!alive) return;
        const res = await animate(color, idx, roll);
        extra = res.extra;
        if (extra && !g.winner) say(mine ? "امتیاز حرکت دوباره! 🔁" : "حریف دوباره می‌اندازد");
      }
      L.nextTurn(g, extra);
      await sleep(250);
    }
    if (!alive) return;
    const won = g.winner === human;
    bar.turn(-1);
    won ? (sfx.win(), confetti()) : sfx.lose();
    ctx.finish(won ? "win" : "loss", { reward: captures * 6 });
  }
  loop();
  return () => { alive = false; resolveRoll?.(); resolvePick?.(); };
}
