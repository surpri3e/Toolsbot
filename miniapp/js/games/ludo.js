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
    svg("stop", { offset: "0", "stop-color": LIGHT[i] }, rg); svg("stop", { offset: ".6", "stop-color": col }, rg);
    svg("stop", { offset: "1", "stop-color": "#000", "stop-opacity": ".28" }, rg);
    const lg = svg("linearGradient", { id: `yg${i}`, x1: "0", y1: "0", x2: "1", y2: "1" }, defs);
    svg("stop", { offset: "0", "stop-color": LIGHT[i] }, lg); svg("stop", { offset: "1", "stop-color": col }, lg);
  });
  const sg = svg("radialGradient", { id: "sheen", cx: "30%", cy: "20%", r: "90%" }, defs);
  svg("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".35" }, sg); svg("stop", { offset: "1", "stop-color": "#fff", "stop-opacity": "0" }, sg);
  const flt = svg("filter", { id: "soft", x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs);
  svg("feDropShadow", { dx: "0", dy: "1.2", stdDeviation: "1", "flood-color": "#000", "flood-opacity": ".55" }, flt);

  // wooden board in the classic cream style: coloured corners, white round cells, coloured home lanes with arrows
  const DARK = ["#1b4fb5", "#c98f00", "#b81f2a", "#13803a"];
  svg("rect", { width: 150, height: 150, rx: 5, fill: "#f3e2b8" }, s);
  for (let i = 0; i < 26; i++) svg("path", { d: `M0 ${i * 6 + 2} Q 40 ${i * 6 - 1 + (i % 3)} 80 ${i * 6 + 3} T 150 ${i * 6 + 1}`, stroke: "rgba(150,105,40,.10)", "stroke-width": 0.9, fill: "none" }, s);
  svg("rect", { width: 150, height: 150, rx: 5, fill: "none", stroke: "#b8935a", "stroke-width": 1.4 }, s);
  // coloured double border (each side takes the colour of its corner)
  const edge = (x1, y1, x2, y2, c) => { svg("line", { x1, y1, x2, y2, stroke: COLORS[c], "stroke-width": 1.1, "stroke-linecap": "round" }, s); };
  [[3, 3, 75, 3, 0], [75, 3, 147, 3, 1], [147, 3, 147, 75, 1], [147, 75, 147, 147, 2], [147, 147, 75, 147, 2], [75, 147, 3, 147, 3], [3, 147, 3, 75, 3], [3, 75, 3, 3, 0]].forEach(([x1, y1, x2, y2, c]) => edge(x1, y1, x2, y2, c));
  [[6, 6, 0], [144, 6, 1], [144, 144, 2], [6, 144, 3]].forEach(([x, y, c]) => { svg("rect", { x: x - 3, y: y - 3, width: 6, height: 6, rx: 1, fill: "none", stroke: COLORS[c], "stroke-width": 0.9 }, s); svg("rect", { x: x - 1.2, y: y - 1.2, width: 2.4, height: 2.4, fill: COLORS[c] }, s); });
  const quad = [[0, 0], [90, 0], [90, 90], [0, 90]];
  colors.concat([0, 1, 2, 3].filter((c) => !colors.includes(c))).forEach((c) => {
    const [qx, qy] = quad[c], live = colors.includes(c);
    svg("rect", { x: qx + 2, y: qy + 2, width: 46, height: 46, rx: 6, fill: COLORS[c], opacity: live ? 1 : 0.32, stroke: DARK[c], "stroke-width": 0.8 }, s);
    svg("rect", { x: qx + 4, y: qy + 4, width: 42, height: 42, rx: 5, fill: "none", stroke: "rgba(255,255,255,.35)", "stroke-width": 0.6 }, s);
    if (live) L.YARDS[c].forEach((p) => { const [x, y] = C(p); svg("circle", { cx: x, cy: y, r: 6.2, fill: DARK[c], opacity: 0.85 }, s); svg("circle", { cx: x, cy: y, r: 6.2, fill: "none", stroke: "rgba(0,0,0,.35)", "stroke-width": 0.8 }, s); svg("circle", { cx: x, cy: y - 0.6, r: 5, fill: "rgba(0,0,0,.28)" }, s); });
  });
  // arrow triangle pointing along (dx,dy)
  const arrow = (cx, cy, dx, dy, fill, size = 3) => { const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, px = -uy, py = ux; svg("polygon", { points: [[cx + ux * size, cy + uy * size], [cx - ux * size + px * size * 0.9, cy - uy * size + py * size * 0.9], [cx - ux * size - px * size * 0.9, cy - uy * size - py * size * 0.9]].map((q) => q.join(",")).join(" "), fill }, s); };
  // home lanes: coloured bar, dark round cells, arrow towards the centre
  L.LANES.forEach((lane, c) => {
    const live = colors.includes(c), pts = lane.map(C), f = pts[0], e = pts[pts.length - 1];
    svg("line", { x1: f[0], y1: f[1], x2: e[0], y2: e[1], stroke: COLORS[c], "stroke-width": 9, "stroke-linecap": "round", opacity: live ? 1 : 0.3 }, s);
    pts.forEach(([x, y], k) => { if (k === pts.length - 1) { arrow(x, y, e[0] - pts[pts.length - 2][0], e[1] - pts[pts.length - 2][1], "#fff", 3.4); } else svg("circle", { cx: x, cy: y, r: 3.6, fill: DARK[c], opacity: live ? 0.9 : 0.3 }, s); });
  });
  // track: white circles, coloured start cells with a direction arrow, stars on safe cells
  L.TRACK.forEach(([cx, cy], gi) => {
    const si = L.START.indexOf(gi), x = cx * 10 + 5, y = cy * 10 + 5, nx = L.TRACK[(gi + 1) % 52];
    if (si >= 0) { svg("circle", { cx: x, cy: y, r: 4.6, fill: COLORS[si], stroke: DARK[si], "stroke-width": 0.6 }, s); arrow(x, y, nx[0] - cx, nx[1] - cy, "#fff", 2.6); }
    else { svg("circle", { cx: x, cy: y, r: 4.3, fill: "#fff", stroke: "rgba(70,45,20,.55)", "stroke-width": 0.55 }, s); if (L.SAFE.has(gi)) svg("path", { d: STAR, transform: `translate(${x} ${y + 0.2}) scale(1.05)`, fill: "#e0b54a", stroke: "rgba(120,80,10,.5)", "stroke-width": 0.2 }, s); }
  });
  // centre pinwheel
  [[[60, 60], [60, 90], [75, 75], 0], [[60, 60], [90, 60], [75, 75], 1], [[90, 60], [90, 90], [75, 75], 2], [[60, 90], [90, 90], [75, 75], 3]].forEach(([a, b, c, i]) =>
    svg("polygon", { points: [a, b, c].map((p) => p.join(",")).join(" "), fill: COLORS[i], stroke: "rgba(40,20,0,.45)", "stroke-width": 0.5, opacity: colors.includes(i) ? 1 : 0.4 }, s));
  svg("rect", { width: 150, height: 150, rx: 5, fill: "url(#sheen)", "pointer-events": "none" }, s);

  // tokens
  const toks = {};
  const tokLayer = svg("g", {}, s);
  for (const c of colors) for (let i = 0; i < 4; i++) {
    const t = svg("g", { class: "tok" }, tokLayer);
    svg("ellipse", { cx: 0.6, cy: 3.6, rx: 4.4, ry: 1.7, fill: "rgba(0,0,0,.38)" }, t);
    svg("circle", { class: "halo", r: 5.8, cy: 2, fill: "none", stroke: "#fff", "stroke-width": 1.3, "stroke-dasharray": "2 1.6" }, t);
    const b = svg("g", { class: "body", filter: "url(#soft)" }, t);
    svg("ellipse", { cx: 0, cy: 2.8, rx: 3.9, ry: 1.7, fill: `url(#tg${c})`, stroke: "rgba(0,0,0,.35)", "stroke-width": 0.5 }, b);
    svg("path", { d: "M-3.4 2.8 Q-2.2 -0.6 -1.1 -1.6 L1.1 -1.6 Q2.2 -0.6 3.4 2.8 Z", fill: `url(#tg${c})`, stroke: "rgba(0,0,0,.3)", "stroke-width": 0.5 }, b);
    svg("circle", { cx: 0, cy: -3.4, r: 2.9, fill: `url(#tg${c})`, stroke: "rgba(0,0,0,.3)", "stroke-width": 0.5 }, b);
    svg("ellipse", { cx: -1, cy: -4.4, rx: 1.1, ry: 0.7, fill: "#fff", opacity: 0.8 }, b);
    svg("path", { d: "M-2.1 1.6 Q-1.8 -0.2 -1.1 -1", stroke: "#fff", "stroke-width": 0.7, "stroke-linecap": "round", fill: "none", opacity: 0.45 }, b);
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
