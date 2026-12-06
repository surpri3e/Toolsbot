import { sfx, confetti } from "../core/fx.js";
import { el, shell, LEVELS } from "./common.js";

// Tower Clash: a real-time card battler. Spend elixir to deploy units onto your half, push down a lane and take the enemy towers.
const W = 360, H = 560, RIVER = H / 2, BRIDGES = [90, 270], BRW = 46, TIME = 150, EMOJI = '"Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",system-ui';
const BLUE = "#3aa0ff", RED = "#ff4d5e";

// emoji sprites; `air` = can hit flying; `fly` = flying; `tower` = only attacks towers
export const CARDS = {
  chief:  { n: "سردار", e: "🛡️", cost: 3, kind: "unit", hp: 700, dmg: 75, as: 1.1, range: 22, speed: 40, count: 1, air: false, size: 30, r: 11, tip: "سرسخت و متعادل" },
  archer: { n: "کمانکش‌ها", e: "🏹", cost: 3, kind: "unit", hp: 150, dmg: 38, as: 1.0, range: 112, speed: 38, count: 2, air: true, size: 22, r: 8, tip: "دو تیرانداز از دور" },
  golem:  { n: "غول سنگی", e: "🗿", cost: 5, kind: "unit", hp: 2000, dmg: 115, as: 1.8, range: 26, speed: 24, count: 1, air: false, tower: true, size: 38, r: 15, tip: "فقط برج‌ها رو می‌زنه" },
  dragon: { n: "اژدک", e: "🐉", cost: 4, kind: "unit", hp: 480, dmg: 62, as: 1.4, range: 70, speed: 46, count: 1, air: true, fly: true, splash: 30, size: 32, r: 11, tip: "پرنده و آتشی" },
  bats:   { n: "خفاش‌ها", e: "🦇", cost: 2, kind: "unit", hp: 70, dmg: 24, as: 0.8, range: 18, speed: 80, count: 3, air: true, fly: true, size: 18, r: 7, tip: "سه خفاش سریع" },
  wolves: { n: "گرگ‌ها", e: "🐺", cost: 3, kind: "unit", hp: 170, dmg: 42, as: 0.9, range: 20, speed: 68, count: 3, air: false, size: 20, r: 8, tip: "گله‌ی سریع" },
  mage:   { n: "ساحر", e: "🧙", cost: 5, kind: "unit", hp: 300, dmg: 95, as: 1.5, range: 100, speed: 34, count: 1, air: true, splash: 36, size: 28, r: 10, tip: "آسیب منطقه‌ای" },
  fire:   { n: "شهاب", e: "☄️", cost: 4, kind: "spell", dmg: 330, radius: 52, size: 26, tip: "ضربه‌ی منطقه‌ای" },
};
const IDS = Object.keys(CARDS);
const pn = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function mount(host, ctx) {
  const sh = shell(host, "نبرد برج‌ها");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const lv = ctx.level || "medium", botName = LEVELS[lv].bot;
  const top = el(`<div class="rl-top"><span class="rl-t" id="rl-t">۲:۳۰</span><span class="rl-c"><b id="rl-ec" style="color:${RED}">۰</b> 👑 <b id="rl-pc" style="color:${BLUE}">۰</b></span></div>`);
  const cv = el(`<canvas class="rl"></canvas>`);
  const hand = el(`<div class="rl-hand"></div>`);
  const elix = el(`<div class="rl-elix"><div class="rl-bar"><i></i></div><b>5</b></div>`);
  sh.stage.append(top, cv, hand, elix);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.aspectRatio = `${W}/${H}`;
  const g = cv.getContext("2d"), rnd = Math.random;

  // ---------- state
  let alive = true, over = false, clock = 0, timeLeft = TIME, countdown = 3.2, raf = 0, last = 0, acc = 0, shake = 0, doubled = false, banner = null;
  let units = [], projs = [], fx = [], idc = 1;
  const mkTower = (team, kind, x, y) => ({ team, kind, x, y, hp: kind === "k" ? 2400 : 1400, max: kind === "k" ? 2400 : 1400, r: kind === "k" ? 26 : 20, cd: 1, awake: kind === "p", dead: false, flash: 0, rubble: 0 });
  const towers = [mkTower(1, "p", 90, 118), mkTower(1, "p", 270, 118), mkTower(1, "k", 180, 56), mkTower(0, "p", 90, 442), mkTower(0, "p", 270, 442), mkTower(0, "k", 180, 504)];
  const crowns = [0, 0]; // [player, enemy]
  const mkSide = () => { const q = shuffle(IDS.slice()); return { elixir: 5, hand: q.splice(0, 4), q }; };
  const me = mkSide(), foe = mkSide();
  let selected = -1, ptr = null, dragging = false, botT = 3.5;

  // ---------- hand UI
  const cardEls = [];
  for (let i = 0; i < 4; i++) {
    const c = el(`<button class="rl-card"><i class="c"></i><span class="e"></span><span class="n"></span></button>`);
    c.addEventListener("pointerdown", (e) => { if (over || countdown > 0) return; e.preventDefault(); selected = selected === i && !dragging ? -1 : i; dragging = true; ptr = mapPtr(e); sfx.tap(); paintHand(); try { c.setPointerCapture(e.pointerId); } catch {} });
    hand.appendChild(c); cardEls.push(c);
  }
  const nextEl = el(`<div class="rl-next"><small>بعدی</small><span></span></div>`); hand.prepend(nextEl);
  function paintHand() {
    me.hand.forEach((id, i) => { const d = CARDS[id], c = cardEls[i]; c.querySelector(".c").textContent = d.cost; c.querySelector(".e").textContent = d.e; c.querySelector(".n").textContent = d.n; c.classList.toggle("sel", selected === i); c.classList.toggle("off", me.elixir < d.cost); });
    nextEl.querySelector("span").textContent = CARDS[me.q[0]].e;
  }

  // ---------- helpers
  const mapPtr = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }; };
  const validSpot = (side, x, y, spell) => spell ? true : side === 0 ? y > RIVER + 24 && y < H - 22 && x > 16 && x < W - 16 : y < RIVER - 24 && y > 22 && x > 16 && x < W - 16;
  const say = (x, y, t, col = "#fff", s = 14) => fx.push({ k: "text", x, y, t, col, s, life: 1 });
  const puff = (x, y, col = "#fff", n = 8, sp = 2.2) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = (0.4 + rnd()) * sp; fx.push({ k: "p", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5, life: 1, col, s: 2 + rnd() * 3 }); } };
  const ring = (x, y, col, r0 = 6, grow = 120, w = 3) => fx.push({ k: "ring", x, y, r: r0, col, life: 1, grow, w });
  let lastSfx = 0; const tick = (f) => { if (clock - lastSfx > 0.07) { lastSfx = clock; sfx[f](); } };

  function spawn(id, team, x, y) {
    const d = CARDS[id];
    for (let k = 0; k < d.count; k++) {
      const off = d.count > 1 ? (k - (d.count - 1) / 2) * 16 : 0;
      units.push({ id: idc++, key: id, d, team, x: clamp(x + off, 14, W - 14), y: y + (d.count > 1 ? (k % 2) * 8 : 0), hp: d.hp, max: d.hp, cd: 0.5, born: 0.7, rt: 0, tgt: null, flash: 0, lunge: 0, ph: rnd() * 6, face: team === 0 ? -1 : 1 });
    }
    ring(x, y, team === 0 ? BLUE : RED, 4, 60, 3); puff(x, y + 6, "#d9c9a0", 8, 1.6);
  }
  function play(side, slot, x, y) {
    const s = side === 0 ? me : foe, id = s.hand[slot], d = CARDS[id];
    if (s.elixir < d.cost) return false;
    if (!validSpot(side, x, y, d.kind === "spell")) return false;
    s.elixir -= d.cost;
    s.hand[slot] = s.q.shift(); s.q.push(id);
    if (d.kind === "spell") {
      const from = towers.find((t) => t.team === side && t.kind === "k");
      projs.push({ type: "fire", team: side, sx: from.x, sy: from.y, tx: x, ty: y, t: 0, dur: 0.75, dmg: d.dmg, radius: d.radius });
    } else { spawn(id, side, x, y); if (side === 0) sfx.land(); }
    if (side === 0) { selected = -1; paintHand(); }
    return true;
  }

  // ---------- combat
  function hitUnit(u, dmg) { u.hp -= dmg; u.flash = 0.1; }
  function hitTower(t, dmg, byTeam) {
    if (t.dead) return; t.hp -= dmg; t.flash = 0.12; t.awake = true; tick("tap");
    if (dmg >= 25) say(t.x + (rnd() - 0.5) * 18, t.y - t.r - 6, Math.round(dmg), "#fff", 11);
    if (t.hp <= 0) {
      t.dead = true; t.hp = 0; t.rubble = 1; shake = 12; sfx.capture(); puff(t.x, t.y, "#bbb", 22, 4); ring(t.x, t.y, t.team === 0 ? RED : BLUE, 10, 220, 5);
      if (t.kind === "k") { crowns[byTeam] = 3; end(); } else { crowns[byTeam]++; say(t.x, t.y - 30, "👑", "#ffd36b", 28); towers.find((k) => k.team === t.team && k.kind === "k").awake = true; }
      setCrowns();
    }
  }
  function dealArea(team, x, y, r, dmg, towerMul = 1) {
    for (const u of units) if (u.team !== team && !u.dead && Math.hypot(u.x - x, u.y - y) <= r + u.d.r) hitUnit(u, dmg);
    for (const t of towers) if (t.team !== team && !t.dead && Math.hypot(t.x - x, t.y - y) <= r + t.r) hitTower(t, dmg * towerMul, team);
  }
  const enemyTowers = (team) => towers.filter((t) => t.team !== team && !t.dead);
  function pickTarget(u) {
    const d = u.d; let best = null, bd = 1e9;
    if (!d.tower) for (const o of units) {
      if (o.team === u.team || o.dead || o.born > 0.3) continue;
      if (o.d.fly && !d.air) continue;
      const k = dist(u, o); if (k < bd && k < 95) { bd = k; best = o; }
    }
    if (best) return best;
    for (const t of enemyTowers(u.team)) { const k = dist(u, t) + (t.kind === "k" ? 60 : 0); if (k < bd) { bd = k; best = t; } }
    return best;
  }
  function stepUnit(u, dt) {
    if (u.born > 0) { u.born -= dt; return; }
    u.rt -= dt; u.cd -= dt; u.flash -= dt; u.lunge = Math.max(0, u.lunge - dt * 4);
    if (!u.tgt || u.tgt.dead || u.tgt.hp <= 0 || u.rt <= 0) { u.tgt = pickTarget(u); u.rt = 0.35; }
    const tg = u.tgt; if (!tg) return;
    const tr = tg.r !== undefined && tg.kind ? tg.r : tg.d ? tg.d.r : 10, dd = dist(u, tg);
    if (dd - tr <= u.d.range) {          // in range: attack
      if (u.cd <= 0) {
        u.cd = u.d.as; u.lunge = 1; u.face = tg.x >= u.x ? 1 : -1;
        if (u.d.range > 40) projs.push({ type: u.key === "mage" ? "orb" : u.key === "dragon" ? "flame" : "arrow", team: u.team, sx: u.x, sy: u.y - 6, tgt: tg, t: 0, dur: Math.max(0.12, dd / 260), dmg: u.d.dmg, splash: u.d.splash || 0 });
        else { applyHit(u, tg); }
      }
      return;
    }
    // move (ground units use the bridges)
    let dx = tg.x, dy = tg.y;
    if (!u.d.fly) {
      const bx = BRIDGES.reduce((a, b) => (Math.abs(b - u.x) < Math.abs(a - u.x) ? b : a)), ty = Math.sign(tg.y - RIVER) || 1, band = BRW / 2 + 2;
      if (Math.abs(u.y - RIVER) < band) { dx = bx; dy = RIVER + ty * (BRW / 2 + 16); }                    // on the bridge: keep going to the target's side
      else if ((u.y - RIVER) * (tg.y - RIVER) < 0) {                                                       // target across the river: line up with a bridge, then cross
        const sy = Math.sign(u.y - RIVER);
        if (Math.abs(u.x - bx) > 9) { dx = bx; dy = RIVER + sy * (BRW / 2 + 14); } else { dx = bx; dy = RIVER + ty * (BRW / 2 + 16); }
      }
    }
    const ax = dx - u.x, ay = dy - u.y, l = Math.hypot(ax, ay) || 1, sp = u.d.speed * dt;
    u.x += (ax / l) * sp; u.y += (ay / l) * sp; u.face = ax >= 0 ? 1 : -1;
    if (!u.d.fly && Math.abs(u.y - RIVER) < BRW / 2) { const bx = BRIDGES.reduce((a, b) => (Math.abs(b - u.x) < Math.abs(a - u.x) ? b : a)); u.x = clamp(u.x, bx - 17, bx + 17); }
  }
  function applyHit(u, tg) {
    if (tg.kind) hitTower(tg, u.d.dmg, u.team); else hitUnit(tg, u.d.dmg);
    if (u.d.splash) dealArea(u.team, tg.x, tg.y, u.d.splash, u.d.dmg * 0.6);
    tick("tap"); puff(tg.x, tg.y - 4, "#fff", 3, 1.6);
  }
  function stepProj(p, dt) {
    p.t += dt / p.dur;
    if (p.type === "fire") {
      if (p.t >= 1) { p.done = true; ring(p.tx, p.ty, "#ff9f43", 6, 220, 5); puff(p.tx, p.ty, "#ff7a2f", 26, 4.5); shake = 10; sfx.home(); dealArea(p.team, p.tx, p.ty, p.radius, p.dmg, 0.35); }
      return;
    }
    if (p.t >= 1) {
      p.done = true; const tg = p.tgt; if (!tg || tg.dead || (tg.hp !== undefined && tg.hp <= 0)) return;
      if (tg.kind) hitTower(tg, p.dmg, p.team); else hitUnit(tg, p.dmg);
      if (p.splash) { dealArea(p.team, tg.x, tg.y, p.splash, p.dmg * 0.6); ring(tg.x, tg.y, p.type === "flame" ? "#ff9f43" : "#c77dff", 4, 90, 2); }
      puff(tg.x, tg.y - 4, p.type === "orb" ? "#c77dff" : "#fff", 4, 1.8);
    }
  }
  function stepTower(t, dt) {
    if (t.dead) { t.rubble = Math.max(0, t.rubble - dt * 0.4); return; }
    t.flash -= dt; t.cd -= dt;
    if (!t.awake || t.cd > 0) return;
    let best = null, bd = 1e9; for (const u of units) { if (u.team === t.team || u.dead || u.born > 0) continue; const k = dist(t, u); if (k < 125 && k < bd) { bd = k; best = u; } }
    if (best) { t.cd = 0.85; projs.push({ type: "arrow", team: t.team, sx: t.x, sy: t.y - 12, tgt: best, t: 0, dur: Math.max(0.1, bd / 300), dmg: t.kind === "k" ? 55 : 42, splash: 0 }); }
  }
  function separate() {
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j]; if (!!a.d.fly !== !!b.d.fly || a.born > 0 || b.born > 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, m = a.d.r + b.d.r - 2;
      if (d < m) { const push = (m - d) / 2, nx = dx / d, ny = dy / d; a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push; }
    }
    for (const u of units) { if (u.d.fly) continue; for (const t of towers) { if (t.dead) continue; const d = Math.hypot(u.x - t.x, u.y - t.y), m = t.r + u.d.r - 4; if (d < m && d > 0) { u.x += ((u.x - t.x) / d) * (m - d); u.y += ((u.y - t.y) / d) * (m - d); } } }
  }

  // ---------- bot
  function bot(dt) {
    foe.elixir = Math.min(10, foe.elixir + dt * regen() * ({ easy: 0.8, medium: 1, hard: 1.12 }[lv] || 1));
    botT -= dt; if (botT > 0) return;
    botT = { easy: 4.8, medium: 3.2, hard: 2.1 }[lv] * (0.7 + rnd() * 0.6);
    const hand = foe.hand.map((id, i) => ({ id, i, d: CARDS[id] })).filter((c) => c.d.cost <= foe.elixir);
    if (!hand.length) return;
    const threats = units.filter((u) => u.team === 0 && u.y < RIVER + 70 && u.born <= 0);
    // spell on clusters
    const sp = hand.find((c) => c.d.kind === "spell");
    if (sp && lv !== "easy") {
      let tgt = null, n = 0; for (const u of units) if (u.team === 0) { const k = units.filter((o) => o.team === 0 && dist(o, u) < 50).length; if (k > n) { n = k; tgt = u; } }
      if (tgt && n >= 3) return void play(1, sp.i, tgt.x, tgt.y);
      const tw = towers.find((t) => t.team === 0 && t.kind === "p" && !t.dead && t.hp < 500); if (tw && lv === "hard") return void play(1, sp.i, tw.x, tw.y);
    }
    const unitsOnly = hand.filter((c) => c.d.kind === "unit");
    if (!unitsOnly.length) return;
    if (threats.length) {   // defend in the threatened lane
      const th = threats.reduce((a, b) => (a.y < b.y ? a : b)), pick = unitsOnly.filter((c) => c.d.range > 60 || c.d.hp > 300)[0] || unitsOnly[0];
      return void play(1, pick.i, clamp(th.x + (rnd() - 0.5) * 30, 30, W - 30), clamp(th.y - 70, 40, RIVER - 40));
    }
    if (foe.elixir < (lv === "easy" ? 5 : 7) && rnd() < 0.7) return;       // save up for a push
    const lane = (towers.find((t) => t.team === 0 && t.x < 180 && t.kind === "p").hp <= towers.find((t) => t.team === 0 && t.x > 180 && t.kind === "p").hp) ? 90 : 270;
    const tank = unitsOnly.find((c) => c.id === "golem" || c.id === "chief") || unitsOnly[Math.floor(rnd() * unitsOnly.length)];
    play(1, tank.i, lane + (rnd() - 0.5) * 24, RIVER - 40 - rnd() * 40);
  }

  // ---------- flow
  const regen = () => (doubled ? 1 / 1.4 : 1 / 2.8);
  const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const setCrowns = () => { top.querySelector("#rl-pc").textContent = pn(crowns[0]); top.querySelector("#rl-ec").textContent = pn(crowns[1]); };
  function end() {
    if (over) return; over = true;
    let res = crowns[0] > crowns[1] ? "win" : crowns[0] < crowns[1] ? "loss" : null;
    if (!res) { const hp = (team) => towers.filter((t) => t.team === team).reduce((a, t) => a + t.hp, 0); const a = hp(0), b = hp(1); res = a > b ? "win" : a < b ? "loss" : "draw"; }
    banner = { t: res === "win" ? "پیروزی! 🏆" : res === "loss" ? "شکست 💔" : "مساوی 🤝", life: 1, col: res === "win" ? "#ffd36b" : res === "loss" ? RED : "#fff" };
    res === "win" ? (sfx.win(), confetti()) : res === "loss" ? sfx.lose() : sfx.tap();
    setTimeout(() => alive && ctx.finish(res, { reward: crowns[0] * 15 }), 2200);
  }
  function step(dt) {
    clock += dt;
    if (countdown > 0) { countdown -= dt; if (countdown <= 0) banner = { t: "شروع!", life: 0.9, col: "#fff" }; return visual(dt); }
    if (!over) {
      timeLeft -= dt; if (!doubled && timeLeft <= 40) { doubled = true; banner = { t: "⚡ الیکسیر دوبرابر!", life: 1.1, col: "#e879f9" }; sfx.coin(); }
      if (timeLeft <= 0) { timeLeft = 0; end(); }
      me.elixir = Math.min(10, me.elixir + dt * regen());
      bot(dt);
      for (const u of units) stepUnit(u, dt);
      for (const t of towers) stepTower(t, dt);
      separate();
      for (const p of projs) stepProj(p, dt);
      for (const u of units) if (u.hp <= 0 && !u.dead) { u.dead = true; puff(u.x, u.y, u.team === 0 ? "#7cc4ff" : "#ff9aa5", 10, 2.6); if (!u.d.fly) fx.push({ k: "text", x: u.x, y: u.y - 8, t: "💨", col: "#fff", s: 16, life: 0.8 }); }
      units = units.filter((u) => !u.dead); projs = projs.filter((p) => !p.done);
    }
    visual(dt);
  }
  function visual(dt) {
    for (const f of fx) { f.life -= dt * (f.k === "text" ? 0.9 : f.k === "ring" ? 2.2 : 1.8); if (f.k === "p") { f.x += f.vx; f.y += f.vy; f.vy += 0.1; } if (f.k === "text") f.y -= 0.5; if (f.k === "ring") f.r += f.grow * dt; }
    fx = fx.filter((f) => f.life > 0); shake *= 0.88; if (banner) { banner.life -= dt * 0.7; if (banner.life <= 0 && !over) banner = null; }
    for (const t of towers) if (t.flash > 0) t.flash -= 0;
  }
  function uiUpdate() {
    top.querySelector("#rl-t").textContent = pn(fmt(timeLeft));
    top.querySelector("#rl-t").classList.toggle("hot", doubled);
    elix.querySelector("i").style.width = `${me.elixir * 10}%`; elix.querySelector("b").textContent = pn(Math.floor(me.elixir));
    elix.classList.toggle("dbl", doubled);
    me.hand.forEach((id, i) => cardEls[i].classList.toggle("off", me.elixir < CARDS[id].cost));
  }

  // ---------- drawing
  const bg = document.createElement("canvas"); bg.width = W * 2; bg.height = H * 2;
  (() => {
    const b = bg.getContext("2d"); b.scale(2, 2);
    for (let y = 0; y < H; y += 28) { b.fillStyle = (y / 28) % 2 ? "#5da74a" : "#66b352"; b.fillRect(0, y, W, 28); }
    for (let i = 0; i < 70; i++) { b.fillStyle = "rgba(255,255,255,.05)"; b.beginPath(); b.arc(rnd() * W, rnd() * H, 2 + rnd() * 5, 0, 7); b.fill(); }
    b.fillStyle = "#8a7a63"; b.fillRect(0, 0, 14, H); b.fillRect(W - 14, 0, 14, H);
    for (let y = 6; y < H; y += 22) { b.fillStyle = "rgba(0,0,0,.18)"; b.fillRect(0, y, 14, 3); b.fillRect(W - 14, y, 14, 3); }
    b.fillStyle = "rgba(255,255,255,.12)"; b.fillRect(14, RIVER - 1, W - 28, 2);
    // dirt paths towards the bridges
    b.fillStyle = "rgba(190,150,90,.55)"; for (const x of BRIDGES) { b.fillRect(x - 16, 140, 32, RIVER - 140 - BRW / 2); b.fillRect(x - 16, RIVER + BRW / 2, 32, 420 - RIVER - BRW / 2 + 4); }
  })();
  const emoji = (t, x, y, size, alpha = 1) => { g.globalAlpha = alpha; g.font = `${size}px ${EMOJI}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x, y); g.globalAlpha = 1; };
  function river() {
    const gr = g.createLinearGradient(0, RIVER - 22, 0, RIVER + 22); gr.addColorStop(0, "#2f86d6"); gr.addColorStop(0.5, "#58b6ff"); gr.addColorStop(1, "#2f86d6");
    g.fillStyle = gr; g.fillRect(14, RIVER - 22, W - 28, 44);
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
    for (let k = 0; k < 6; k++) { g.beginPath(); const y = RIVER - 14 + k * 6; for (let x = 14; x <= W - 14; x += 6) g.lineTo(x, y + Math.sin(clock * 2.2 + x * 0.09 + k) * 2); g.stroke(); }
    for (const bx of BRIDGES) {
      g.fillStyle = "#b07a45"; g.fillRect(bx - 23, RIVER - 26, 46, 52); g.strokeStyle = "#5c3a1a"; g.lineWidth = 2; g.strokeRect(bx - 23, RIVER - 26, 46, 52);
      g.strokeStyle = "rgba(60,30,10,.55)"; g.lineWidth = 1.5; for (let y = RIVER - 20; y < RIVER + 26; y += 8) { g.beginPath(); g.moveTo(bx - 23, y); g.lineTo(bx + 23, y); g.stroke(); }
      g.fillStyle = "#7a5230"; g.fillRect(bx - 25, RIVER - 26, 4, 52); g.fillRect(bx + 21, RIVER - 26, 4, 52);
    }
  }
  function tower(t) {
    const col = t.team === 0 ? BLUE : RED, k = t.kind === "k", w = k ? 46 : 36, h = k ? 44 : 36;
    g.save(); g.translate(t.x, t.y);
    g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(0, h / 2 + 3, w / 2 + 4, 8, 0, 0, 7); g.fill();
    if (t.dead) { g.fillStyle = "#7d7568"; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-14 + i * 5, 6 + ((i * 7) % 9) - 4, 6 + (i % 3) * 2, 0, 7); g.fill(); } g.restore(); return; }
    const sg = g.createLinearGradient(-w / 2, 0, w / 2, 0); sg.addColorStop(0, "#b9b2a4"); sg.addColorStop(0.5, "#e6dfd0"); sg.addColorStop(1, "#9b9486");
    g.fillStyle = sg; g.strokeStyle = "#4a4338"; g.lineWidth = 2.5; g.beginPath(); g.roundRect(-w / 2, -h / 2 + 8, w, h - 8, 6); g.fill(); g.stroke();
    g.fillStyle = "rgba(0,0,0,.14)"; for (let y = -h / 2 + 18; y < h / 2; y += 10) g.fillRect(-w / 2 + 3, y, w - 6, 1.5);
    for (let i = 0; i < 4; i++) { g.fillStyle = sg; g.beginPath(); g.roundRect(-w / 2 + i * (w - 9) / 3, -h / 2, 9, 11, 2); g.fill(); g.stroke(); }
    g.fillStyle = col; g.beginPath(); g.roundRect(-w / 2 + 3, -h / 2 + 12, w - 6, 8, 3); g.fill();
    g.fillStyle = "#2a2a35"; g.beginPath(); g.roundRect(-5, 0, 10, 16, [5, 5, 0, 0]); g.fill();
    if (k) { emoji("👑", 0, -h / 2 - 8, 22); if (!t.awake) emoji("💤", 16, -h / 2 - 12, 11); }
    if (t.flash > 0) { g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.roundRect(-w / 2, -h / 2 + 8, w, h - 8, 6); g.fill(); }
    g.restore();
    // hp bar
    const bw = k ? 46 : 38, f = t.hp / t.max, by = t.y + (k ? 30 : 24);
    g.fillStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.roundRect(t.x - bw / 2, by, bw, 8, 4); g.fill();
    g.fillStyle = col; g.beginPath(); g.roundRect(t.x - bw / 2 + 1, by + 1, Math.max(2, (bw - 2) * f), 6, 3); g.fill();
    g.fillStyle = "#fff"; g.font = "800 8px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(Math.ceil(t.hp)), t.x, by + 4.5);
  }
  function unit(u) {
    const d = u.d, col = u.team === 0 ? BLUE : RED, bob = u.born > 0 ? 0 : Math.abs(Math.sin(clock * (d.speed / 8) + u.ph)) * (d.fly ? 3 : 4), lift = d.fly ? 16 : 0;
    let drop = 0; if (u.born > 0) drop = (u.born / 0.7) * 40;
    g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(u.x, u.y + d.r * 0.7, d.r * 0.9, d.r * 0.4, 0, 0, 7); g.fill();
    g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.ellipse(u.x, u.y + d.r * 0.5, d.r * 1.05, d.r * 0.5, 0, 0, 7); g.stroke();
    g.save(); g.translate(u.x, u.y - lift - bob - drop); const lunge = Math.sin(u.lunge * Math.PI) * 6; g.translate(u.face * lunge, 0); g.scale(u.face * -1 === -1 && false ? -1 : 1, 1);
    emoji(d.e, 0, 0, d.size, u.born > 0 ? 0.6 : 1);
    if (u.flash > 0) { g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.arc(0, 0, d.r + 3, 0, 7); g.fill(); }
    g.restore();
    if (u.hp < u.max) { const w = Math.max(18, d.r * 2.2), y = u.y - lift - d.size / 2 - 8; g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(u.x - w / 2, y, w, 4); g.fillStyle = col; g.fillRect(u.x - w / 2, y, w * (u.hp / u.max), 4); }
  }
  function proj(p) {
    if (p.type === "fire") {
      const t = p.t, x = p.sx + (p.tx - p.sx) * t, y = p.sy + (p.ty - p.sy) * t - Math.sin(t * Math.PI) * 110;
      g.strokeStyle = "rgba(255,150,40,.5)"; g.lineWidth = 6; g.beginPath(); g.moveTo(x - (p.tx - p.sx) * 0.1, y + 30); g.lineTo(x, y); g.stroke();
      emoji("☄️", x, y, 30); g.strokeStyle = "rgba(255,120,30,.45)"; g.setLineDash([5, 5]); g.beginPath(); g.arc(p.tx, p.ty, p.radius, 0, 7); g.stroke(); g.setLineDash([]); return;
    }
    const tg = p.tgt; if (!tg) return; const tx = tg.x, ty = tg.y - (tg.d && tg.d.fly ? 16 : 0), x = p.sx + (tx - p.sx) * p.t, y = p.sy + (ty - p.sy) * p.t - Math.sin(p.t * Math.PI) * (p.type === "arrow" ? 8 : 4);
    if (p.type === "arrow") { const a = Math.atan2(ty - p.sy, tx - p.sx); g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = "#f5e6c4"; g.lineWidth = 2; g.beginPath(); g.moveTo(-7, 0); g.lineTo(5, 0); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(8, 0); g.lineTo(3, -3); g.lineTo(3, 3); g.fill(); g.restore(); }
    else { const c = p.type === "orb" ? "#c77dff" : "#ff9f43"; g.save(); g.shadowColor = c; g.shadowBlur = 14; g.fillStyle = c; g.beginPath(); g.arc(x, y, p.type === "orb" ? 6 : 5, 0, 7); g.fill(); g.restore(); }
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); if (shake > 0.4) g.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
    g.drawImage(bg, 0, 0, W, H); river();
    for (const e of ["🌲", "🌲", "🪨", "🌲"]) void e;
    emoji("🌲", 30, 235, 22); emoji("🌲", 330, 330, 22); emoji("🪨", 28, 330, 16); emoji("🪨", 332, 238, 16); emoji("🌲", 30, 170, 20); emoji("🌲", 330, 390, 20);
    // deploy zone hint
    const sel = selected >= 0 ? CARDS[me.hand[selected]] : null;
    if (sel && sel.kind === "unit") { g.fillStyle = "rgba(58,160,255,.14)"; g.fillRect(16, RIVER + 24, W - 32, H - RIVER - 46); g.strokeStyle = "rgba(58,160,255,.5)"; g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeRect(16, RIVER + 24, W - 32, H - RIVER - 46); g.setLineDash([]); }
    for (const t of towers) tower(t);
    for (const u of [...units].sort((a, b) => a.y - b.y)) unit(u);
    for (const p of projs) proj(p);
    for (const f of fx) {
      if (f.k === "p") { g.globalAlpha = Math.max(0, f.life); g.fillStyle = f.col; g.beginPath(); g.arc(f.x, f.y, f.s * f.life, 0, 7); g.fill(); g.globalAlpha = 1; }
      else if (f.k === "ring") { g.globalAlpha = Math.max(0, f.life); g.strokeStyle = f.col; g.lineWidth = f.w * f.life; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.stroke(); g.globalAlpha = 1; }
      else { g.globalAlpha = Math.min(1, f.life * 1.6); g.fillStyle = f.col; g.font = `900 ${f.s}px ${EMOJI}`; g.textAlign = "center"; g.shadowColor = "#000"; g.shadowBlur = 4; g.fillText(f.t, f.x, f.y); g.shadowBlur = 0; g.globalAlpha = 1; }
    }
    // placement ghost
    if (sel && ptr && ptr.inside) {
      const ok = validSpot(0, ptr.x, ptr.y, sel.kind === "spell");
      if (sel.kind === "spell") { g.strokeStyle = "rgba(255,150,40,.9)"; g.lineWidth = 3; g.beginPath(); g.arc(ptr.x, ptr.y, sel.radius, 0, 7); g.stroke(); g.fillStyle = "rgba(255,120,30,.18)"; g.fill(); emoji(sel.e, ptr.x, ptr.y, 26); }
      else { g.globalAlpha = ok ? 0.85 : 0.3; emoji(sel.e, ptr.x, ptr.y - 6, sel.size); g.globalAlpha = 1; g.strokeStyle = ok ? BLUE : "#ff4d5e"; g.lineWidth = 3; g.beginPath(); g.ellipse(ptr.x, ptr.y + 8, 14, 7, 0, 0, 7); g.stroke(); }
    }
    g.restore();
    if (countdown > 0) { g.fillStyle = "rgba(10,8,30,.55)"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.font = "900 90px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "#7c5cff"; g.shadowBlur = 24; g.fillText(pn(Math.ceil(countdown - 0.2) || 1), W / 2, H / 2); g.shadowBlur = 0; g.font = "800 16px system-ui"; g.fillText(`${botName} در برابر تو`, W / 2, H / 2 + 70); }
    if (banner) { const a = Math.min(1, banner.life * 2), s = 0.8 + 0.2 * Math.min(1, (1 - banner.life) * 6 + 0.5); g.save(); g.globalAlpha = over ? 1 : a; g.translate(W / 2, H / 2 - 20); g.scale(s, s); g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(-W, -34, W * 2, 68); g.fillStyle = banner.col; g.font = "900 36px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "#000"; g.shadowBlur = 8; g.fillText(banner.t, 0, 2); g.restore(); }
  }

  function loop(ts) { if (!alive) return; acc += Math.min(60, ts - (last || ts)); last = ts; while (acc >= 1000 / 60) { acc -= 1000 / 60; step(1 / 60); } uiUpdate(); draw(); raf = requestAnimationFrame(loop); }

  // ---------- input
  const move = (e) => { ptr = mapPtr(e); };
  const up = (e) => {
    if (!dragging) return; dragging = false; ptr = mapPtr(e);
    if (selected >= 0 && ptr.inside && !over) { if (!play(0, selected, ptr.x, ptr.y)) { sfx.lose(); say(ptr.x, ptr.y, me.elixir < CARDS[me.hand[selected]].cost ? "الیکسیر کمه!" : "اینجا نه!", "#ff9aa5", 14); } }
  };
  cv.addEventListener("pointerdown", (e) => { if (selected < 0 || over || countdown > 0) return; ptr = mapPtr(e); dragging = false; if (!play(0, selected, ptr.x, ptr.y)) { sfx.lose(); say(ptr.x, ptr.y, me.elixir < CARDS[me.hand[selected]].cost ? "الیکسیر کمه!" : "اینجا نه!", "#ff9aa5", 14); } });
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  host.style.touchAction = "none"; cv.style.touchAction = "none";
  setCrowns(); paintHand(); raf = requestAnimationFrame(loop);
  window.__royale = { units: () => units.map((u) => [u.key, u.team, Math.round(u.x), Math.round(u.y), Math.round(u.hp), u.tgt ? (u.tgt.kind || u.tgt.key) : null]), play: (slot, x, y) => play(0, slot, x, y), state: () => ({ crowns, timeLeft, units: units.length, elixir: me.elixir, over, towers: towers.map((t) => Math.round(t.hp)) }), skip: (s) => { countdown = 0; timeLeft = s ?? timeLeft; } };
  return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
}
