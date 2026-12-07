import { sfx, confetti, fa } from "../core/fx.js";
import { el, shell } from "./common.js";

// Blocks: falling-block puzzle with hold, ghost piece, 7-bag, wall kicks, combos and levels. Touch: drag, tap, swipe down.
const COLS = 10, ROWS = 20, CELL = 24, PAD = 8, SIDE = 84, W = COLS * CELL + SIDE + PAD * 3, H = ROWS * CELL + PAD * 2, BEST = "rg_blocks_best";
const SHAPES = {
  I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
  S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
};
const COL = { I: ["#5cf0ff", "#1aa6c9"], O: ["#ffe45c", "#d1a400"], T: ["#c07bff", "#7b3bd1"], S: ["#6dff8c", "#1fae45"], Z: ["#ff6b7a", "#c92a3d"], J: ["#6d8bff", "#2a47c9"], L: ["#ffb35c", "#d1740a"] };
const NAMES = Object.keys(SHAPES);
const SCORE = [0, 100, 300, 500, 800];

const rot = (cells, size) => cells.map(([x, y]) => [size - 1 - y, x]);
const sizeOf = (t) => (t === "I" ? 4 : t === "O" ? 4 : 3);

export function mount(host, ctx) {
  const sh = shell(host, "بلوک‌ها");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch {}
  const info = el(`<div class="ballz-info"><span>امتیاز <b id="bk-s">۰</b></span><span>خط <b id="bk-l">۰</b></span><span>مرحله <b id="bk-v">۱</b></span><span>رکورد <b id="bk-b">${fa(best)}</b></span></div>`);
  const cv = el(`<canvas class="blocks"></canvas>`);
  const pad = el(`<div class="bk-pad"><button data-k="hold" aria-label="hold">⇄</button><button data-k="left" aria-label="left">◀</button><button data-k="rot" aria-label="rotate">⟳</button><button data-k="right" aria-label="right">▶</button><button data-k="drop" aria-label="drop">⤓</button></div>`);
  sh.stage.append(info, cv, pad);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.aspectRatio = `${W}/${H}`;
  const g = cv.getContext("2d"), $ = (s) => info.querySelector(s), rnd = Math.random;

  let grid, cur, bag = [], nextQ = [], hold = null, canHold = true, score = 0, lines = 0, level = 1, combo = -1, over = false, alive = true, raf = 0, last = 0, drop = 0, lockT = 0, clearing = null, parts = [], texts = [], shake = 0, flash = 0;
  const newGrid = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const draw7 = () => { if (!bag.length) bag = NAMES.slice().sort(() => rnd() - 0.5); return bag.pop(); };
  const speed = () => Math.max(0.07, 0.8 * Math.pow(0.82, level - 1));
  grid = newGrid(); while (nextQ.length < 4) nextQ.push(draw7());

  const spawn = () => {
    const t = nextQ.shift(); nextQ.push(draw7());
    cur = { t, c: SHAPES[t].map((p) => p.slice()), x: 3, y: t === "I" ? -1 : 0, s: sizeOf(t) };
    canHold = true; drop = 0; lockT = 0;
    if (collide(cur.c, cur.x, cur.y)) { cur.y--; if (collide(cur.c, cur.x, cur.y)) gameOver(); }
  };
  const collide = (cells, x, y) => cells.some(([cx, cy]) => { const gx = cx + x, gy = cy + y; return gx < 0 || gx >= COLS || gy >= ROWS || (gy >= 0 && grid[gy][gx]); });
  const move = (dx) => { if (over || clearing) return false; if (!collide(cur.c, cur.x + dx, cur.y)) { cur.x += dx; lockT = 0; sfx.tap?.(); return true; } return false; };
  function rotate() {
    if (over || clearing || cur.t === "O") return;
    const nc = rot(cur.c, cur.s);
    for (const k of [0, -1, 1, -2, 2]) for (const up of [0, -1]) if (!collide(nc, cur.x + k, cur.y + up)) { cur.c = nc; cur.x += k; cur.y += up; lockT = 0; sfx.roll?.(); return; }
  }
  const ghostY = () => { let y = cur.y; while (!collide(cur.c, cur.x, y + 1)) y++; return y; };
  function hardDrop() {
    if (over || clearing) return; const y = ghostY(); score += (y - cur.y) * 2;
    for (const [cx, cy] of cur.c) for (let i = 0; i < 3; i++) parts.push({ x: (cur.x + cx) * CELL + CELL / 2, y: (cur.y + cy) * CELL + CELL / 2, vx: (rnd() - 0.5) * 1.2, vy: 3 + rnd() * 3, l: 0.5, c: COL[cur.t][0], s: 2 });
    cur.y = y; shake = 5; lock();
  }
  function softDrop() { if (over || clearing) return; if (!collide(cur.c, cur.x, cur.y + 1)) { cur.y++; score += 1; drop = 0; } }
  function doHold() {
    if (over || clearing || !canHold) return; const t = cur.t; sfx.tap?.();
    if (hold) { cur = { t: hold, c: SHAPES[hold].map((p) => p.slice()), x: 3, y: hold === "I" ? -1 : 0, s: sizeOf(hold) }; } else { spawn(); hold = t; canHold = false; return; }
    hold = t; canHold = false; drop = 0; lockT = 0;
  }
  function lock() {
    for (const [cx, cy] of cur.c) { const gx = cur.x + cx, gy = cur.y + cy; if (gy < 0) { gameOver(); return; } grid[gy][gx] = cur.t; }
    sfx.land?.();
    const full = []; for (let r = 0; r < ROWS; r++) if (grid[r].every(Boolean)) full.push(r);
    if (full.length) {
      combo++; const gain = SCORE[full.length] * level + (combo > 0 ? combo * 50 * level : 0); score += gain;
      clearing = { rows: full, t: 0 }; flash = full.length === 4 ? 1 : 0.5; shake = 4 + full.length * 3;
      full.forEach((r) => { for (let c = 0; c < COLS; c++) for (let i = 0; i < 3; i++) parts.push({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, vx: (rnd() - 0.5) * 5, vy: (rnd() - 0.8) * 5, l: 1, c: COL[grid[r][c]][0], s: 3 }); });
      texts.push({ x: COLS * CELL / 2, y: full[0] * CELL, t: full.length === 4 ? "تتریس! +" + fa(gain) : (combo > 0 ? `کمبو ×${fa(combo + 1)} ` : "") + "+" + fa(gain), l: 1 });
      sfx.win?.(); if (full.length === 4) confetti();
    } else { combo = -1; spawn(); }
    updateHud();
  }
  function finishClear() {
    const rows = clearing.rows; grid = grid.filter((_, r) => !rows.includes(r)); while (grid.length < ROWS) grid.unshift(Array(COLS).fill(null));
    lines += rows.length; const nl = 1 + Math.floor(lines / 10); if (nl > level) { level = nl; texts.push({ x: COLS * CELL / 2, y: ROWS * CELL / 2, t: "مرحله " + fa(level), l: 1.4 }); sfx.coin?.(); }
    clearing = null; spawn(); updateHud();
  }
  function updateHud() { $("#bk-s").textContent = fa(score); $("#bk-l").textContent = fa(lines); $("#bk-v").textContent = fa(level); }
  function gameOver() {
    if (over) return; over = true; sfx.lose(); shake = 10;
    if (score > best) { best = score; try { localStorage.setItem(BEST, String(best)); } catch {} $("#bk-b").textContent = fa(best); }
    setTimeout(() => alive && ctx.finish(score >= 2000 ? "win" : "loss", { reward: Math.min(120, Math.floor(score / 120)) }), 1200);
  }

  // ---------- rendering
  function cell(x, y, t, a = 1, size = CELL) {
    const [c1, c2] = COL[t]; g.globalAlpha = a;
    const gr = g.createLinearGradient(x, y, x + size, y + size); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.beginPath(); g.roundRect(x + 1, y + 1, size - 2, size - 2, 5); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.roundRect(x + 3, y + 3, size - 6, size * 0.28, 3); g.fill();
    g.strokeStyle = "rgba(10,5,40,.55)"; g.lineWidth = 1.4; g.beginPath(); g.roundRect(x + 1, y + 1, size - 2, size - 2, 5); g.stroke(); g.globalAlpha = 1;
  }
  function mini(t, cx, cy, size) { const cells = SHAPES[t], xs = cells.map((p) => p[0]), ys = cells.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1; for (const [px, py] of cells) cell(cx + (px - Math.min(...xs) - w / 2) * size, cy + (py - Math.min(...ys) - h / 2) * size, t, 1, size); }
  function draw(dt) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const sx = shake > 0.3 ? (rnd() - 0.5) * shake : 0, sy = shake > 0.3 ? (rnd() - 0.5) * shake : 0; g.save(); g.translate(sx, sy);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#1b1458"); bg.addColorStop(1, "#0a0728"); g.fillStyle = bg; g.fillRect(-10, -10, W + 20, H + 20);
    const bx = PAD, by = PAD; g.save(); g.translate(bx, by);
    g.fillStyle = "rgba(8,4,30,.75)"; g.beginPath(); g.roundRect(-3, -3, COLS * CELL + 6, ROWS * CELL + 6, 8); g.fill();
    g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1; for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(c * CELL, 0); g.lineTo(c * CELL, ROWS * CELL); g.stroke(); } for (let r = 1; r < ROWS; r++) { g.beginPath(); g.moveTo(0, r * CELL); g.lineTo(COLS * CELL, r * CELL); g.stroke(); }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c]) { const clr = clearing?.rows.includes(r); if (clr) { g.fillStyle = `rgba(255,255,255,${0.9 - clearing.t * 1.2})`; g.fillRect(c * CELL, r * CELL, CELL, CELL); } else cell(c * CELL, r * CELL, grid[r][c]); }
    if (cur && !over && !clearing) {
      const gy = ghostY(); for (const [cx, cy] of cur.c) { const x = (cur.x + cx) * CELL, y = (gy + cy) * CELL; g.strokeStyle = COL[cur.t][0]; g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 5); g.stroke(); g.globalAlpha = 1; }
      for (const [cx, cy] of cur.c) if (cur.y + cy >= 0) cell((cur.x + cx) * CELL, (cur.y + cy) * CELL, cur.t);
    }
    for (const p of parts) { g.globalAlpha = Math.max(0, p.l); g.fillStyle = p.c; g.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); } g.globalAlpha = 1;
    for (const t of texts) { g.globalAlpha = Math.min(1, t.l); g.font = "900 16px system-ui"; g.textAlign = "center"; g.lineWidth = 4; g.strokeStyle = "#1b1230"; g.strokeText(t.t, t.x, t.y - (1 - t.l) * 30); g.fillStyle = "#ffe28a"; g.fillText(t.t, t.x, t.y - (1 - t.l) * 30); g.globalAlpha = 1; }
    if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash * 0.25})`; g.fillRect(0, 0, COLS * CELL, ROWS * CELL); }
    g.restore();
    // side panel
    const sx0 = PAD * 2 + COLS * CELL; g.fillStyle = "rgba(255,255,255,.07)";
    g.beginPath(); g.roundRect(sx0, by, SIDE, 74, 12); g.fill(); g.beginPath(); g.roundRect(sx0, by + 84, SIDE, 220, 12); g.fill();
    g.fillStyle = "rgba(255,255,255,.6)"; g.font = "700 10px system-ui"; g.textAlign = "center"; g.fillText("نگه‌دار", sx0 + SIDE / 2, by + 14); g.fillText("بعدی", sx0 + SIDE / 2, by + 98);
    if (hold) { g.globalAlpha = canHold ? 1 : 0.4; mini(hold, sx0 + SIDE / 2, by + 44, 14); g.globalAlpha = 1; }
    nextQ.slice(0, 3).forEach((t, i) => mini(t, sx0 + SIDE / 2, by + 135 + i * 58, i ? 12 : 15));
    g.fillStyle = "rgba(255,255,255,.55)"; g.font = "700 10px system-ui"; g.fillText("بهترین", sx0 + SIDE / 2, by + 330); g.fillStyle = "#ffe28a"; g.font = "900 16px system-ui"; g.fillText(fa(Math.max(best, score)), sx0 + SIDE / 2, by + 350);
    if (over) { g.fillStyle = "rgba(8,4,30,.7)"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.font = "900 30px system-ui"; g.textAlign = "center"; g.fillText("پایان بازی", COLS * CELL / 2 + PAD, H / 2); }
    g.restore();
  }
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (!over) {
      if (clearing) { clearing.t += dt; if (clearing.t > 0.4) finishClear(); }
      else if (cur) { drop += dt * (hold_down.drop ? 14 : 1); if (drop >= speed()) { drop = 0; if (!collide(cur.c, cur.x, cur.y + 1)) { cur.y++; if (hold_down.drop) score += 1; } } if (collide(cur.c, cur.x, cur.y + 1)) { lockT += dt; if (lockT > 0.5) lock(); } else lockT = 0; }
      for (const k of ["left", "right"]) if (hold_down[k]) { hold_down[k + "T"] += dt; if (hold_down[k + "T"] > 0.18) { hold_down[k + "T"] = 0.1; move(k === "left" ? -1 : 1); } }
    }
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.l -= dt * 1.6; } parts = parts.filter((p) => p.l > 0);
    for (const t of texts) t.l -= dt * 0.7; texts = texts.filter((t) => t.l > 0);
    shake *= 0.86; flash = Math.max(0, flash - dt * 2.5);
    if (score) updateHud();
    draw(dt);
  }
  // ---------- input: buttons (with auto-repeat) and touch gestures on the board
  const hold_down = { left: false, right: false, drop: false, leftT: 0, rightT: 0 };
  pad.querySelectorAll("button").forEach((b) => {
    const k = b.dataset.k;
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} if (k === "left" || k === "right") { hold_down[k] = true; hold_down[k + "T"] = 0; move(k === "left" ? -1 : 1); } else if (k === "rot") rotate(); else if (k === "hold") doHold(); else if (k === "drop") hardDrop(); });
    const up = () => { if (k === "left" || k === "right") hold_down[k] = false; };
    b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
  });
  let tp = null;
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} tp = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, soft: false }; });
  cv.addEventListener("pointermove", (e) => {
    if (!tp) return; const r = cv.getBoundingClientRect(), cw = (r.width / W) * CELL, dx = e.clientX - tp.x, dy = e.clientY - tp.y;
    if (Math.abs(dx) >= cw) { const n = Math.trunc(dx / cw); for (let i = 0; i < Math.abs(n); i++) move(Math.sign(n)); tp.x += n * cw; tp.moved = true; }
    if (dy >= cw * 0.9) { softDrop(); tp.y += cw * 0.9; tp.moved = true; tp.soft = true; }
  });
  const end = (e) => { if (!tp) return; const dt = performance.now() - tp.t, dy = e.clientY - tp.sy, dx = e.clientX - tp.sx; if (!tp.moved && Math.hypot(dx, dy) < 10 && dt < 300) rotate(); else if (dy > 70 && dt < 260 && Math.abs(dx) < 50) hardDrop(); tp = null; };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", () => { tp = null; });
  const key = (e) => { if (e.key === "ArrowLeft") move(-1); else if (e.key === "ArrowRight") move(1); else if (e.key === "ArrowUp") rotate(); else if (e.key === "ArrowDown") softDrop(); else if (e.key === " ") { e.preventDefault(); hardDrop(); } else if (e.key === "c" || e.key === "C") doHold(); };
  window.addEventListener("keydown", key);

  spawn(); updateHud(); raf = requestAnimationFrame(frame);
  window.__blocks = { state: () => ({ score, lines, level, over, cur: cur && { t: cur.t, x: cur.x, y: cur.y } }), move, rotate, hardDrop, doHold, fill: (rows) => { for (const r of rows) for (let c = 0; c < COLS - 1; c++) grid[r][c] = "I"; } };
  return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("keydown", key); };
}
