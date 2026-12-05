import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const W = 300, H = 480, R = 26, PR = 15, GOAL = 110, WIN = 5;
const SPEED = { easy: 150, medium: 235, hard: 330 };     // max bot mallet speed, px/s

export function mount(host, ctx) {
  const opp = oppOf(ctx);
  let alive = true, score = [0, 0], paused = true, raf = 0, last = 0, trail = [];
  const sh = shell(host, "هاکی هوایی");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const bar = playersBar([{ color: "#4de1ff", name: "تو", icon: (ctx.meIcon || "😎") }, { color: "#ff5fa2", name: opp.name, icon: opp.icon }]);
  bar.score(0, 0); bar.score(1, 0);
  sh.stage.before(bar.el);
  const cv = el(`<canvas class="ah-cv" width="${W * 2}" height="${H * 2}"></canvas>`);
  const hint = el(`<div class="hint">انگشتت رو روی میز بکش تا مهره‌ات حرکت کنه — ${fa(WIN)} گل اول برنده‌ست</div>`);
  sh.stage.append(cv, hint);
  const x = cv.getContext("2d"); x.scale(2, 2);

  const me = { x: W / 2, y: H - 80, vx: 0, vy: 0 }, ai = { x: W / 2, y: 80, vx: 0, vy: 0 }, puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
  const parts = [];
  const target = { x: me.x, y: me.y };
  const toLocal = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  const move = (e) => { const p = toLocal(e); target.x = Math.max(R, Math.min(W - R, p.x)); target.y = Math.max(H / 2 + R, Math.min(H - R, p.y)); };
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); move(e); });
  cv.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") move(e); });

  function spark(px, py, col, n = 10) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 40 + Math.random() * 140; parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, col }); } }
  function serve(dir) { puck.x = W / 2; puck.y = H / 2; puck.vx = 0; puck.vy = 0; trail = []; paused = true; setTimeout(() => { if (alive) { puck.vy = dir * 120; puck.vx = (Math.random() - 0.5) * 80; paused = false; } }, 900); }
  function hit(m, dt) {
    const dx = puck.x - m.x, dy = puck.y - m.y, d = Math.hypot(dx, dy), min = R + PR;
    if (d < min && d > 0) {
      const nx = dx / d, ny = dy / d;
      puck.x = m.x + nx * min; puck.y = m.y + ny * min;
      const rel = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
      if (rel < 0) { puck.vx -= 2 * rel * nx; puck.vy -= 2 * rel * ny; }
      const sp = Math.hypot(puck.vx, puck.vy);
      if (sp < 260) { puck.vx *= 260 / (sp || 1); puck.vy *= 260 / (sp || 1); }
      const cap = 760, s2 = Math.hypot(puck.vx, puck.vy); if (s2 > cap) { puck.vx *= cap / s2; puck.vy *= cap / s2; }
      spark(puck.x, puck.y, "#fff", 8); sfx.step();
    }
  }
  function goal(who) {
    score[who]++; bar.score(0, score[0]); bar.score(1, score[1]); sfx.home();
    spark(puck.x, puck.y < H / 2 ? 0 : H, who === 0 ? "#4de1ff" : "#ff5fa2", 36); paused = true;
    if (score[who] >= WIN) return finish();
    hint.textContent = who === 0 ? "گل زدی! ⚽" : "گل خوردی!"; serve(who === 0 ? -1 : 1);
  }
  async function finish() {
    const won = score[0] > score[1]; won ? (sfx.win(), confetti()) : sfx.lose(); hint.textContent = won ? "بردی! 🏆" : "باختی"; await sleep(1000);
    if (alive) ctx.finish(won ? "win" : "loss", { reward: score[0] * 3 });
  }
  function step(dt) {
    // player mallet follows the finger with a speed limit, giving it a velocity for hits
    let dx = target.x - me.x, dy = target.y - me.y, d = Math.hypot(dx, dy), lim = 900 * dt;
    if (d > lim) { dx *= lim / d; dy *= lim / d; }
    me.vx = dx / dt; me.vy = dy / dt; me.x += dx; me.y += dy;
    // bot: defend near the goal, attack when the puck is in its half and slow
    const sp = SPEED[ctx.level] || 230;
    let tx = puck.x, ty = 70;
    if (puck.y < H / 2 + 20 && Math.hypot(puck.vx, puck.vy) < 220) ty = puck.y - 30 < 60 ? puck.y + 0 : puck.y - 26;
    if (puck.vy < -120 && puck.y > H / 2) { tx = W / 2 + (puck.x - W / 2) * 0.4; ty = 60; }
    tx = Math.max(R, Math.min(W - R, tx)); ty = Math.max(R, Math.min(H / 2 - R, ty));
    let ax = tx - ai.x, ay = ty - ai.y, ad = Math.hypot(ax, ay), al = sp * dt;
    if (ad > al) { ax *= al / ad; ay *= al / ad; }
    ai.vx = ax / dt; ai.vy = ay / dt; ai.x += ax; ai.y += ay;
    if (paused) return;
    puck.x += puck.vx * dt; puck.y += puck.vy * dt;
    puck.vx *= 1 - 0.18 * dt; puck.vy *= 1 - 0.18 * dt;
    if (puck.x < PR) { puck.x = PR; puck.vx = Math.abs(puck.vx); sfx.tap(); spark(puck.x, puck.y, "#9b86ff", 4); }
    if (puck.x > W - PR) { puck.x = W - PR; puck.vx = -Math.abs(puck.vx); sfx.tap(); spark(puck.x, puck.y, "#9b86ff", 4); }
    const inGoal = puck.x > (W - GOAL) / 2 && puck.x < (W + GOAL) / 2;
    if (puck.y < PR) { if (inGoal) return goal(0); puck.y = PR; puck.vy = Math.abs(puck.vy); sfx.tap(); }
    if (puck.y > H - PR) { if (inGoal) return goal(1); puck.y = H - PR; puck.vy = -Math.abs(puck.vy); sfx.tap(); }
    hit(me, dt); hit(ai, dt);
    trail.push({ x: puck.x, y: puck.y }); if (trail.length > 10) trail.shift();
  }
  function draw() {
    x.clearRect(0, 0, W, H);
    const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#14104a"); bg.addColorStop(0.5, "#1d1766"); bg.addColorStop(1, "#14104a");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.strokeStyle = "rgba(120,220,255,.55)"; x.lineWidth = 3; x.shadowColor = "#4de1ff"; x.shadowBlur = 12;
    x.strokeRect(1.5, 1.5, W - 3, H - 3);
    x.beginPath(); x.moveTo(0, H / 2); x.lineTo(W, H / 2); x.stroke();
    x.beginPath(); x.arc(W / 2, H / 2, 46, 0, 6.283); x.stroke();
    x.shadowBlur = 0;
    for (const [gy, col] of [[0, "#ff5fa2"], [H, "#4de1ff"]]) { x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 18; x.fillRect((W - GOAL) / 2, gy - 3, GOAL, 6); x.shadowBlur = 0; }
    trail.forEach((t, i) => { x.fillStyle = `rgba(255,255,255,${(i / trail.length) * 0.25})`; x.beginPath(); x.arc(t.x, t.y, PR * (i / trail.length), 0, 6.283); x.fill(); });
    const mallet = (m, c1, c2) => {
      x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 10; x.shadowOffsetY = 4;
      const g = x.createRadialGradient(m.x - 8, m.y - 8, 3, m.x, m.y, R); g.addColorStop(0, c1); g.addColorStop(1, c2);
      x.fillStyle = g; x.beginPath(); x.arc(m.x, m.y, R, 0, 6.283); x.fill();
      x.shadowBlur = 0; x.shadowOffsetY = 0; x.strokeStyle = "rgba(255,255,255,.55)"; x.lineWidth = 2; x.beginPath(); x.arc(m.x, m.y, R * 0.55, 0, 6.283); x.stroke();
    };
    mallet(ai, "#ffc2e0", "#d1197a"); mallet(me, "#d7f8ff", "#0a8fc0");
    const pg = x.createRadialGradient(puck.x - 4, puck.y - 4, 2, puck.x, puck.y, PR); pg.addColorStop(0, "#fff"); pg.addColorStop(1, "#ffd36b");
    x.shadowColor = "#ffd36b"; x.shadowBlur = 14; x.fillStyle = pg; x.beginPath(); x.arc(puck.x, puck.y, PR, 0, 6.283); x.fill(); x.shadowBlur = 0;
    parts.forEach((p) => { x.globalAlpha = Math.max(0, p.life * 2); x.fillStyle = p.col; x.fillRect(p.x - 2, p.y - 2, 4, 4); }); x.globalAlpha = 1;
  }
  function frame(t) {
    if (!alive) return;
    const dt = Math.min(0.033, (t - last) / 1000 || 0.016); last = t;
    step(dt);
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (p.life <= 0) parts.splice(i, 1); }
    draw(); raf = requestAnimationFrame(frame);
  }
  serve(Math.random() < 0.5 ? 1 : -1);
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); };
}
