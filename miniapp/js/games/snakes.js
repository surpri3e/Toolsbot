import * as K from "../logic/snakes.js";
import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const NS = "http://www.w3.org/2000/svg";
const mk = (tag, a = {}, p) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); p?.appendChild(n); return n; };
const PC = ["#22c55e", "#ef4444", "#3b82f6", "#f5b301"];
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const ROT = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const ctr = (n) => { const { col, row } = K.cellOf(n); return [col * 10 + 5, row * 10 + 5]; };

export function mount(host, ctx) {
  const online = !!ctx.net, n = online ? 2 : ctx.mode === 4 ? 4 : 2, me = online ? ctx.net.seat - 1 : 0;
  const opp = oppOf(ctx), g = K.newGame(n);
  let alive = true, resolveRoll = null;
  const sh = shell(host, "مار و پله");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => (online ? ctx.exit() : ctx.restart());
  const bar = playersBar(Array.from({ length: n }, (_, i) => ({ color: PC[i], name: i === me ? "تو" : n > 2 ? `ربات ${i}` : opp.name, icon: i === me ? (ctx.meIcon || "😎") : opp.icon })));
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint"></div>`);

  const wrap = el(`<div class="sn-board"></div>`);
  const s = mk("svg", { viewBox: "0 0 100 112" }, wrap);
  const defs = mk("defs", {}, s);
  PC.forEach((c, i) => { const r = mk("radialGradient", { id: `sp${i}`, cx: ".35", cy: ".3", r: ".8" }, defs); mk("stop", { offset: 0, "stop-color": "#fff" }, r); mk("stop", { offset: 0.45, "stop-color": c }, r); mk("stop", { offset: 1, "stop-color": "#000", "stop-opacity": 0.5 }, r); });
  const sg = mk("linearGradient", { id: "snk", x1: 0, y1: 0, x2: 1, y2: 1 }, defs); mk("stop", { offset: 0, "stop-color": "#7CFF9B" }, sg); mk("stop", { offset: 1, "stop-color": "#0a8f4a" }, sg);
  const sg2 = mk("linearGradient", { id: "snk2", x1: 0, y1: 0, x2: 1, y2: 1 }, defs); mk("stop", { offset: 0, "stop-color": "#ff9bd2" }, sg2); mk("stop", { offset: 1, "stop-color": "#b3126b" }, sg2);
  for (let i = 1; i <= 100; i++) {
    const { col, row } = K.cellOf(i), alt = (col + row) % 2;
    mk("rect", { x: col * 10, y: row * 10, width: 10, height: 10, fill: i === 100 ? "#ffd36b" : alt ? "rgba(124,92,255,.38)" : "rgba(255,255,255,.14)" }, s);
    const t = mk("text", { x: col * 10 + 1.2, y: row * 10 + 3.6, "font-size": 2.8, fill: "rgba(255,255,255,.7)", "font-weight": 700 }, s); t.textContent = fa(i);
  }
  const crown = mk("text", { x: 45, y: 8.8, "font-size": 5 }, s); crown.textContent = "🏆"; crown.setAttribute("transform", "translate(0 0)");
  // ladders
  for (const [a, b] of Object.entries(K.LADDERS)) {
    const [x1, y1] = ctr(+a), [x2, y2] = ctr(b), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), nx = (-dy / len) * 1.6, ny = (dx / len) * 1.6;
    const gg = mk("g", { opacity: 0.95 }, s);
    for (const sgn of [-1, 1]) mk("line", { x1: x1 + nx * sgn, y1: y1 + ny * sgn, x2: x2 + nx * sgn, y2: y2 + ny * sgn, stroke: "#d9a05b", "stroke-width": 1.3, "stroke-linecap": "round" }, gg);
    for (let k = 1; k < len / 4.5; k++) { const f = (k * 4.5) / len; mk("line", { x1: x1 + dx * f - nx, y1: y1 + dy * f - ny, x2: x1 + dx * f + nx, y2: y1 + dy * f + ny, stroke: "#b87a35", "stroke-width": 1 }, gg); }
  }
  // snakes
  let si = 0;
  for (const [a, b] of Object.entries(K.SNAKES)) {
    const [x1, y1] = ctr(+a), [x2, y2] = ctr(b), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, w = 7 * (si % 2 ? -1 : 1);
    const c1 = [x1 + dx * 0.25 + (-dy / len) * w, y1 + dy * 0.25 + (dx / len) * w], c2 = [x1 + dx * 0.75 - (-dy / len) * w, y1 + dy * 0.75 - (dx / len) * w];
    const gg = mk("g", {}, s), fill = si % 2 ? "url(#snk2)" : "url(#snk)";
    mk("path", { d: `M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`, fill: "none", stroke: "rgba(0,0,0,.3)", "stroke-width": 3.4, "stroke-linecap": "round", transform: "translate(.5 .7)" }, gg);
    mk("path", { d: `M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`, fill: "none", stroke: fill, "stroke-width": 3, "stroke-linecap": "round" }, gg);
    mk("path", { d: `M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`, fill: "none", stroke: "rgba(255,255,255,.55)", "stroke-width": 0.8, "stroke-dasharray": "1 2.2", "stroke-linecap": "round" }, gg);
    mk("circle", { cx: x1, cy: y1, r: 2.6, fill }, gg);
    mk("circle", { cx: x1 - 0.9, cy: y1 - 0.8, r: 0.65, fill: "#fff" }, gg); mk("circle", { cx: x1 + 0.9, cy: y1 - 0.8, r: 0.65, fill: "#fff" }, gg);
    mk("circle", { cx: x1 - 0.9, cy: y1 - 0.8, r: 0.3, fill: "#111" }, gg); mk("circle", { cx: x1 + 0.9, cy: y1 - 0.8, r: 0.3, fill: "#111" }, gg);
    si++;
  }
  const pawns = [];
  for (let i = 0; i < n; i++) {
    const p = mk("g", { class: "sn-pawn" }, s);
    mk("ellipse", { cx: 0, cy: 2.6, rx: 2.4, ry: 1, fill: "rgba(0,0,0,.4)" }, p);
    mk("circle", { r: 3, fill: `url(#sp${i})`, stroke: "rgba(255,255,255,.8)", "stroke-width": 0.5 }, p);
    mk("ellipse", { cx: -0.9, cy: -1.1, rx: 0.9, ry: 0.5, fill: "#fff", opacity: 0.85 }, p);
    pawns.push(p);
  }
  const place = (i, pos) => {
    let x, y;
    if (pos === 0) { x = 8 + i * 6; y = 106; } else [x, y] = ctr(pos);
    const peers = g.pos.map((q, k) => (q === pos && pos > 0 ? k : -1)).filter((k) => k >= 0), idx = peers.indexOf(i);
    if (peers.length > 1) { x += (idx % 2 ? 1.8 : -1.8); y += (idx > 1 ? 1.8 : -1.2); }
    pawns[i].style.transform = `translate(${x}px,${y}px)`;
  };
  const layout = () => g.pos.forEach((p, i) => place(i, p));

  const cube = el(`<div class="sn-cube"></div>`);
  for (let v = 1; v <= 6; v++) { const f = el(`<div class="sn-face sf${v}"></div>`); for (let k = 1; k <= 9; k++) f.appendChild(el(`<s class="${PIPS[v].includes(k) ? "p" : ""}"></s>`)); cube.appendChild(f); }
  const scene = el(`<div class="sn-scene"></div>`); scene.appendChild(cube);
  const rollBtn = el(`<div class="swipehint">👆 تاس رو بکش و رها کن</div>`);
  const dicebar = el(`<div class="dicebar"></div>`); dicebar.append(scene, rollBtn);
  let rx = -25, ry = 30;
  cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
  // Swipe-to-roll: the cube follows your finger; on release the throw speed decides how many turns it spins and how long it takes.
  async function showDice(v, sw) {
    const speed = Math.max(0.25, Math.min(3, sw?.speed ?? 0.6)), dur = Math.max(0.75, 2.1 - speed * 0.55), turns = 1 + Math.round(speed * 1.1);
    const horiz = !sw || Math.abs(sw.dx) >= Math.abs(sw.dy), dir = horiz ? Math.sign(sw?.dx || 1) : Math.sign(-(sw?.dy || 1)), [x, y] = ROT[v];
    sfx.roll();
    const bx = Math.round(rx / 360) * 360, by = Math.round(ry / 360) * 360;
    rx = bx + x + (horiz ? 360 : dir * 360 * turns); ry = by + y + (horiz ? dir * 360 * turns : 360);
    cube.style.transition = `transform ${dur}s cubic-bezier(.12,.75,.2,1)`;
    cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    scene.animate([{ transform: "translateY(0) scale(1)" }, { transform: `translateY(-${14 + speed * 10}px) scale(${1.1 + speed * 0.08})`, offset: 0.35 }, { transform: "translateY(0) scale(1)" }], { duration: dur * 700, easing: "ease-out" });
    await sleep(dur * 1000); sfx.land();
    cube.style.transition = "";
  }
  let drag = null, swipe = null;
  const dragDown = (e) => { if (!resolveRoll || e.target.closest("button")) return; drag = { x: e.clientX, y: e.clientY, t: performance.now(), pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }], moved: 0 }; cube.style.transition = "none"; try { sh.stage.setPointerCapture(e.pointerId); } catch {} };
  const dragMove = (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.hypot(dx, dy);
    ry += dx * 0.9; rx -= dy * 0.9; cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    const now = performance.now(); drag.pts.push({ x: e.clientX, y: e.clientY, t: now }); drag.pts = drag.pts.filter((p) => now - p.t < 120);
  };
  const dragUp = () => {
    if (!drag) return; const d = drag; drag = null;
    if (!resolveRoll) return;
    const a = d.pts[0], b = d.pts[d.pts.length - 1], dt = Math.max(16, b.t - a.t), dx = b.x - a.x, dy = b.y - a.y, speed = Math.hypot(dx, dy) / dt; // px per ms
    if (d.moved < 10 && performance.now() - d.t > 500) { cube.style.transition = ""; return; }
    swipe = d.moved < 10 ? { speed: 0.5, dx: 1, dy: 0 } : { speed: speed * 1.1, dx, dy };
    const r = resolveRoll; resolveRoll = null; r();
  };
  sh.stage.addEventListener("pointerdown", dragDown); sh.stage.addEventListener("pointermove", dragMove); sh.stage.addEventListener("pointerup", dragUp); sh.stage.addEventListener("pointercancel", dragUp);
  sh.stage.style.touchAction = "none";
  sh.stage.append(wrap, hint, dicebar);
  layout();
  const say = (t) => { hint.textContent = t; };

  async function walk(i, res) {
    for (const p of res.path) { if (!alive) return; place(i, p); sfx.step(); await sleep(170); }
    if (res.jump) {
      await sleep(250); res.jump.type === "ladder" ? sfx.home() : sfx.capture();
      say(res.jump.type === "ladder" ? "نردبون! 🪜 بالا رفتی" : "ای وای، مار! 🐍");
      g.pos[i] = res.to; place(i, res.to); await sleep(650);
    }
  }
  async function loop() {
    while (alive && g.winner === null) {
      const i = g.turn, mineTurn = i === me;
      bar.turn(i);
      let roll;
      if (mineTurn) {
        say("نوبت توئه! تاس رو بکش و رها کن؛ هرچی تندتر، چرخشش بیشتر 🎲"); rollBtn.disabled = false; rollBtn.classList.add("pulse");
        await new Promise((r) => { resolveRoll = r; });
        rollBtn.disabled = true; rollBtn.classList.remove("pulse");
        if (!alive) return;
        if (online) roll = await ctx.net.roll(false);
        else roll = K.rollDie();
        if (!roll) return;
      } else {
        rollBtn.disabled = true; say(`${i === me ? "" : n > 2 ? `ربات ${i}` : opp.name} داره می‌ندازه…`);
        if (online) { const msg = await ctx.net.next(); if (!msg || !alive) return; if (msg.t === "resign") { return ctx.finish("win"); } roll = msg.v; }
        else { await sleep(650); roll = K.rollDie(); }
      }
      const sw = mineTurn ? swipe : null; swipe = null;
      await showDice(roll, sw);
      if (!alive) return;
      const res = K.applyRoll(g, i, roll);
      if (res.jump) g.pos[i] = res.from + roll; // animate to the landing square first, then the jump
      layout();
      const final = res.to;
      g.pos[i] = res.from; await walk(i, res); g.pos[i] = final; layout();
      if (res.extra) say(mineTurn ? "شیش آوردی؛ دوباره بنداز! 🔁" : "حریف دوباره می‌اندازد");
      K.nextTurn(g, res.extra);
      await sleep(300);
    }
    if (!alive) return;
    const won = g.winner === me;
    bar.turn(-1); won ? (sfx.win(), confetti()) : sfx.lose();
    await sleep(900);
    if (alive) ctx.finish(won ? "win" : "loss");
  }
  loop();
  return () => { alive = false; resolveRoll?.(); };
}
