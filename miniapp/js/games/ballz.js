import { sfx, confetti, fa } from "../core/fx.js";
import { el, shell } from "./common.js";

// Ballz: aim with a drag, fire a stream of balls at numbered bricks; every round the wall moves down one row.
const COLS = 7, CELL = 50, W = COLS * CELL, ROWS = 9, FLOOR = ROWS * CELL + 50, H = FLOOR + 60, R = 7, SPEED = 12;
const BEST = "rg_ballz_best";
// colour ramp by brick strength (cool -> hot)
const STOPS = [[0, [64, 224, 255]], [8, [90, 140, 255]], [20, [150, 100, 255]], [40, [255, 95, 190]], [70, [255, 150, 70]], [110, [255, 80, 80]]];
function tint(hp) {
  let a = STOPS[0], b = STOPS[STOPS.length - 1];
  for (let i = 0; i < STOPS.length - 1; i++) if (hp >= STOPS[i][0] && hp <= STOPS[i + 1][0]) { a = STOPS[i]; b = STOPS[i + 1]; break; }
  const t = Math.max(0, Math.min(1, (hp - a[0]) / (b[0] - a[0] || 1)));
  return a[1].map((v, i) => Math.round(v + (b[1][i] - v) * t));
}
const rgb = (c, l = 0, a = 1) => `rgba(${c.map((v) => Math.max(0, Math.min(255, Math.round(v + l)))).join(",")},${a})`;

export function mount(host, ctx) {
  const sh = shell(host, "توپ‌باز");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch {}
  const info = el(`<div class="ballz-info"><span>مرحله <b id="bz-r">۱</b></span><span>توپ <b id="bz-b">۱</b></span><span>رکورد <b id="bz-best">${fa(best)}</b></span></div>`);
  const cv = el(`<canvas class="ballz"></canvas>`);
  const hint = el(`<div class="hint"></div>`);
  const ff = el(`<button class="btn ghost bz-ff" hidden>⏩ سریع‌تر</button>`);
  sh.stage.append(info, cv, ff, hint);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.aspectRatio = `${W}/${H}`;
  const g = cv.getContext("2d");
  const $ = (id) => info.querySelector(id);
  const AIM_HINT = "۳۶۰ درجه؛ هرجای صفحه رو لمس کن و بکش، رها کنی شلیک می‌شه";
  const skin = ctx.ball || { c1: "#fff", c2: "#8fd6ff", trail: [160, 210, 255] };
  let aimA = -Math.PI / 2, recoil = 0;

  let round = 1, count = 1, launcherX = W / 2, over = false, alive = true, phase = "aim";
  let bricks = [], picks = [], balls = [], parts = [], rings = [], texts = [], stars = [];
  let toFire = 0, fireTimer = 0, landedX = null, extra = 0, aim = null, fast = 1, tFire = 0, raf = 0, last = 0, acc = 0, endDelay = 0;
  let shake = 0, banner = 0, flashRed = 0, muzzle = 0, vel = { vx: 0, vy: -SPEED }, clock = 0, lastSfx = 0, broke = 0;
  const rnd = Math.random;
  for (let i = 0; i < 46; i++) stars.push({ x: rnd() * W, y: rnd() * H, s: 0.5 + rnd() * 1.6, v: 0.04 + rnd() * 0.12, p: rnd() * 6 });

  const spawnRow = () => {
    const cells = [...Array(COLS).keys()].sort(() => rnd() - 0.5);
    const nb = 2 + Math.floor(rnd() * 3);
    cells.slice(0, nb).forEach((c) => {
      const hp = Math.max(1, Math.round(round * (rnd() < 0.2 ? 2 : 1) * (0.8 + rnd() * 0.5)));
      bricks.push({ c, r: 0, hp, y: -CELL, pop: 0, flash: 0, a: 0 });
    });
    picks.push({ c: cells[nb], r: 0, y: -CELL, ph: rnd() * 6 });
  };
  spawnRow(); banner = 1; hint.textContent = AIM_HINT;
  const setInfo = () => { $("#bz-r").textContent = fa(round); $("#bz-b").textContent = fa(count); };

  const burst = (x, y, col, n = 12, sp = 3.4) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = (0.4 + rnd()) * sp; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.6, life: 1, d: 0.025 + rnd() * 0.03, s: 1.5 + rnd() * 3, col }); } };
  const tone = () => { if (clock - lastSfx > 3) { lastSfx = clock; sfx.tap(); } };

  // any touch point gives a direction; points below the launcher fire at the shallowest angle on that side
  // full 360 aiming: any touch direction works; near-horizontal shots are nudged slightly upward so they always return
  const angleTo = (dx, dy) => { let a = Math.atan2(dy, dx); if (Math.abs(Math.sin(a)) < 0.035) a = Math.cos(a) >= 0 ? -0.035 : -Math.PI + 0.035; return a; };
  function fire() {
    if (!aim || phase !== "aim") return;
    const dx = aim.x - launcherX, dy = aim.y - (FLOOR - R);
    const a = angleTo(dx, dy);
    vel = { vx: Math.cos(a) * SPEED, vy: Math.sin(a) * SPEED };
    aimA = a; toFire = count; fireTimer = 0; landedX = null; extra = 0; broke = 0; phase = "fire"; tFire = 0; fast = 1; aim = null; sfx.tap();
    hint.textContent = "";
  }

  function endRound() {
    phase = "wait"; balls = [];
    count += extra; if (extra) { sfx.win?.(); texts.push({ x: landedX ?? launcherX, y: FLOOR - 26, t: `+${fa(extra)} توپ`, life: 1, col: "#7dffb0" }); }
    launcherX = landedX ?? launcherX; ff.hidden = true; fast = 1;
    bricks.forEach((b) => b.r++); picks.forEach((p) => p.r++);
    picks = picks.filter((p) => p.r < ROWS);
    if (bricks.some((b) => b.r >= ROWS)) return gameOver();
    if (round === 10 && ctx.stageLocked) return stageStop();
    round++; spawnRow(); setInfo(); banner = 1;
    phase = "aim"; hint.textContent = AIM_HINT;
  }

  function stageStop() {
    over = true; phase = "over"; sfx.win(); confetti();
    if (round > best) { best = round; try { localStorage.setItem(BEST, String(best)); } catch {} $("#bz-best").textContent = fa(best); }
    hint.textContent = "🔒 مرحله‌ی بعد قفله؛ یه دوست رو دعوت کن (از فروشگاه یا پروفایل) تا ادامه بدی";
    ctx.toast?.("🔒 برای مرحله‌ی ۱۱ باید یه دوست دعوت کنی");
    setTimeout(() => alive && ctx.finish("win", { reward: 50 }), 2200);
  }

  function gameOver() {
    over = true; phase = "over"; flashRed = 1; shake = 14;
    if (round > best) { best = round; try { localStorage.setItem(BEST, String(best)); } catch {} $("#bz-best").textContent = fa(best); }
    round >= 10 ? (sfx.win(), confetti()) : sfx.lose();
    hint.textContent = `بازی تموم شد؛ تا مرحله ${fa(round)} رسیدی`;
    setTimeout(() => alive && ctx.finish(round >= 10 ? "win" : "loss", { reward: Math.min(120, round * 5) }), 1400);
  }

  function step() {
    clock++;
    if (phase === "fire") {
      tFire++;
      if (toFire > 0 && --fireTimer <= 0) { balls.push({ x: launcherX, y: FLOOR - R, vx: vel.vx, vy: vel.vy, tr: [], fresh: true }); toFire--; fireTimer = 4; muzzle = 1; recoil = 1; burst(launcherX + Math.cos(aimA) * 18, FLOOR - R + Math.sin(aimA) * 18, skin.trail, 4, 2.6); }
      if (tFire === 480) ff.hidden = false;
    }
    for (const b of balls) {
      if (b.done) { if (landedX !== null) b.x += (landedX - b.x) * 0.22; continue; }
      b.tr.push(b.x, b.y); if (b.tr.length > 14) b.tr.splice(0, 2);
      for (let s = 0; s < 2; s++) {
        b.x += b.vx / 2; b.y += b.vy / 2;
        if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); }
        if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); }
        if (Math.abs(b.vy) < 1) b.vy = b.vy < 0 ? -1 : 1;
        if (b.y >= FLOOR - R && b.vy > 0 && b.fresh) { b.vy = -b.vy; b.fresh = false; b.y = FLOOR - R - 1; burst(b.x, FLOOR - 2, skin.trail, 3, 2); }
        else if (b.y >= FLOOR - R && b.vy > 0) { b.done = true; b.y = FLOOR - R; if (landedX === null) landedX = Math.max(R, Math.min(W - R, b.x)); burst(b.x, FLOOR - 2, [255, 255, 255], 3, 1.4); break; }
        for (let i = bricks.length - 1; i >= 0; i--) {
          const k = bricks[i], x0 = k.c * CELL + 2, y0 = k.r * CELL + 2, x1 = x0 + CELL - 4, y1 = y0 + CELL - 4;
          const cx = Math.max(x0, Math.min(b.x, x1)), cy = Math.max(y0, Math.min(b.y, y1));
          const dx = b.x - cx, dy = b.y - cy;
          if (dx * dx + dy * dy < R * R) {
            if (Math.abs(dx) > Math.abs(dy)) { b.vx = dx > 0 ? Math.abs(b.vx) : -Math.abs(b.vx); b.x += dx > 0 ? 1 : -1; }
            else { b.vy = dy > 0 ? Math.abs(b.vy) : -Math.abs(b.vy); b.y += dy > 0 ? 1 : -1; }
            k.hp--; k.flash = 7; k.pop = 1; tone(); burst(cx, cy, tint(k.hp + 1), 3, 2);
            if (k.hp <= 0) {
              bricks.splice(i, 1); sfx.home(); shake = Math.min(7, shake + 3); broke++;
              const col = tint(k.hp + 5); burst(k.c * CELL + CELL / 2, k.r * CELL + CELL / 2, col, 16, 4.2);
              rings.push({ x: k.c * CELL + CELL / 2, y: k.r * CELL + CELL / 2, r: 6, life: 1, col });
            }
            break;
          }
        }
        for (let i = picks.length - 1; i >= 0; i--) {
          const p = picks[i], px = p.c * CELL + CELL / 2, py = p.r * CELL + CELL / 2;
          if (Math.hypot(b.x - px, b.y - py) < 16) { picks.splice(i, 1); extra++; sfx.coin?.(); burst(px, py, [125, 255, 176], 14, 3.4); rings.push({ x: px, y: py, r: 8, life: 1, col: [125, 255, 176] }); }
        }
      }
    }
    if (phase === "fire" && toFire === 0 && balls.length && balls.every((b) => b.done)) { if (++endDelay > 14) { endDelay = 0; endRound(); } }
    // visual-only updates
    for (const k of bricks) { k.y += (k.r * CELL - k.y) * 0.18; k.a = Math.min(1, k.a + 0.06); if (k.pop > 0) k.pop = Math.max(0, k.pop - 0.07); if (k.flash > 0) k.flash--; }
    for (const p of picks) p.y += (p.r * CELL - p.y) * 0.18;
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= p.d; }
    parts = parts.filter((p) => p.life > 0);
    for (const r of rings) { r.r += 2.6; r.life -= 0.05; } rings = rings.filter((r) => r.life > 0);
    for (const t of texts) { t.y -= 0.6; t.life -= 0.02; } texts = texts.filter((t) => t.life > 0);
    shake *= 0.86; muzzle *= 0.85; recoil *= 0.82; flashRed *= 0.96; banner = Math.max(0, banner - 0.012);
    for (const s of stars) { s.y += s.v; if (s.y > H) { s.y = 0; s.x = rnd() * W; } }
  }

  // Straight aim line up to the first brick or wall; a downward aim bounces once off the floor.
  function trace(a) {
    let x = launcherX + Math.cos(a) * 18, y = FLOOR - R + Math.sin(a) * 18, vx = Math.cos(a) * 4, vy = Math.sin(a) * 4, bounced = vy <= 0; const pts = [];
    for (let i = 0; i < 420; i++) {
      x += vx; y += vy;
      if (y >= FLOOR - R && !bounced) { vy = -vy; y = FLOOR - R; bounced = true; }
      if (x < R || x > W - R || y < R) return { pts, end: { x: Math.max(R, Math.min(W - R, x)), y: Math.max(R, y) }, hit: false };
      if (bricks.some((k) => x > k.c * CELL + 2 - R && x < k.c * CELL + CELL - 2 + R && y > k.r * CELL + 2 - R && y < k.r * CELL + CELL - 2 + R)) return { pts, end: { x, y }, hit: true };
      if (i % 4 === 0 && i > 3) pts.push({ x, y });
    }
    return { pts, end: null, hit: false };
  }

  function rr(x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const sx = shake > 0.3 ? (rnd() - 0.5) * shake : 0, sy = shake > 0.3 ? (rnd() - 0.5) * shake : 0;
    g.save(); g.translate(sx, sy);
    // backdrop
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#1b1458"); bg.addColorStop(0.6, "#120d3d"); bg.addColorStop(1, "#0a0728");
    g.fillStyle = bg; g.fillRect(-10, -10, W + 20, H + 20);
    for (const s of stars) { g.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.sin(clock * 0.04 + s.p)})`; g.fillRect(s.x, s.y, s.s, s.s); }
    const glow = g.createRadialGradient(W / 2, FLOOR, 10, W / 2, FLOOR, 260); glow.addColorStop(0, "rgba(124,92,255,.35)"); glow.addColorStop(1, "rgba(124,92,255,0)");
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
    for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(c * CELL, 0); g.lineTo(c * CELL, FLOOR); g.stroke(); }
    // danger line
    const near = bricks.some((k) => k.r >= ROWS - 2), pulse = 0.5 + 0.5 * Math.sin(clock * 0.15);
    g.strokeStyle = near ? `rgba(255,70,90,${0.45 + 0.4 * pulse})` : "rgba(255,95,162,.3)"; g.lineWidth = near ? 2.5 : 1.5; g.setLineDash([8, 7]);
    g.beginPath(); g.moveTo(0, ROWS * CELL); g.lineTo(W, ROWS * CELL); g.stroke(); g.setLineDash([]);
    // floor
    const fl = g.createLinearGradient(0, FLOOR - 2, 0, H); fl.addColorStop(0, "rgba(255,255,255,.25)"); fl.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fl; g.fillRect(0, FLOOR, W, H - FLOOR);
    g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(0, FLOOR - 1, W, 2);

    // bricks
    for (const k of bricks) {
      const col = tint(k.hp), sc = 1 - 0.12 * k.pop, s = (CELL - 6) * sc, x = k.c * CELL + 3 + (CELL - 6 - s) / 2, y = k.y + 3 + (CELL - 6 - s) / 2;
      g.globalAlpha = k.a;
      g.save(); g.shadowColor = rgb(col, 0, 0.7); g.shadowBlur = 14;
      const gr = g.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, rgb(col, k.flash ? 90 : 35)); gr.addColorStop(0.55, rgb(col, k.flash ? 50 : 0)); gr.addColorStop(1, rgb(col, k.flash ? 10 : -60));
      g.fillStyle = gr; rr(x, y, s, s, 10); g.fill(); g.restore();
      // bevel: top gloss + inner rim + bottom shade
      g.fillStyle = "rgba(255,255,255,.22)"; rr(x + 3, y + 3, s - 6, s * 0.38, 7); g.fill();
      g.strokeStyle = rgb(col, 90, 0.8); g.lineWidth = 1.5; rr(x + 1, y + 1, s - 2, s - 2, 9); g.stroke();
      g.fillStyle = "rgba(0,0,0,.22)"; rr(x + 4, y + s - 8, s - 8, 5, 3); g.fill();
      g.fillStyle = "#fff"; g.font = `900 ${k.hp > 99 ? 16 : 21}px system-ui,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 4; g.fillText(String(k.hp), x + s / 2, y + s / 2 + 1); g.shadowBlur = 0;
      g.globalAlpha = 1;
    }
    // +ball pickups
    for (const p of picks) {
      const px = p.c * CELL + CELL / 2, py = p.y + CELL / 2, w = 1 + 0.12 * Math.sin(clock * 0.12 + p.ph);
      g.save(); g.shadowColor = "#7dffb0"; g.shadowBlur = 16;
      g.strokeStyle = "#7dffb0"; g.lineWidth = 3; g.beginPath(); g.arc(px, py, 11 * w, 0, 7); g.stroke(); g.restore();
      g.fillStyle = "rgba(125,255,176,.18)"; g.beginPath(); g.arc(px, py, 11 * w, 0, 7); g.fill();
      g.fillStyle = "#c9ffe0"; g.font = "900 15px system-ui"; g.textAlign = "center"; g.fillText("+", px, py + 1);
      const a = clock * 0.06 + p.ph; g.fillStyle = "#fff"; g.beginPath(); g.arc(px + Math.cos(a) * 16, py + Math.sin(a) * 16, 1.8, 0, 7); g.fill();
    }
    // aim guide: clean dotted beam
    if (aim && phase === "aim") {
      const a = angleTo(aim.x - launcherX, aim.y - (FLOOR - R)); aimA = a;
      const t = trace(a);
      // a downward aim: show the real direction first (the ball bounces off the floor), then the rebound path
      if (Math.sin(a) > 0.05) { const lx0 = launcherX, ly0 = FLOOR - R; for (let k = 1; k <= 7; k++) { const d = 12 + k * 6, f = 1 - k / 8; g.fillStyle = `rgba(255,214,120,${0.25 + 0.6 * f})`; g.beginPath(); g.arc(lx0 + Math.cos(a) * d, ly0 + Math.sin(a) * d, 2.4 * f + 1, 0, 7); g.fill(); } }
      t.pts.forEach((q, i) => {
        if (i < 3) return;
        const f = 1 - i / (t.pts.length + 8), ph = (clock * 0.3 - i * 0.5) % 6.283;
        g.fillStyle = `rgba(255,255,255,${(0.2 + 0.7 * f) * (0.7 + 0.3 * Math.sin(ph))})`; g.beginPath(); g.arc(q.x, q.y, 1.5 + 1.5 * f, 0, 7); g.fill();
      });
      if (t.end && t.hit) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.arc(t.end.x, t.end.y, R, 0, 7); g.stroke(); }
    }
    // ball trails + balls
    for (const b of balls) {
      const rainbow = skin.rainbow ? [Math.round(127 + 127 * Math.sin(clock * 0.08 + b.x * 0.02)), Math.round(127 + 127 * Math.sin(clock * 0.08 + 2.1)), Math.round(127 + 127 * Math.sin(clock * 0.08 + 4.2))] : null, tc = rainbow || skin.trail;
      for (let i = 0; i < b.tr.length; i += 2) { const f = i / b.tr.length; g.fillStyle = rgb(tc, 0, f * 0.45); g.beginPath(); g.arc(b.tr[i], b.tr[i + 1], R * (0.3 + 0.7 * f), 0, 7); g.fill(); }
      g.save(); g.shadowColor = rgb(tc, 0, 1); g.shadowBlur = 16;
      const rg = g.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, R + 1); rg.addColorStop(0, skin.c1); rg.addColorStop(1, rainbow ? rgb(rainbow) : skin.c2);
      g.fillStyle = rg; g.beginPath(); g.arc(b.x, b.y, R, 0, 7); g.fill(); g.restore();
    }
    // cannon: base, glowing barrel that follows the aim, recoil kick
    const showL = phase === "aim" || toFire > 0, lx = launcherX, ly = FLOOR - R;
    if (showL) {
      const ang = phase === "aim" && !aim ? -Math.PI / 2 : aimA, kick = recoil * 6;
      g.save(); g.translate(lx, ly); g.rotate(ang);
      g.shadowColor = rgb(skin.trail, 0, 0.9); g.shadowBlur = 14 + muzzle * 18;
      const bg2 = g.createLinearGradient(0, -6, 0, 6); bg2.addColorStop(0, "#d9dcff"); bg2.addColorStop(1, "#5a5fa8");
      g.fillStyle = bg2; rr(2 - kick, -6, 24, 12, 5); g.fill();
      g.fillStyle = rgb(skin.trail, 0, 0.9); rr(20 - kick, -7, 6, 14, 3); g.fill();
      g.restore();
      const rg = g.createRadialGradient(lx - 3, ly - 3, 1, lx, ly, 13); rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.5, "#aab0ff"); rg.addColorStop(1, "#3b3f8f");
      g.fillStyle = rg; g.beginPath(); g.arc(lx, ly, 11, 0, 7); g.fill();
      g.strokeStyle = rgb(skin.trail, 0, 0.8); g.lineWidth = 2; g.beginPath(); g.arc(lx, ly, 11 + muzzle * 3, 0, 7); g.stroke();
      g.fillStyle = "rgba(0,0,0,.35)"; rr(lx - 15, FLOOR + 3, 30, 13, 6); g.fill();
      g.fillStyle = "#fff"; g.font = "800 11px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("×" + fa(phase === "aim" ? count : toFire), lx, FLOOR + 10);
    }
    if (landedX !== null && phase === "fire" && toFire > 0 === false) { /* landed balls draw as normal balls */ }
    // fx
    for (const r of rings) { g.strokeStyle = rgb(r.col, 40, r.life * 0.8); g.lineWidth = 3 * r.life; g.beginPath(); g.arc(r.x, r.y, r.r, 0, 7); g.stroke(); }
    for (const p of parts) { g.fillStyle = rgb(p.col, 30, Math.max(0, p.life)); g.beginPath(); g.arc(p.x, p.y, p.s * p.life, 0, 7); g.fill(); }
    for (const t of texts) { g.globalAlpha = Math.min(1, t.life * 1.5); g.fillStyle = t.col; g.font = "900 16px system-ui"; g.textAlign = "center"; g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 5; g.fillText(t.t, t.x, t.y); g.shadowBlur = 0; g.globalAlpha = 1; }
    if (banner > 0 && !over) {
      const e = banner > 0.8 ? (1 - banner) / 0.2 : banner < 0.3 ? banner / 0.3 : 1;
      g.save(); g.globalAlpha = Math.max(0, Math.min(1, e)) * 0.9; g.translate(W / 2, H * 0.4); const sc = 0.7 + 0.3 * Math.min(1, e * 1.4); g.scale(sc, sc);
      g.shadowColor = "#7c5cff"; g.shadowBlur = 26; g.fillStyle = "#fff"; g.font = "900 38px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`مرحله ${fa(round)}`, 0, 0); g.restore();
    }
    g.restore();
    if (flashRed > 0.02) { g.fillStyle = `rgba(255,50,70,${flashRed * 0.45})`; g.fillRect(0, 0, W, H); }
  }

  function loop(ts) {
    if (!alive) return;
    acc += Math.min(50, ts - (last || ts)); last = ts;
    while (acc >= 16.667) { acc -= 16.667; if (!over || shake > 0.3) for (let i = 0; i < (over ? 1 : fast); i++) step(); }
    draw(); raf = requestAnimationFrame(loop);
  }
  ff.onclick = () => { fast = fast === 1 ? 3 : 1; };

  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  // the whole game screen is the touch area (not just the canvas)
  const area = host;
  const down = (e) => { if (phase !== "aim" || e.target.closest("button")) return; try { area.setPointerCapture(e.pointerId); } catch {} aim = pos(e); };
  const move = (e) => { if (aim && phase === "aim") aim = pos(e); };
  const up = () => { if (aim) fire(); };
  area.addEventListener("pointerdown", down); area.addEventListener("pointermove", move); area.addEventListener("pointerup", up); area.addEventListener("pointercancel", () => { aim = null; });
  area.style.touchAction = "none"; cv.style.touchAction = "none";
  setInfo(); raf = requestAnimationFrame(loop);
  window.__ballz = { state: () => ({ round, count, phase, bricks: bricks.length }), shoot: (x, y) => { aim = { x, y }; fire(); }, aimAt: (x, y) => { aim = { x, y }; } };
  return () => { alive = false; cancelAnimationFrame(raf); area.removeEventListener("pointerdown", down); area.removeEventListener("pointermove", move); area.removeEventListener("pointerup", up); };
}
