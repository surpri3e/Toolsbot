// Towers, defensive buildings, the arena backdrop, chests and spell effects.
import { OUT, TAU, BLUE, RED, tcol, clamp, ease, lit, drk, rgba, ball, rrect, poly, limb, shadow, glow, smoke, star, flame, seed, mix } from './helpers.js';

const STONE = '#c9c3d6', STONE_D = '#8f89a3', WOOD = '#9a6a3a';
const tdark = (t) => (t ? '#b0243a' : '#1f6fc4');

function bricks(g, x, y, w, h, n = 3) {
  g.save(); g.beginPath(); g.rect(x - w / 2, y - h / 2, w, h); g.clip();
  g.strokeStyle = 'rgba(40,24,70,.28)'; g.lineWidth = 1;
  for (let i = 1; i < n + 1; i++) { const yy = y - h / 2 + (h * i) / (n + 1); g.beginPath(); g.moveTo(x - w / 2, yy); g.lineTo(x + w / 2, yy); g.stroke();
    for (let k = 0; k < 4; k++) { const xx = x - w / 2 + ((k + (i % 2 ? 0.25 : 0.75)) * w) / 4; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx, yy + h / (n + 1)); g.stroke(); } }
  g.restore();
}
function battlements(g, x, y, w, n, col) {
  const bw = w / (n * 2 - 1);
  for (let i = 0; i < n; i++) rrect(g, x - w / 2 + bw / 2 + i * bw * 2, y, bw * 1.05, 7, 1.5, col, 1.6);
}
function archerTop(g, x, y, team, t, atk, side = 1) {
  const pull = atk > 0 ? Math.sin(atk * Math.PI) : 0;
  ball(g, x, y - 4, 4.4, 4.6, '#f2c6a0', 1.6);
  rrect(g, x, y + 3, 7, 6, 2, tcol(team), 1.4);
  ball(g, x, y - 7.2, 5, 3.4, tdark(team), 1.6);
  g.beginPath(); g.arc(x + 4 * side, y, 6, -1.3, 1.3); g.lineWidth = 2.2; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 1; g.strokeStyle = '#d9a93a'; g.stroke();
  g.beginPath(); g.moveTo(x + 4 * side + 1.5 * side, y - 5.6); g.lineTo(x + (4 - pull * 4) * side, y); g.lineTo(x + 4 * side + 1.5 * side, y + 5.6); g.lineWidth = 0.9; g.strokeStyle = '#fff'; g.stroke();
}

export function drawTower(g, kind, o) {
  const k = kind === 'k', t = o.t || 0, team = o.team ? 1 : 0, d = clamp(o.destroyed || 0), atk = o.atk || 0, tc = tcol(team);
  g.save(); g.translate(o.x, o.y);
  const rx = k ? 30 : 23;
  shadow(g, 0, -2, rx + 8, rx * 0.4, 1);
  if (d > 0) rubble(g, k, team, d, t);
  if (d < 1) {
    g.globalAlpha *= 1 - ease(d * 1.4); g.scale(1, 1 - d * 0.7);
    const w = k ? 46 : 32, h = k ? 40 : 34;
    // base plinth
    rrect(g, 0, -4, w + 10, 8, 3, STONE_D, 2);
    // body
    const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0); gr.addColorStop(0, '#e3deef'); gr.addColorStop(0.55, STONE); gr.addColorStop(1, '#8a84a0');
    g.beginPath(); g.roundRect(-w / 2, -h - 4, w, h, 4); g.fillStyle = gr; g.fill(); g.lineWidth = 2.2; g.strokeStyle = OUT; g.stroke();
    bricks(g, 0, -h / 2 - 4, w, h, k ? 4 : 3);
    // team band + arrow slit/door
    rrect(g, 0, -h * 0.55 - 4, w - 2, 6, 2, tc, 1.4);
    g.beginPath(); g.roundRect(-4, -h * 0.28 - 4, 8, 14, [4, 4, 0, 0]); g.fillStyle = '#2a1a3a'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = OUT; g.stroke();
    // upper platform + battlements
    rrect(g, 0, -h - 6, w + 8, 7, 2, STONE, 2);
    battlements(g, 0, -h - 12, w + 6, k ? 5 : 4, STONE);
    if (k) {
      // corner turrets with team roofs
      for (const s of [-1, 1]) { rrect(g, s * (w / 2 - 1), -h - 14, 11, 20, 3, STONE, 2); poly(g, tc, [s * (w / 2 - 1) - 8, -h - 22, s * (w / 2 - 1), -h - 36, s * (w / 2 - 1) + 8, -h - 22], 2); glow(g, s * (w / 2 - 1) - 1.5, -h - 28, 5, '#fff', 0.2); }
      // king
      const awake = o.awake !== false, bob = awake ? Math.sin(t * 5) * 1 : Math.sin(t * 1.6) * 0.7;
      const ky = -h - 22 + bob;
      rrect(g, 0, ky + 9, 16, 12, 4, tc, 1.8);
      ball(g, 0, ky, 8.4, 8.2, '#f2c6a0', 2);
      ball(g, 0, ky + 5.2, 7.4, 5, '#7a4a2a', 1.6);               // beard
      poly(g, '#ffd24a', [-6.4, ky - 5.4, -7.2, ky - 13, -3.2, ky - 8.6, 0, ky - 14.5, 3.2, ky - 8.6, 7.2, ky - 13, 6.4, ky - 5.4], 1.8);
      glow(g, 0, ky - 9, 8, '#ffe28a', 0.35);
      if (awake) { for (const s of [-1, 1]) { ball(g, s * 3.2, ky - 0.8, 1.6, 2, '#fff', 1); ball(g, s * 3.2, ky - 0.4, 0.8, 1, OUT, 0); g.beginPath(); g.moveTo(s * 5.6, ky - 3.6); g.lineTo(s * 1.4, ky - 2.2); g.lineWidth = 1.8; g.strokeStyle = OUT; g.stroke(); }
        g.beginPath(); g.ellipse(0, ky + 2.4, 2.4, 1.2 + atk * 1.5, 0, 0, TAU); g.fillStyle = '#3a1410'; g.fill();
        for (const s of [-1, 1]) limb(g, s * 7, ky + 7, s * (11 + Math.sin(t * 9) * 2), ky + 1 - Math.abs(Math.sin(t * 9)) * 3, 3, '#f2c6a0', 1.4); }
      else { for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 3.2, ky - 0.4, 2, 0.15, Math.PI - 0.15); g.lineWidth = 1.6; g.strokeStyle = OUT; g.stroke(); }
        g.fillStyle = '#fff'; g.font = '700 9px system-ui'; g.textAlign = 'left'; g.fillText('z', 9, ky - 8 - ((t * 6) % 6)); g.font = '700 6px system-ui'; g.fillText('z', 14, ky - 13 - ((t * 6) % 6)); }
      // cannon muzzle at front
      const rec = atk > 0 ? Math.sin(atk * Math.PI) * 3 : 0;
      rrect(g, 0, -h * 0.05 - 4 + rec * 0, 12, 10, 3, '#5a5470', 1.8);
    } else {
      archerTop(g, 0, -h - 20, team, t, atk, team ? -1 : 1);
      poly(g, tdark(team), [-w / 2 - 2, -h - 12, -w / 2 - 2, -h - 30, -w / 2 + 6, -h - 22], 1.6);
    }
    // hanging banner
    poly(g, tc, [-w / 2 + 3, -h * 0.62 - 4, -w / 2 + 11, -h * 0.62 - 4, -w / 2 + 11, -h * 0.28 - 4, -w / 2 + 7, -h * 0.28 + 1, -w / 2 + 3, -h * 0.28 - 4], 1.6);
    star(g, -w / 2 + 7, -h * 0.5 - 4, 3, 5, '#ffe28a', 0.8);
    if ((o.hp ?? 1) < 0.5) { g.strokeStyle = 'rgba(30,18,50,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-w * 0.25, -h - 2); g.lineTo(-w * 0.1, -h * 0.65); g.lineTo(-w * 0.28, -h * 0.4); g.moveTo(w * 0.2, -h * 0.8); g.lineTo(w * 0.32, -h * 0.5); g.stroke(); }
    if ((o.hp ?? 1) < 0.3) for (let i = 0; i < 3; i++) smoke(g, -4 + i * 5, -h - 14 - ((t * 14 + i * 9) % 22), 6 + i, 0.35);
    if (o.flash > 0) { g.globalCompositeOperation = 'source-atop'; }
  }
  g.restore();
  if (o.flash > 0 && d < 1) { glow(g, o.x, o.y - (k ? 40 : 30), k ? 36 : 28, '#ffffff', clamp(o.flash) * 0.6); }
}
function rubble(g, k, team, d, t) {
  g.save(); g.globalAlpha *= ease(d);
  const n = k ? 9 : 6;
  for (let i = 0; i < n; i++) { const a = seed(i + 1) * TAU, r = seed(i + 9) * (k ? 24 : 17); ball(g, Math.cos(a) * r, -4 + Math.sin(a) * r * 0.4, 5 + seed(i + 5) * 5, 4 + seed(i + 7) * 3, i % 3 ? STONE_D : '#a39db6', 1.6, seed(i) * 3, false); }
  poly(g, tcol(team), [-8, -3, -2, -17, 2, -12, 3, -3], 1.6); rrect(g, -5, -6, 3, 14, 1, WOOD, 1.2);
  for (let i = 0; i < 4; i++) smoke(g, -8 + i * 5, -10 - ((t * 10 + i * 7) % 20), 7 + i, 0.4 * (1 - ((t * 10 + i * 7) % 20) / 24));
  g.restore();
}

export function drawBuilding(g, id, o) {
  const t = o.t || 0, team = o.team ? 1 : 0, atk = o.atk || 0, tc = tcol(team), rec = atk > 0 ? Math.sin(atk * Math.PI) : 0, hp = o.hp ?? 1;
  g.save(); g.globalAlpha *= o.alpha == null ? 1 : o.alpha; g.translate(o.x, o.y);
  shadow(g, 0, -1, 20, 8, 1);
  const flash = () => { if (o.flash > 0) glow(g, 0, -22, 24, '#fff', clamp(o.flash) * 0.6); };
  if (id === 'cannon') {
    ball(g, -9, -7, 7, 7, '#7a4a28', 2); ball(g, 9, -7, 7, 7, '#7a4a28', 2);
    for (const s of [-9, 9]) for (let i = 0; i < 6; i++) { const a = i * 1.047 + t * 0; g.beginPath(); g.moveTo(s, -7); g.lineTo(s + Math.cos(a) * 6, -7 + Math.sin(a) * 6); g.lineWidth = 1; g.strokeStyle = OUT; g.stroke(); }
    rrect(g, 0, -12, 28, 8, 3, STONE_D, 2);
    g.save(); g.translate(0, -17); g.rotate(o.aim ?? (team ? 1.9 : -1.2)); g.translate(-rec * 4, 0);
    rrect(g, 8, 0, 26, 12, 5, '#4a4660', 2); rrect(g, 21, 0, 6, 15, 2, '#6a6688', 1.6); ball(g, -5, 0, 7, 7, '#4a4660', 2);
    if (rec > 0.3) glow(g, 24, 0, 14, '#ffd36b', rec);
    g.restore();
    if (rec > 0.2) smoke(g, 14 + (team ? -1 : 1) * 4, -30 - rec * 6, 9, 0.5 * rec);
    poly(g, tc, [-14, -3, -9, -3, -9, 4, -14, 4], 1.2);
  } else if (id === 'archertower') {
    rrect(g, 0, -3, 36, 8, 3, STONE_D, 2);
    rrect(g, 0, -22, 26, 38, 3, '#a8794a', 2); bricks(g, 0, -22, 26, 38, 4);
    rrect(g, 0, -21, 28, 5, 1.5, tc, 1.4);
    rrect(g, 0, -44, 34, 8, 3, '#7a5430', 2);
    for (const s of [-1, 1]) rrect(g, s * 14, -50, 6, 9, 1.5, '#7a5430', 1.4);
    archerTop(g, 0, -52, team, t, atk, team ? -1 : 1);
    poly(g, tc, [-1, -66, 12, -62, -1, -58], 1.2); rrect(g, -1, -62, 2, 20, 1, '#5a3a2a', 1);
  } else if (id === 'bombtower') {
    rrect(g, 0, -3, 38, 8, 3, STONE_D, 2);
    const gr = g.createLinearGradient(-15, 0, 15, 0); gr.addColorStop(0, '#d8d2e6'); gr.addColorStop(0.6, '#a9a3bd'); gr.addColorStop(1, '#726c8a');
    g.beginPath(); g.roundRect(-15, -42, 30, 40, [4, 4, 2, 2]); g.fillStyle = gr; g.fill(); g.lineWidth = 2.2; g.strokeStyle = OUT; g.stroke(); bricks(g, 0, -22, 30, 40, 4);
    rrect(g, 0, -22, 32, 5, 1.5, tc, 1.4);
    rrect(g, 0, -45, 36, 8, 3, STONE, 2); battlements(g, 0, -53, 34, 4, STONE);
    ball(g, 0, -58 - rec * 1.5, 5, 5, '#2a2a38', 1.8); // bomb
    g.beginPath(); g.moveTo(0, -63); g.lineTo(2, -66); g.lineWidth = 1.4; g.strokeStyle = '#d9a93a'; g.stroke(); flame(g, 2, -66, 4, t, 1);
    ball(g, 0, -47, 8, 4, '#2a1a3a', 1.6);
  } else if (id === 'barracks') {
    rrect(g, 0, -3, 46, 8, 3, STONE_D, 2);
    poly(g, '#a8794a', [-20, -3, -20, -26, 0, -40, 20, -26, 20, -3], 2.2);
    poly(g, drk(tc, 0.1), [-24, -22, 0, -46, 24, -22, 0, -34], 2.2);
    poly(g, lit(tc, 0.2), [0, -46, 24, -22, 0, -34], 2);
    const open = ease(clamp(atk * 3)) * (1 - ease(clamp(atk * 3 - 2)));
    g.beginPath(); g.moveTo(-9, -3); g.lineTo(-9, -18); g.quadraticCurveTo(0, -27, 9, -18); g.lineTo(9, -3); g.closePath(); g.fillStyle = '#2a1a3a'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    g.save(); g.beginPath(); g.moveTo(-9, -3); g.lineTo(-9, -18); g.quadraticCurveTo(0, -27, 9, -18); g.lineTo(9, -3); g.closePath(); g.clip();
    g.fillStyle = '#7a5430'; g.fillRect(-9 - open * 8, -27, 9, 26); g.fillRect(0 + open * 8, -27, 9, 26); g.restore();
    rrect(g, 0, -40, 2, 14, 1, '#5a3a2a', 1); poly(g, tc, [1, -52, 14, -48, 1, -44], 1.4);
    for (const s of [-1, 1]) { ball(g, s * 14, -1, 4, 3, '#8a7a5a', 1.4); }
    if (open > 0.1) glow(g, 0, -10, 12, '#ffd36b', open * 0.7);
  }
  if (hp < 0.4) smoke(g, 6, -34 - ((t * 12) % 16), 6, 0.35);
  if (o.life != null && o.life < 0.25) { g.globalAlpha *= 0.55 + 0.45 * Math.sin(t * 20); }
  flash();
  g.restore();
}

// ------------------------------------------------------------------ arena
const TREES = [[26, 70], [334, 70], [26, 150], [336, 190], [24, 230], [338, 340], [26, 380], [334, 430], [24, 490], [336, 500], [26, 540], [300, 40], [60, 36]];
function tree(g, x, y, s) {
  shadow(g, x + 3, y + 4, 14 * s, 6 * s, 0.9);
  rrect(g, x, y - 2, 6 * s, 12 * s, 2, '#7a4a2a', 1.6);
  ball(g, x - 6 * s, y - 12 * s, 11 * s, 10 * s, '#3f9a3c', 2, 0, false); ball(g, x + 6 * s, y - 13 * s, 11 * s, 10 * s, '#4aa844', 2, 0, false); ball(g, x, y - 22 * s, 12 * s, 11 * s, '#5bbd4d', 2);
}
export function arenaBackground(dpr = 1) {
  const W = 360, H = 560, c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  for (let y = 0; y < H; y += 28) { g.fillStyle = (y / 28) % 2 ? '#6bb455' : '#78c15f'; g.fillRect(0, y, W, 28); }
  for (let x = 14; x < W - 14; x += 28) for (let y = 0; y < H; y += 28) if (((x - 14) / 28 + y / 28) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x, y, 28, 28); }
  for (let i = 0; i < 90; i++) { const x = 18 + seed(i) * (W - 36), y = 6 + seed(i + 100) * (H - 12); g.strokeStyle = 'rgba(40,110,40,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.5, y - 4); g.moveTo(x, y); g.lineTo(x + 1.5, y - 4.5); g.stroke(); }
  // paths
  const path = (x, y0, y1) => { g.fillStyle = '#d9b877'; g.beginPath(); g.roundRect(x - 17, y0, 34, y1 - y0, 10); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x - 17, y0, 5, y1 - y0); g.fillStyle = 'rgba(80,50,10,.18)'; g.fillRect(x + 12, y0, 5, y1 - y0); };
  for (const x of [90, 270]) { path(x, 130, 262); path(x, 298, 432); }
  g.fillStyle = '#d9b877'; g.beginPath(); g.ellipse(180, 62, 44, 22, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(180, 498, 44, 22, 0, 0, TAU); g.fill();
  // river
  const R = 280, wg = g.createLinearGradient(0, R - 22, 0, R + 22); wg.addColorStop(0, '#2a7fd0'); wg.addColorStop(0.5, '#59c0ff'); wg.addColorStop(1, '#2a7fd0');
  g.fillStyle = wg; g.fillRect(14, R - 22, W - 28, 44);
  g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(14, R - 24, W - 28, 3); g.fillRect(14, R + 21, W - 28, 3);
  g.fillStyle = 'rgba(30,60,110,.25)'; g.fillRect(14, R - 22, W - 28, 5);
  for (const [x, y] of [[40, R - 8], [170, R + 10], [220, R - 12], [320, R + 6]]) { ball(g, x, y, 6, 3, '#4aa844', 1.2, 0, false); }
  // bridges
  for (const bx of [90, 270]) {
    g.fillStyle = 'rgba(14,6,34,.3)'; g.fillRect(bx - 23, R + 22, 46, 5);
    const bg = g.createLinearGradient(bx - 23, 0, bx + 23, 0); bg.addColorStop(0, '#c08a52'); bg.addColorStop(0.5, '#dba868'); bg.addColorStop(1, '#a8743f');
    g.fillStyle = bg; g.fillRect(bx - 23, R - 27, 46, 54); g.strokeStyle = OUT; g.lineWidth = 2; g.strokeRect(bx - 23, R - 27, 46, 54);
    g.strokeStyle = 'rgba(70,40,10,.55)'; g.lineWidth = 1.5; for (let y = R - 27 + 9; y < R + 27; y += 9) { g.beginPath(); g.moveTo(bx - 23, y); g.lineTo(bx + 23, y); g.stroke(); }
    for (const s of [-1, 1]) { rrect(g, bx + s * 22, R - 27, 5, 7, 2, '#7a5430', 1.4); rrect(g, bx + s * 22, R + 27, 5, 7, 2, '#7a5430', 1.4); rrect(g, bx + s * 22.5, R, 3, 54, 1, '#8a5a30', 1.2); }
  }
  // side walls
  for (const sx of [0, W - 14]) {
    const wgr = g.createLinearGradient(sx, 0, sx + 14, 0); wgr.addColorStop(0, sx ? '#8a7a63' : '#b4a48c'); wgr.addColorStop(1, sx ? '#b4a48c' : '#8a7a63');
    g.fillStyle = wgr; g.fillRect(sx, 0, 14, H);
    for (let y = 4; y < H; y += 20) { g.fillStyle = 'rgba(30,18,50,.25)'; g.fillRect(sx, y, 14, 2); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(sx + 1, y + 3, 5, 8); }
    g.fillStyle = OUT; g.fillRect(sx ? sx : sx + 13, 0, 1.5, H);
  }
  // decorations
  for (const [x, y] of TREES) tree(g, x, y, 0.8 + seed(x + y) * 0.35);
  for (const [x, y, s] of [[40, 330, 1], [330, 235, 1.2], [60, 245, 0.8], [310, 330, 0.9], [34, 112, 0.9], [326, 440, 1]]) { ball(g, x, y, 9 * s, 6 * s, '#9a96ad', 1.8, 0, true); ball(g, x + 7 * s, y + 3 * s, 5 * s, 3.5 * s, '#b4b0c6', 1.4, 0, false); }
  for (let i = 0; i < 26; i++) { const x = 24 + seed(i + 400) * (W - 48), y = 20 + seed(i + 500) * (H - 40); if (Math.abs(y - R) < 40) continue; const col = ['#ff7aa8', '#ffd36b', '#fff', '#b58cff'][i % 4]; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.256) * 2.1, y + Math.sin(k * 1.256) * 2.1, 1.6, 0, TAU); g.fillStyle = col; g.fill(); } g.beginPath(); g.arc(x, y, 1.2, 0, TAU); g.fillStyle = '#ffb12e'; g.fill(); }
  const v = g.createRadialGradient(W / 2, H / 2, 150, W / 2, H / 2, 400); v.addColorStop(0, 'rgba(255,240,180,.07)'); v.addColorStop(1, 'rgba(20,10,50,.28)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  return c;
}
export function drawRiverWaves(g, t) {
  const R = 280; g.save();
  g.beginPath(); g.rect(14, R - 22, 332, 44); for (const bx of [90, 270]) g.rect(bx - 23, R - 22, 46, 44);
  g.clip('evenodd');
  g.lineWidth = 1.8; g.lineCap = 'round';
  for (let k = 0; k < 5; k++) { g.strokeStyle = `rgba(255,255,255,${0.35 + 0.1 * (k % 2)})`; g.beginPath(); const y = R - 16 + k * 8; for (let x = 14; x <= 346; x += 5) g.lineTo(x, y + Math.sin(t * 2 + x * 0.08 + k * 1.7) * 2.2); g.stroke(); }
  for (let i = 0; i < 8; i++) { const x = 14 + ((seed(i) * 332 + t * (12 + i * 3)) % 332), y = R - 18 + seed(i + 20) * 36, a = 0.5 + 0.5 * Math.sin(t * 4 + i); g.fillStyle = `rgba(255,255,255,${a * 0.7})`; g.fillRect(x - 1, y - 1, 2.4, 2.4); }
  g.restore();
}

// ------------------------------------------------------------------ chests
const CH = { wood: ['#a8703a', '#6e4220', '#d9a93a'], silver: ['#c9d2e6', '#7a86a6', '#e8eefc'], gold: ['#ffcf4a', '#b07a10', '#fff0a0'], magic: ['#a76bff', '#4a2a9a', '#ffd36b'] };
export function drawChest(g, kind, o) {
  const [c1, c2, trim] = CH[kind] || CH.wood, s = o.s || 1, op = clamp(o.open || 0), t = o.t || 0;
  g.save(); g.translate(o.x, o.y); g.scale(s, s);
  shadow(g, 0, 4, 46, 12, 1);
  if (op > 0.05 || o.glow) { glow(g, 0, -28, 70 + op * 40, kind === 'magic' ? '#c8a0ff' : '#ffe28a', (o.glow || 0) * 0.6 + op); for (let i = 0; i < 9; i++) { g.save(); g.translate(0, -30); g.rotate(i * 0.7 + t * 0.4); g.globalAlpha *= op * 0.35; poly(g, '#fff6c0', [0, 0, -6, -70, 6, -70], 0); g.restore(); } }
  // body
  const bg = g.createLinearGradient(-36, 0, 36, 0); bg.addColorStop(0, lit(c1, 0.3)); bg.addColorStop(0.5, c1); bg.addColorStop(1, c2);
  g.beginPath(); g.roundRect(-36, -34, 72, 38, 6); g.fillStyle = bg; g.fill(); g.lineWidth = 2.6; g.strokeStyle = OUT; g.stroke();
  g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 1; i < 4; i++) g.fillRect(-36, -34 + i * 9.5, 72, 1.4);
  rrect(g, -26, -15, 8, 40, 2, trim, 1.8); rrect(g, 26, -15, 8, 40, 2, trim, 1.8);
  // contents
  if (op > 0.3) { for (let i = 0; i < 6; i++) { const a = i * 0.9 + t * 2, bounce = Math.abs(Math.sin(t * 5 + i)) * 6 * op; if (kind === 'magic' && i % 2) { poly(g, '#7cf7ff', [-4 + i * 4 - 12, -40 - bounce, -9 + i * 4 - 12, -34, -4 + i * 4 - 12, -28, 1 + i * 4 - 12, -34], 1.4); } else ball(g, -20 + i * 8, -38 - bounce - op * 6, 5, 5, '#ffd36b', 1.6); } }
  // lid
  g.save(); g.translate(0, -34); g.rotate(-op * 1.15); g.translate(0, 34);
  const lg = g.createLinearGradient(0, -62, 0, -30); lg.addColorStop(0, lit(c1, 0.35)); lg.addColorStop(1, c1);
  g.beginPath(); g.moveTo(-36, -34); g.quadraticCurveTo(-36, -64, 0, -64); g.quadraticCurveTo(36, -64, 36, -34); g.closePath(); g.fillStyle = lg; g.fill(); g.lineWidth = 2.6; g.strokeStyle = OUT; g.stroke();
  rrect(g, -26, -50, 8, 26, 2, trim, 1.8); rrect(g, 26, -50, 8, 26, 2, trim, 1.8);
  rrect(g, 0, -36, 16, 14, 3, trim, 2); ball(g, 0, -36, 3, 3, OUT, 0, 0, false);
  g.beginPath(); g.ellipse(-12, -54, 12, 4, -0.3, 0, TAU); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
  g.restore(); g.restore();
}

// ------------------------------------------------------------------ spell effects
export function drawSpellFx(g, id, o) {
  const p = clamp(o.p), r = o.r || 50; g.save(); g.translate(o.x, o.y);
  if (id === 'fireball') {
    glow(g, 0, 0, r * (0.8 + p * 0.5), '#ff7a1a', (1 - p) * 1.0); glow(g, 0, 0, r * 0.55 * (1 - p * 0.5), '#fff0a0', (1 - p) * 0.9);
    g.lineWidth = 5 * (1 - p) + 1; g.strokeStyle = `rgba(255,170,60,${1 - p})`; g.beginPath(); g.arc(0, 0, r * (0.3 + ease(p) * 0.85), 0, TAU); g.stroke();
    for (let i = 0; i < 14; i++) { const a = seed(i) * TAU, d = r * (0.2 + p * (0.7 + seed(i + 3) * 0.5)); ball(g, Math.cos(a) * d, Math.sin(a) * d * 0.7 - p * 12, 3 * (1 - p) + 0.5, 3 * (1 - p) + 0.5, i % 2 ? '#ffb12e' : '#ff5a18', 0, 0, false); }
    g.fillStyle = `rgba(30,12,10,${0.35 * Math.min(1, p * 3)})`; g.beginPath(); g.ellipse(0, 0, r * 0.7, r * 0.45, 0, 0, TAU); g.fill();
  } else if (id === 'arrows') {
    const n = 22;
    for (let i = 0; i < n; i++) { const a = seed(i + 5) * TAU, d = Math.sqrt(seed(i + 40)) * r * 0.95, ph = clamp(p * 1.6 - seed(i + 80) * 0.5), x = Math.cos(a) * d, y = Math.sin(a) * d * 0.7;
      if (ph <= 0) continue; const fy = y - (1 - ease(Math.min(1, ph * 2))) * 150;
      g.save(); g.translate(x, fy); g.rotate(0.12); g.globalAlpha *= ph < 1 ? 1 : Math.max(0, 1 - (p - 0.7) * 3);
      g.strokeStyle = OUT; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 2); g.stroke(); g.strokeStyle = '#f5e6c4'; g.lineWidth = 1.7; g.stroke();
      poly(g, '#d8dff0', [0, 6, -2.8, 0, 2.8, 0], 1.2); poly(g, tcol(o.team), [0, -14, -3, -18, 0, -11, 3, -18], 1); g.restore(); }
    g.strokeStyle = `rgba(255,255,255,${0.5 * (1 - p)})`; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.ellipse(0, 0, r, r * 0.7, 0, 0, TAU); g.stroke();
  } else if (id === 'lightning') {
    const fl = p < 0.35 ? 1 - p / 0.35 : 0; glow(g, 0, 0, r * 1.3, '#bfe3ff', (1 - p) * 0.8 + fl * 0.4);
    const bolt = (x0, y0, x1, y1, w, seedv, depth) => { const n = 7; let px = x0, py = y0; g.beginPath(); g.moveTo(px, py); for (let i = 1; i <= n; i++) { const k = i / n; px = x0 + (x1 - x0) * k + (seed(seedv + i) - 0.5) * 22 * (i < n ? 1 : 0); py = y0 + (y1 - y0) * k; g.lineTo(px, py); if (depth && i === 3 + (seedv % 2)) bolt(px, py, px + (seed(seedv + 9) - 0.5) * 70, py + 38, w * 0.55, seedv + 7, 0); g.moveTo(px, py); }
      g.stroke(); };
    if (p < 0.7) { g.globalAlpha *= 1 - p / 0.7; g.lineCap = 'round'; g.lineJoin = 'round'; for (const [w, c] of [[9, 'rgba(120,180,255,.5)'], [4.5, '#d8f0ff'], [2, '#fff']]) { g.lineWidth = w; g.strokeStyle = c; const sd = Math.floor(o.x + o.y + p * 12); bolt(0, -170, 0, 0, w, sd, 1); } }
    g.globalAlpha = 1; g.strokeStyle = `rgba(190,230,255,${1 - p})`; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * ease(Math.min(1, p * 2)), 0, TAU); g.stroke();
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + p * 3; g.beginPath(); g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8 * 0.7); g.lineTo(Math.cos(a + 0.2) * r * 0.55, Math.sin(a + 0.2) * r * 0.4); g.lineWidth = 1.6; g.strokeStyle = `rgba(210,240,255,${(1 - p) * 0.9})`; g.stroke(); }
  } else if (id === 'freeze') {
    const e = ease(Math.min(1, p * 2.2)), fade = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    g.globalAlpha *= fade; glow(g, 0, 0, r * 1.1 * e, '#9fe6ff', 0.7, true);
    g.fillStyle = 'rgba(190,235,255,.35)'; g.beginPath(); g.ellipse(0, 0, r * e, r * e * 0.72, 0, 0, TAU); g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(235,250,255,.85)'; g.stroke();
    for (let i = 0; i < 12; i++) { const a = i * 0.5236 + seed(i) * 0.3, d = r * e * (0.35 + seed(i + 3) * 0.6), h = 12 + seed(i + 6) * 16; poly(g, i % 2 ? '#bff0ff' : '#8fd8ff', [Math.cos(a) * d - 4, Math.sin(a) * d * 0.7, Math.cos(a) * d, Math.sin(a) * d * 0.7 - h * e, Math.cos(a) * d + 4, Math.sin(a) * d * 0.7], 1.5); }
    for (let i = 0; i < 10; i++) { const a = seed(i + 50) * TAU, d = r * seed(i + 60), tw = 0.5 + 0.5 * Math.sin(p * 20 + i); star(g, Math.cos(a) * d, Math.sin(a) * d * 0.7 - p * 10, 3 * tw, 4, '#fff', 0, 0.3); }
  }
  g.restore();
}
