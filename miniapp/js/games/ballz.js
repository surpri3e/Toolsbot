import { sfx, confetti } from "../core/fx.js";
import { el, shell } from "./common.js";
import { fa } from "../core/fx.js";

// Ballz-style: aim with your finger, fire a stream of balls at numbered bricks. Every round the bricks move down.
const COLS = 7, CELL = 50, W = COLS * CELL, ROWS = 9, FLOOR = ROWS * CELL + 50, H = FLOOR + 10, R = 6, SPEED = 11;
const BEST = "rg_ballz_best";
const hue = (hp) => (200 + hp * 9) % 360;

export function mount(host, ctx) {
  const sh = shell(host, "توپ‌باز");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch {}
  const info = el(`<div class="ballz-info"><span>مرحله <b id="bz-r">۱</b></span><span>توپ <b id="bz-b">۱</b></span><span>رکورد <b id="bz-best">${fa(best)}</b></span></div>`);
  const cv = el(`<canvas class="ballz" width="${W}" height="${H}"></canvas>`);
  const hint = el(`<div class="hint">انگشتت رو بکش و جهت رو تنظیم کن، بعد رها کن</div>`);
  const ff = el(`<button class="btn ghost bz-ff" hidden>⏩ سریع‌تر</button>`);
  sh.stage.append(info, cv, ff, hint);
  const g = cv.getContext("2d");
  const $ = (id) => info.querySelector(id);

  let round = 1, count = 1, launcherX = W / 2, over = false, alive = true, phase = "aim"; // aim | fire | wait
  let bricks = [], picks = [], balls = [], toFire = 0, fireTimer = 0, landedX = null, extra = 0, aim = null, fast = 1, tFire = 0, raf = 0;
  const rnd = Math.random;

  function spawnRow() {
    const cells = [...Array(COLS).keys()].sort(() => rnd() - 0.5);
    const nb = 2 + Math.floor(rnd() * 3);
    cells.slice(0, nb).forEach((c) => bricks.push({ c, r: 0, hp: Math.max(1, Math.round(round * (rnd() < 0.2 ? 2 : 1) * (0.8 + rnd() * 0.5))) }));
    picks.push({ c: cells[nb], r: 0 });
  }
  spawnRow();

  const setInfo = () => { $("#bz-r").textContent = fa(round); $("#bz-b").textContent = fa(count); };

  function fire() {
    if (!aim || phase !== "aim") return;
    const dx = aim.x - launcherX, dy = aim.y - (FLOOR - R);
    let a = Math.atan2(dy, dx); // dy negative => upward
    if (dy > -8) return;
    a = Math.max(-Math.PI + 0.12, Math.min(-0.12, a));
    aim.vx = Math.cos(a) * SPEED; aim.vy = Math.sin(a) * SPEED;
    toFire = count; fireTimer = 0; landedX = null; extra = 0; phase = "fire"; tFire = 0; fast = 1; sfx.tap();
    hint.textContent = "";
    this_v = { vx: aim.vx, vy: aim.vy }; aim = null;
  }
  let this_v = { vx: 0, vy: -SPEED };

  function endRound() {
    phase = "wait";
    count += extra;
    launcherX = landedX ?? launcherX;
    ff.hidden = true;
    // move everything down
    bricks.forEach((b) => b.r++); picks.forEach((p) => p.r++);
    picks = picks.filter((p) => p.r < ROWS);
    if (bricks.some((b) => b.r >= ROWS)) return gameOver();
    round++; spawnRow(); setInfo();
    phase = "aim"; hint.textContent = "انگشتت رو بکش و جهت رو تنظیم کن، بعد رها کن";
  }

  function gameOver() {
    over = true; phase = "over";
    const reached = round;
    if (reached > best) { best = reached; try { localStorage.setItem(BEST, String(best)); } catch {} $("#bz-best").textContent = fa(best); }
    reached >= 10 ? (sfx.win(), confetti()) : sfx.lose();
    hint.textContent = `بازی تموم شد؛ تا مرحله ${fa(reached)} رسیدی`;
    setTimeout(() => alive && ctx.finish(reached >= 10 ? "win" : "loss", { reward: Math.min(120, reached * 5) }), 1100);
  }

  function step() {
    // launch queued balls
    if (phase === "fire") {
      tFire++;
      if (toFire > 0 && --fireTimer <= 0) { balls.push({ x: launcherX, y: FLOOR - R, vx: this_v.vx, vy: this_v.vy }); toFire--; fireTimer = 5; }
      if (tFire > 60 * 14 && !ff.hidden === false) ff.hidden = false;
    }
    for (const b of balls) {
      if (b.done) continue;
      for (let s = 0; s < 2; s++) {
        b.x += b.vx / 2; b.y += b.vy / 2;
        if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); }
        if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); }
        if (Math.abs(b.vy) < 1) b.vy = b.vy < 0 ? -1 : 1;
        if (b.y >= FLOOR - R && b.vy > 0) { b.done = true; b.y = FLOOR - R; if (landedX === null) landedX = Math.max(R, Math.min(W - R, b.x)); break; }
        for (let i = bricks.length - 1; i >= 0; i--) {
          const k = bricks[i], x0 = k.c * CELL + 2, y0 = k.r * CELL + 2, x1 = x0 + CELL - 4, y1 = y0 + CELL - 4;
          const cx = Math.max(x0, Math.min(b.x, x1)), cy = Math.max(y0, Math.min(b.y, y1));
          const dx = b.x - cx, dy = b.y - cy;
          if (dx * dx + dy * dy < R * R) {
            if (Math.abs(dx) > Math.abs(dy) || (dx === 0 && dy === 0 && false)) { b.vx = dx > 0 ? Math.abs(b.vx) : -Math.abs(b.vx); b.x += dx > 0 ? 1 : -1; }
            else { b.vy = dy > 0 ? Math.abs(b.vy) : -Math.abs(b.vy); b.y += dy > 0 ? 1 : -1; }
            k.hp--; k.flash = 6; sfx.tap();
            if (k.hp <= 0) { bricks.splice(i, 1); sfx.home(); }
            break;
          }
        }
        for (let i = picks.length - 1; i >= 0; i--) {
          const p = picks[i], px = p.c * CELL + CELL / 2, py = p.r * CELL + CELL / 2;
          if (Math.hypot(b.x - px, b.y - py) < 15) { picks.splice(i, 1); extra++; sfx.coin?.(); }
        }
      }
    }
    if (phase === "fire" && toFire === 0 && balls.length && balls.every((b) => b.done)) { balls = []; endRound(); }
  }

  function draw() {
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.04)"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 1;
    for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(c * CELL, 0); g.lineTo(c * CELL, FLOOR); g.stroke(); }
    g.strokeStyle = "rgba(255,95,162,.5)"; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(0, ROWS * CELL); g.lineTo(W, ROWS * CELL); g.stroke(); g.setLineDash([]);
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, FLOOR); g.lineTo(W, FLOOR); g.stroke();
    for (const k of bricks) {
      const x = k.c * CELL + 3, y = k.r * CELL + 3, s = CELL - 6, h = hue(k.hp);
      const gr = g.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, `hsl(${h} 90% ${k.flash ? 80 : 62}%)`); gr.addColorStop(1, `hsl(${h + 30} 85% ${k.flash ? 62 : 42}%)`);
      g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, s, s, 9); g.fill();
      if (k.flash) k.flash--;
      g.fillStyle = "#fff"; g.font = "800 19px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(k.hp), x + s / 2, y + s / 2 + 1);
    }
    for (const p of picks) {
      const px = p.c * CELL + CELL / 2, py = p.r * CELL + CELL / 2;
      g.strokeStyle = "#7dffb0"; g.lineWidth = 3; g.beginPath(); g.arc(px, py, 11, 0, 7); g.stroke();
      g.fillStyle = "#7dffb0"; g.font = "800 14px system-ui"; g.fillText("+", px, py + 1);
    }
    // aim guide: dotted line with wall bounces
    if (aim && phase === "aim") {
      const dx = aim.x - launcherX, dy = aim.y - (FLOOR - R);
      if (dy < -8) {
        let a = Math.atan2(dy, dx); a = Math.max(-Math.PI + 0.12, Math.min(-0.12, a));
        let x = launcherX, y = FLOOR - R, vx = Math.cos(a) * 14, vy = Math.sin(a) * 14;
        g.fillStyle = "rgba(255,255,255,.75)";
        for (let i = 0; i < 40; i++) {
          x += vx; y += vy;
          if (x < R || x > W - R) vx = -vx;
          if (y < 0) break;
          if (bricks.some((k) => x > k.c * CELL && x < k.c * CELL + CELL && y > k.r * CELL && y < k.r * CELL + CELL)) break;
          g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill();
        }
      }
    }
    g.fillStyle = "#fff";
    for (const b of balls) { g.beginPath(); g.arc(b.x, b.y, R, 0, 7); g.fill(); }
    if (phase === "aim" || toFire > 0) { g.fillStyle = "#ffd36b"; g.beginPath(); g.arc(launcherX, FLOOR - R, R + 1, 0, 7); g.fill(); }
    if (phase === "aim") { g.fillStyle = "#fff"; g.font = "700 12px system-ui"; g.fillText("×" + count, launcherX, FLOOR + 8); }
    if (landedX !== null && phase === "fire") { g.fillStyle = "#ffd36b"; g.beginPath(); g.arc(landedX, FLOOR - R, R, 0, 7); g.fill(); }
  }

  function loop() {
    if (!alive) return;
    if (!over) for (let i = 0; i < fast; i++) step();
    draw(); raf = requestAnimationFrame(loop);
  }
  ff.onclick = () => { fast = fast === 1 ? 3 : 1; };

  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  cv.addEventListener("pointerdown", (e) => { if (phase !== "aim") return; cv.setPointerCapture(e.pointerId); aim = pos(e); });
  cv.addEventListener("pointermove", (e) => { if (aim && phase === "aim") aim = pos(e); });
  cv.addEventListener("pointerup", () => { if (aim) { fire(); aim = null; } });
  cv.addEventListener("pointercancel", () => { aim = null; });
  cv.style.touchAction = "none";
  setInfo(); loop();
  window.__ballz = { state: () => ({ round, count, phase, bricks: bricks.length }), shoot: (x, y) => { aim = { x, y }; fire(); } };
  return () => { alive = false; cancelAnimationFrame(raf); };
}
