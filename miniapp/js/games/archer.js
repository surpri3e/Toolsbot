import { sfx, confetti, fa } from "../core/fx.js";
import { el, shell } from "./common.js";

// Apple Archer: pull the bow back, aim, release. Hit the apple on the volunteer's head; a miss or a graze costs a heart.
const W = 360, H = 560, GROUND = 470, BX = 52, BY = 400, G = 430, VMAX = 560, BEST = "rg_archer_best";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = Math.random;

export function mount(host, ctx) {
  const sh = shell(host, "تیرکمان و سیب");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch {}
  const info = el(`<div class="ballz-info"><span>امتیاز <b id="ar-s">۰</b></span><span>مرحله <b id="ar-l">۱</b></span><span>جان <b id="ar-h">❤❤❤</b></span><span>رکورد <b id="ar-b">${fa(best)}</b></span></div>`);
  const cv = el(`<canvas class="archer"></canvas>`), hint = el(`<div class="hint">عقب بکش، نشانه بگیر و رها کن؛ سیب رو بزن، نه آدم رو!</div>`);
  sh.stage.append(info, cv, hint);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.aspectRatio = `${W}/${H}`;
  const g = cv.getContext("2d"), $ = (s) => info.querySelector(s);

  let level = 1, score = 0, lives = 3, hits = 0, streak = 0, alive = true, over = false, raf = 0, last = 0, clock = 0;
  let arrow = null, stuck = [], parts = [], texts = [], pull = null, shake = 0, cooldown = 0, mood = "scared", moodT = 0, flinch = 0, halves = [], clouds = [], wind = 0, shot = false;
  const P = { x: 280, base: 280, amp: 0, sp: 1, r: 13, ph: 0 };   // volunteer
  clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 90 + rnd() * 40, y: 40 + rnd() * 120, s: 0.7 + rnd() * 0.8, v: 3 + rnd() * 5 }));

  function setup() {
    P.base = 235 + Math.min(85, level * 10 + rnd() * 20); P.x = P.base;
    P.r = Math.max(6.5, 14 - level * 0.55); P.amp = level >= 3 ? Math.min(34, (level - 2) * 7) : 0; P.sp = 0.8 + level * 0.12; P.ph = rnd() * 6;
    wind = level >= 2 ? (rnd() < 0.5 ? -1 : 1) * Math.min(1, 0.2 + level * 0.09) * (0.5 + rnd() * 0.5) : 0;
    mood = "scared"; shot = false; arrow = null; halves = [];
  }
  const head = () => ({ x: P.x, y: GROUND - 82 });
  const apple = () => ({ x: P.x, y: GROUND - 82 - 18 });
  const hud = () => { $("#ar-s").textContent = fa(score); $("#ar-l").textContent = fa(level); $("#ar-h").textContent = "❤".repeat(lives) + "♡".repeat(3 - lives); };

  // aiming: drag anywhere, the arrow flies opposite to the pull (like a slingshot)
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  const aimOf = () => { if (!pull) return null; const dx = pull.a.x - pull.c.x, dy = pull.a.y - pull.c.y, d = Math.hypot(dx, dy); const ang = clamp(Math.atan2(dy, dx), -1.25, 0.9), pw = clamp(d / 110, 0, 1); return { ang, pw, d }; };
  cv.addEventListener("pointerdown", (e) => { if (over || arrow || cooldown > 0) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} const p = pos(e); pull = { a: p, c: p }; sfx.tap?.(); });
  cv.addEventListener("pointermove", (e) => { if (pull) pull.c = pos(e); });
  const release = () => { if (!pull) return; const a = aimOf(); pull = null; if (!a || a.pw < 0.12) return; fire(a); };
  cv.addEventListener("pointerup", release); cv.addEventListener("pointercancel", () => { pull = null; });

  function fire(a) {
    const v = VMAX * (0.25 + 0.75 * a.pw);
    arrow = { x: BX + 10, y: BY, vx: Math.cos(a.ang) * v, vy: Math.sin(a.ang) * v, tr: [], t: 0 }; shot = true; sfx.roll?.(); shake = 2;
  }
  const ax = () => wind * 55;
  function traj(a) { const v = VMAX * (0.25 + 0.75 * a.pw); let x = BX + 10, y = BY, vx = Math.cos(a.ang) * v, vy = Math.sin(a.ang) * v; const pts = [], n = Math.max(10, 34 - level * 2); for (let i = 0; i < n * 3; i++) { vx += ax() * 0.012; vy += G * 0.012; x += vx * 0.012; y += vy * 0.012; if (i % 3 === 2) pts.push({ x, y }); if (y > GROUND || x > W) break; } return pts.slice(0, n); }

  function endShot(kind, ar) {
    if (kind === "apple") {
      hits++; streak++; const bonus = Math.round((P.x - 235) / 2) + (streak > 1 ? streak * 25 : 0) + (wind ? 40 : 0) + (P.amp ? 30 : 0), gain = 100 + bonus; score += gain; mood = "happy"; moodT = 1.6; sfx.win?.();
      const a = apple(); halves = [{ x: a.x, y: a.y, vx: -60, vy: -120, r: -3, s: -1 }, { x: a.x, y: a.y, vx: 60, vy: -140, r: 3, s: 1 }];
      for (let i = 0; i < 26; i++) parts.push({ x: a.x, y: a.y, vx: (rnd() - 0.5) * 220, vy: -rnd() * 200, l: 1, c: i % 3 ? "#ff4d5e" : "#ffe9c2", s: 2 + rnd() * 3 });
      texts.push({ x: a.x, y: a.y - 30, t: `+${fa(gain)}${streak > 1 ? ` ×${fa(streak)}` : ""}`, l: 1.2 }); if (streak >= 3) confetti();
      if (hits % 2 === 0) { level++; texts.push({ x: W / 2, y: 170, t: "مرحله " + fa(level), l: 1.6 }); }
    } else {
      streak = 0; lives--; shake = 7; sfx.lose?.();
      if (kind === "body") { mood = "ouch"; moodT = 1.4; flinch = 1; texts.push({ x: P.x, y: GROUND - 130, t: "آخ! 😖", l: 1.3 }); }
      else { mood = "relief"; moodT = 1.2; texts.push({ x: clamp(ar.x, 30, 330), y: clamp(ar.y, 60, GROUND - 20) - 12, t: "خطا!", l: 1 }); }
    }
    hud(); arrow = null; cooldown = kind === "apple" ? 1.5 : 1.1;
    if (lives <= 0) return gameOver();
  }
  function gameOver() {
    over = true; if (score > best) { best = score; try { localStorage.setItem(BEST, String(best)); } catch {} $("#ar-b").textContent = fa(best); }
    setTimeout(() => alive && ctx.finish(hits >= 8 ? "win" : "loss", { reward: Math.min(120, Math.floor(score / 40)) }), 1300);
  }

  function update(dt) {
    clock += dt; for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 60) c.x = -60; }
    P.x = P.base + Math.sin(clock * P.sp) * P.amp; moodT = Math.max(0, moodT - dt); flinch = Math.max(0, flinch - dt * 2); shake *= 0.86;
    if (moodT === 0 && mood !== "scared" && !over) mood = "scared";
    if (cooldown > 0) { cooldown -= dt; if (cooldown <= 0 && !over) { stuck = []; if (halves.length || shot) setup(); } }
    if (arrow) {
      const steps = 4; for (let s = 0; s < steps && arrow; s++) {
        const h = dt / steps; arrow.vx += ax() * h; arrow.vy += G * h; arrow.x += arrow.vx * h; arrow.y += arrow.vy * h; arrow.t += h;
        const tip = { x: arrow.x + Math.cos(Math.atan2(arrow.vy, arrow.vx)) * 14, y: arrow.y + Math.sin(Math.atan2(arrow.vy, arrow.vx)) * 14 };
        if (s === 0) arrow.tr.push({ x: arrow.x, y: arrow.y }); if (arrow.tr.length > 18) arrow.tr.shift();
        const a = apple(), hd = head();
        if (Math.hypot(tip.x - a.x, tip.y - a.y) <= P.r + 2) { stuck.push({ ...arrow, ang: Math.atan2(arrow.vy, arrow.vx) }); return void endShot("apple", arrow); }
        const inHead = Math.hypot(tip.x - hd.x, tip.y - hd.y) < 15, inBody = tip.x > P.x - 15 && tip.x < P.x + 15 && tip.y > GROUND - 70 && tip.y < GROUND - 3;
        if (inHead || inBody) { stuck.push({ ...arrow, ang: Math.atan2(arrow.vy, arrow.vx) }); return void endShot("body", arrow); }
        if (arrow.y >= GROUND || arrow.x > W + 20 || arrow.x < -20 || arrow.y < -200) { const ar = { ...arrow, y: Math.min(GROUND, arrow.y) }; stuck.push({ ...ar, ang: Math.atan2(arrow.vy, arrow.vx) }); for (let i = 0; i < 8; i++) parts.push({ x: ar.x, y: GROUND, vx: (rnd() - 0.5) * 90, vy: -rnd() * 90, l: 0.7, c: "#a6824a", s: 2 }); return void endShot("miss", ar); }
      }
    }
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; p.l -= dt * 1.5; } parts = parts.filter((p) => p.l > 0);
    for (const t of texts) t.l -= dt * 0.8; texts = texts.filter((t) => t.l > 0);
    for (const hv of halves) { hv.x += hv.vx * dt; hv.y += hv.vy * dt; hv.vy += 600 * dt; hv.rot = (hv.rot || 0) + hv.r * dt * 3; }
  }

  // ---------- drawing
  function ell(x, y, rx, ry, c, line = 1.8) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); if (line) { g.strokeStyle = "#1b1230"; g.lineWidth = line; g.stroke(); } }
  function drawApple(x, y, r, rot = 0, half = 0) {
    g.save(); g.translate(x, y); g.rotate(rot);
    if (half) { g.beginPath(); g.rect(half < 0 ? -r - 2 : 0, -r - 8, r + 2, r * 2 + 12); g.clip(); }
    const gr = g.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r * 1.1); gr.addColorStop(0, "#ff8a8a"); gr.addColorStop(0.5, "#e8283c"); gr.addColorStop(1, "#a3121f");
    g.fillStyle = gr; g.beginPath(); g.arc(-r * 0.32, 0, r * 0.75, 0, 7); g.arc(r * 0.32, 0, r * 0.75, 0, 7); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.stroke();
    g.fillStyle = "rgba(255,255,255,.65)"; g.beginPath(); g.ellipse(-r * 0.4, -r * 0.35, r * 0.22, r * 0.12, -0.6, 0, 7); g.fill();
    g.strokeStyle = "#5a3a1a"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -r * 0.65); g.quadraticCurveTo(2, -r * 1.1, 5, -r * 1.2); g.stroke();
    g.fillStyle = "#4cc24a"; g.beginPath(); g.ellipse(r * 0.45, -r * 0.95, r * 0.42, r * 0.2, -0.5, 0, 7); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 1.4; g.stroke();
    if (half) { g.fillStyle = "#fff3d6"; g.fillRect(half < 0 ? r - 2 : -r, -r, 2.5, r * 2); }
    g.restore();
  }
  function drawArrow(x, y, ang, s = 1) {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
    g.strokeStyle = "#1b1230"; g.lineWidth = 4; g.beginPath(); g.moveTo(-18, 0); g.lineTo(14, 0); g.stroke(); g.strokeStyle = "#e9c98a"; g.lineWidth = 2; g.stroke();
    g.fillStyle = "#cfd6e8"; g.strokeStyle = "#1b1230"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(20, 0); g.lineTo(13, -4); g.lineTo(13, 4); g.closePath(); g.fill(); g.stroke();
    for (const k of [-1, 1]) { g.fillStyle = k > 0 ? "#ff4d5e" : "#ff8a96"; g.beginPath(); g.moveTo(-18, 0); g.lineTo(-24, k * 5); g.lineTo(-14, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-14, 0); g.lineTo(-20, k * 5); g.lineTo(-10, 0); g.closePath(); g.fill(); }
    g.restore();
  }
  function drawPerson() {
    const x = P.x, y = GROUND, fl = flinch * (rnd() - 0.5) * 6; g.save(); g.translate(fl, 0);
    ell(x, y + 2, 20, 5, "rgba(0,0,0,.28)", 0);
    // legs & shoes
    for (const s of [-1, 1]) { g.strokeStyle = "#1b1230"; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); g.moveTo(x + s * 6, y - 26); g.lineTo(x + s * 8, y - 6); g.stroke(); g.strokeStyle = "#3a4a9a"; g.lineWidth = 6; g.stroke(); ell(x + s * 10, y - 3, 8, 4, "#5a3a1a", 1.6); }
    // body
    g.fillStyle = "#ffb347"; g.beginPath(); g.roundRect(x - 15, y - 68, 30, 46, 9); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 2.2; g.stroke();
    g.fillStyle = "rgba(255,255,255,.28)"; g.fillRect(x - 12, y - 62, 5, 32); g.fillStyle = "#8a5a1a"; g.fillRect(x - 15, y - 40, 30, 4);
    // arms: down when scared, up when happy
    const up = mood === "happy" ? 1 : 0, wob = Math.sin(clock * 14) * 4 * up;
    for (const s of [-1, 1]) { g.strokeStyle = "#1b1230"; g.lineWidth = 8; g.beginPath(); g.moveTo(x + s * 14, y - 60); g.lineTo(x + s * (up ? 24 : 20), up ? y - 92 + wob * s : y - 36); g.stroke(); g.strokeStyle = "#ffb347"; g.lineWidth = 5; g.stroke(); ell(x + s * (up ? 24 : 20), up ? y - 94 + wob * s : y - 33, 4.5, 4.5, "#f2c6a0", 1.6); }
    // head
    const hd = head(); ell(hd.x, hd.y, 16, 16, "#f2c6a0", 2.2);
    g.fillStyle = "#5a3418"; g.beginPath(); g.arc(hd.x, hd.y - 4, 16.5, Math.PI * 1.02, Math.PI * 1.98); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.stroke();
    const eyeY = hd.y - 1;
    for (const s of [-1, 1]) {
      if (mood === "happy") { g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.beginPath(); g.arc(hd.x + s * 6, eyeY + 1, 3, Math.PI, 0); g.stroke(); }
      else if (mood === "ouch") { g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.beginPath(); g.moveTo(hd.x + s * 6 - 3, eyeY - 3); g.lineTo(hd.x + s * 6 + 3, eyeY + 3); g.moveTo(hd.x + s * 6 + 3, eyeY - 3); g.lineTo(hd.x + s * 6 - 3, eyeY + 3); g.stroke(); }
      else { ell(hd.x + s * 6, eyeY, 4, mood === "scared" ? 5 : 3.5, "#fff", 1.6); const lx = clamp((arrow ? arrow.x - hd.x : -20) / 30, -1, 1); ell(hd.x + s * 6 + lx * 1.5, eyeY + 0.5, 1.8, 1.8, "#1b1230", 0); g.strokeStyle = "#1b1230"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(hd.x + s * 10, eyeY - 8 + (mood === "scared" ? 0 : 2)); g.lineTo(hd.x + s * 3, eyeY - 6 - (mood === "scared" ? 2 : 0)); g.stroke(); }
    }
    g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.beginPath();
    if (mood === "happy") g.arc(hd.x, hd.y + 5, 6, 0.1, Math.PI - 0.1); else if (mood === "ouch") { g.ellipse(hd.x, hd.y + 8, 4, 3, 0, 0, 7); } else g.arc(hd.x, hd.y + 11, 4, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    if (mood === "scared") { const d = (clock * 20) % 14; g.fillStyle = "#8fd6ff"; g.beginPath(); g.ellipse(hd.x + 17, hd.y - 6 + d, 2.4, 3.6, 0, 0, 7); g.fill(); }
    if (!halves.length) drawApple(P.x, head().y - 18 + 1, P.r); // the apple
    g.restore();
  }
  function drawBow(ang, pw) {
    g.save(); g.translate(BX, BY); g.rotate(ang);
    g.strokeStyle = "#1b1230"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.arc(0, 0, 30, -1.15, 1.15); g.stroke(); g.strokeStyle = "#a8743f"; g.lineWidth = 4; g.stroke();
    g.fillStyle = "#6b3f1a"; g.beginPath(); g.roundRect(-3, -6, 7, 12, 3); g.fill();
    const px = 30 * Math.cos(1.15), py = 30 * Math.sin(1.15), nx = 12 - pw * 30;
    g.strokeStyle = "#f5ecd2"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, -py); g.lineTo(nx, 0); g.lineTo(px, py); g.stroke();
    if (!arrow) { g.save(); g.translate(nx + 22, 0); drawArrow(0, 0, 0, 1); g.restore(); }
    g.restore();
  }
  function drawArcher() {
    ell(BX - 14, GROUND + 2, 20, 5, "rgba(0,0,0,.28)", 0);
    g.fillStyle = "#2f8f4a"; g.beginPath(); g.roundRect(BX - 28, BY - 6, 22, 44, 8); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 2.2; g.stroke();
    for (const s of [0, 1]) { g.strokeStyle = "#1b1230"; g.lineWidth = 9; g.beginPath(); g.moveTo(BX - 24 + s * 10, BY + 34); g.lineTo(BX - 24 + s * 10, GROUND - 4); g.stroke(); g.strokeStyle = "#4a3a8a"; g.lineWidth = 6; g.stroke(); }
    ell(BX - 17, BY - 18, 13, 13, "#f2c6a0", 2.2); g.fillStyle = "#c0392b"; g.beginPath(); g.moveTo(BX - 32, BY - 22); g.lineTo(BX - 17, BY - 40); g.lineTo(BX - 2, BY - 22); g.closePath(); g.fill(); g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.stroke();
    g.fillStyle = "#1b1230"; g.beginPath(); g.arc(BX - 11, BY - 19, 1.8, 0, 7); g.fill();
    g.strokeStyle = "#1b1230"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(BX - 12, BY + 4); g.lineTo(BX + 6, BY - 2); g.stroke(); g.strokeStyle = "#2f8f4a"; g.lineWidth = 4; g.stroke();
  }
  function scene() {
    const sky = g.createLinearGradient(0, 0, 0, GROUND); sky.addColorStop(0, "#2a1f7a"); sky.addColorStop(0.55, "#8d5bd6"); sky.addColorStop(1, "#ffb37a"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff3c0"; g.beginPath(); g.arc(270, 300, 38, 0, 7); g.fill(); g.fillStyle = "rgba(255,243,192,.25)"; g.beginPath(); g.arc(270, 300, 62, 0, 7); g.fill();
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + 0.4 * Math.abs(Math.sin(clock + i))})`; g.fillRect((i * 97) % W, (i * 53) % 200, 1.6, 1.6); }
    for (const c of clouds) { g.fillStyle = "rgba(255,255,255,.55)"; for (const [dx, dy, r] of [[0, 0, 14], [14, -5, 18], [32, 0, 14], [16, 5, 14]]) { g.beginPath(); g.arc(c.x + dx * c.s, c.y + dy * c.s, r * c.s, 0, 7); g.fill(); } }
    g.fillStyle = "#4a3a8a"; g.beginPath(); g.moveTo(0, GROUND - 100); g.lineTo(70, GROUND - 190); g.lineTo(140, GROUND - 110); g.lineTo(220, GROUND - 230); g.lineTo(300, GROUND - 120); g.lineTo(360, GROUND - 170); g.lineTo(360, GROUND); g.lineTo(0, GROUND); g.fill();
    g.fillStyle = "#3a8a4a"; g.beginPath(); g.moveTo(0, GROUND - 40); g.quadraticCurveTo(90, GROUND - 90, 180, GROUND - 40); g.quadraticCurveTo(270, GROUND - 85, 360, GROUND - 35); g.lineTo(360, GROUND); g.lineTo(0, GROUND); g.fill();
    const gg = g.createLinearGradient(0, GROUND, 0, H); gg.addColorStop(0, "#5cc24a"); gg.addColorStop(1, "#2a7a3a"); g.fillStyle = gg; g.fillRect(0, GROUND, W, H - GROUND);
    g.strokeStyle = "#1b1230"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, GROUND); g.lineTo(W, GROUND); g.stroke();
    for (let x = 14; x < W; x += 34) { g.fillStyle = "#2a7a3a"; g.fillRect(x, GROUND + 14 + ((x * 7) % 30), 10, 2); }
    // distance markers
    g.fillStyle = "rgba(255,255,255,.35)"; g.font = "700 9px system-ui"; g.textAlign = "center"; for (const m of [150, 220, 290]) { g.fillRect(m, GROUND + 4, 1.5, 8); }
    // wind flag
    const fx = 180, fy = 36; g.strokeStyle = "#1b1230"; g.lineWidth = 3; g.beginPath(); g.moveTo(fx, fy + 40); g.lineTo(fx, fy); g.stroke();
    const len = 8 + Math.abs(wind) * 40, dir = wind >= 0 ? 1 : -1; g.fillStyle = wind === 0 ? "#cfd6e8" : "#ffe28a"; g.beginPath(); g.moveTo(fx, fy); for (let i = 0; i <= 10; i++) g.lineTo(fx + dir * (len * i / 10), fy + 3 + Math.sin(clock * 6 - i * 0.7) * (2 + Math.abs(wind) * 3)); for (let i = 10; i >= 0; i--) g.lineTo(fx + dir * (len * i / 10), fy + 15 + Math.sin(clock * 6 - i * 0.7) * (2 + Math.abs(wind) * 3)); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.font = "700 10px system-ui"; g.textAlign = "center"; g.fillText(wind === 0 ? "بدون باد" : "باد " + (wind > 0 ? "→" : "←") + " " + fa(Math.round(Math.abs(wind) * 10)), fx, fy + 56);
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); const sx = shake > 0.3 ? (rnd() - 0.5) * shake : 0, sy = shake > 0.3 ? (rnd() - 0.5) * shake : 0; g.save(); g.translate(sx, sy);
    scene(); drawArcher(); drawPerson();
    for (const hv of halves) drawApple(hv.x, hv.y, P.r, hv.rot || 0, hv.s);
    for (const s of stuck) drawArrow(s.x, Math.min(s.y, GROUND), s.ang);
    const a = aimOf(); let ang = -0.15; if (a) { ang = a.ang; const pts = traj(a); pts.forEach((p, i) => { const f = 1 - i / pts.length; g.fillStyle = `rgba(255,255,255,${0.15 + 0.7 * f})`; g.beginPath(); g.arc(p.x, p.y, 1.4 + 2 * f, 0, 7); g.fill(); }); g.fillStyle = "rgba(255,255,255,.85)"; g.font = "800 11px system-ui"; g.textAlign = "left"; g.fillText(fa(Math.round(a.pw * 100)) + "٪", BX - 4, BY + 56); g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(BX - 4, BY + 60, 60, 5); g.fillStyle = a.pw > 0.8 ? "#ff6b7a" : "#7dffb0"; g.fillRect(BX - 4, BY + 60, 60 * a.pw, 5); }
    if (arrow) { for (let i = 0; i < arrow.tr.length; i++) { const f = i / arrow.tr.length; g.fillStyle = `rgba(255,255,255,${f * 0.4})`; g.beginPath(); g.arc(arrow.tr[i].x, arrow.tr[i].y, 1 + f * 2, 0, 7); g.fill(); } drawArrow(arrow.x, arrow.y, Math.atan2(arrow.vy, arrow.vx)); } else if (!over) drawBow(ang, a ? a.pw : 0.1);
    if (arrow) drawBow(ang, 0);
    for (const p of parts) { g.globalAlpha = Math.max(0, p.l); g.fillStyle = p.c; g.fillRect(p.x, p.y, p.s, p.s); } g.globalAlpha = 1;
    for (const t of texts) { g.globalAlpha = Math.min(1, t.l); g.font = "900 20px system-ui"; g.textAlign = "center"; g.lineWidth = 5; g.strokeStyle = "#1b1230"; g.strokeText(t.t, t.x, t.y - (1.3 - t.l) * 34); g.fillStyle = "#ffe28a"; g.fillText(t.t, t.x, t.y - (1.3 - t.l) * 34); g.globalAlpha = 1; }
    if (over) { g.fillStyle = "rgba(8,4,30,.6)"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.font = "900 32px system-ui"; g.textAlign = "center"; g.fillText("پایان بازی", W / 2, H / 2); }
    g.restore();
  }
  function frame(now) { if (!alive) return; raf = requestAnimationFrame(frame); const dt = Math.min(0.04, (now - (last || now)) / 1000); last = now; update(dt); draw(); }
  setup(); hud(); raf = requestAnimationFrame(frame);
  window.__archer = { state: () => ({ score, level, lives, hits, over, wind, apple: apple(), r: P.r, arrow: !!arrow }), shoot: (ang, pw) => { if (!arrow && cooldown <= 0) fire({ ang, pw }); }, aimFor: () => { let best = null; for (let a = -1.2; a < 0.8; a += 0.004) for (let pw = 0.3; pw <= 1; pw += 0.01) { const pts = traj({ ang: a, pw }), ap = apple(); const d = Math.min(...pts.map((p) => Math.hypot(p.x - ap.x, p.y - ap.y))); if (!best || d < best.d) best = { ang: a, pw, d }; } return best; } };
  return () => { alive = false; cancelAnimationFrame(raf); };
}
