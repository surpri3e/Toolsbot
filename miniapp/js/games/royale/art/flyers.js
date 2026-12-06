// Flying units: dragon, bats, phoenix, fairy, gargoyle.
import { OUT, TAU, ball, rrect, poly, limb, glow, eyes, flame, star, lit, drk, rgba } from './helpers.js';

// bat-style wing extending to +x / up from (x,y); side=-1 mirrors
function wing(g, x, y, L, ang, side, col, bone, memb2) {
  g.translate(x, y); g.scale(side, 1); g.rotate(-ang);
  g.beginPath(); g.moveTo(0, 1);
  g.lineTo(L * 0.5, -L * 0.62);
  g.lineTo(L * 0.4, -L * 1.0); g.quadraticCurveTo(L * 0.6, -L * 0.62, L * 0.95, -L * 0.88);
  g.quadraticCurveTo(L * 0.8, -L * 0.45, L * 1.05, -L * 0.22);
  g.quadraticCurveTo(L * 0.6, -L * 0.22, L * 0.2, L * 0.34);
  g.closePath(); g.fillStyle = col; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke();
  if (memb2) { g.beginPath(); g.moveTo(L * 0.1, -0.1 * L); g.lineTo(L * 0.5, -L * 0.6); g.lineTo(L * 0.95, -L * 0.85); g.quadraticCurveTo(L * 0.7, -L * 0.4, L * 0.3, -L * 0.1); g.closePath(); g.fillStyle = memb2; g.fill(); }
  g.beginPath(); g.moveTo(0, 1); g.lineTo(L * 0.5, -L * 0.62); g.lineTo(L * 0.4, -L * 1.0); g.moveTo(L * 0.5, -L * 0.62); g.lineTo(L * 0.95, -L * 0.88); g.moveTo(L * 0.5, -L * 0.62); g.lineTo(L * 1.05, -L * 0.22);
  g.lineWidth = Math.max(1.8, L * 0.1); g.lineCap = 'round'; g.strokeStyle = OUT; g.stroke();
  g.lineWidth = Math.max(1, L * 0.05); g.strokeStyle = bone; g.stroke();
  g.rotate(ang); g.scale(side, 1); g.translate(-x, -y);
}

function dragon(g, p) {
  const t = p.t, hv = p.hover || 0, fl = Math.sin(t * (p.moving ? 9 : 6)), fa = 0.55 + fl * 0.5;
  g.translate(0, -14 + hv);
  const kb = p.kb, kf = p.kf;
  // tail
  g.lineCap = 'round'; g.beginPath(); g.moveTo(-6, -6); g.bezierCurveTo(-14, -3, -20 + Math.sin(t * 4) * 2, -4, -23, -12 + Math.sin(t * 4 + 1) * 2);
  g.lineWidth = 8; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 4.5; g.strokeStyle = '#4eb446'; g.stroke();
  poly(g, '#ffd84a', [-23, -12, -29, -13, -25, -17], 1.8); poly(g, '#e8b93a', [-23, -12, -27, -8, -29, -13], 1.8);
  wing(g, -4, -15, 22, fa, -1, '#7ed860', '#2f7d3a', '#a8ee80');
  wing(g, 4, -15, 22, fa, 1, '#68cf56', '#2f7d3a', '#94e676');
  // feet
  for (let i = -1; i <= 1; i += 2) { ball(g, i * 5 + 1, -1.5, 4, 2.8, '#3f9f48'); for (let c = 0; c < 2; c++) poly(g, '#f6e7ae', [i * 5 + 3 + c * 1.5 - 3, -0.6, i * 5 + 3.4 + c * 1.5 - 3, 1, i * 5 + 4.4 + c * 1.5 - 3, -0.6], 1); }
  // body
  for (let i = 0; i < 3; i++) poly(g, '#f6e7ae', [-7 + i * 3.5, -18 - i * 0.4, -5.5 + i * 3.5, -23 - i * 0.6, -3.5 + i * 3.5, -18.6], 1.6);
  ball(g, 0, -9.5, 11, 10, '#58c24c');
  ball(g, 2.4, -8, 6.8, 7.6, '#f6e7ae', 0, 0, false);
  g.strokeStyle = 'rgba(27,18,48,.35)'; g.lineWidth = 1.2; g.beginPath(); for (let i = 0; i < 3; i++) { g.moveTo(-1.5, -12 + i * 3.4); g.quadraticCurveTo(2.4, -10 + i * 3.4, 6.5, -12 + i * 3.4); } g.stroke();
  g.beginPath(); g.ellipse(0, -9.5, 11, 10, 0, 0, TAU); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
  // scarf
  rrect(g, 5, -16, 6, 11, 2.5, p.tc, 1.8);
  poly(g, p.tc, [2, -15, -3, -12 + Math.sin(t * 6) * 1.5, -5, -8 + Math.sin(t * 6), 1, -11], 1.6);
  // head
  const hx = 10, hy = -22 - kb * 1;
  poly(g, '#f6e7ae', [hx - 4, hy - 5, hx - 6, hy - 12, hx - 1, hy - 6.5], 1.8); poly(g, '#f6e7ae', [hx + 2, hy - 6.5, hx + 3, hy - 13, hx + 6, hy - 6], 1.8);
  ball(g, hx, hy, 8.6, 7.6, '#62cc54');
  const mo = (kb > 0.1 ? kb * 3 : 0) + kf * 4;
  if (mo > 0.3) { ball(g, hx + 8, hy + 2.5 + mo * 0.6, 5.2, 2.4 + mo * 0.5, '#8a1a2a'); }
  ball(g, hx + 8, hy + 0.4 - mo * 0.4, 5.8, 3.6, '#78dc66');
  ball(g, hx + 10.5, hy - 1.2 - mo * 0.4, 1, 0.8, OUT, 0, 0, false);
  ball(g, hx + 3.4, hy - 2.4, 3, 3.2, '#fff', 1.4, 0, false); ball(g, hx + 4.4, hy - 2.2, 1.6, 1.9, OUT, 0, 0, false);
  g.beginPath(); g.moveTo(hx, hy - 6); g.lineTo(hx + 7, hy - 3.6); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
  if (kf > 0.05 || p.atk > 0.75) {
    const s = 8 + kf * 12; g.translate(hx + 12, hy + 2); g.rotate(Math.PI / 2);
    glow(g, -s * 0.8, 0, s * 1.5, '#ff8a1e', 0.8);
    flame(g, 0, 0, s, t, 1); flame(g, 5, -s * 0.5, s * 0.7, t, 2); flame(g, -5, -s * 0.5, s * 0.7, t, 3);
    g.rotate(-Math.PI / 2); g.translate(-hx - 12, -hy - 2);
  } else if (kb > 0.1) glow(g, hx + 11, hy + 2, 6 * kb, '#ff9a2e', 0.8);
}

function bats(g, p) {
  const t = p.t, hv = p.hover || 0, fa = 0.5 + Math.sin(t * (p.moving ? 17 : 13)) * 0.65;
  g.translate(0, -10 + hv * 0.8);
  const kb = p.kb, kf = p.kf;
  wing(g, -3, -7, 14, fa, -1, '#8a4fd8', '#3a1a66', '#a874f0'); wing(g, 3, -7, 14, fa, 1, '#7c42c8', '#3a1a66', '#9a64e6');
  // feet
  for (let i = -1; i <= 1; i += 2) { limb(g, i * 2, -1.5, i * 2.4, 0.8, 1.8, '#4a2a7a', 1.5); }
  ball(g, 0, -7, 6.2, 6.6, '#8350cf');
  ball(g, 0.8, -5.4, 3.6, 4, p.tc, 1.2, 0, false);
  const hx = 1.4, hy = -14 - kf * 0.5;
  poly(g, '#6a38b4', [hx - 6, hy - 2, hx - 6.5, hy - 11, hx - 1.5, hy - 5], 1.8); poly(g, '#6a38b4', [hx + 1.5, hy - 5, hx + 6.5, hy - 11, hx + 6.8, hy - 2], 1.8);
  poly(g, '#e8a0d0', [hx - 5.2, hy - 3.5, hx - 5.2, hy - 8.4, hx - 2.4, hy - 5], 0); poly(g, '#e8a0d0', [hx + 2.6, hy - 5, hx + 5.4, hy - 8.4, hx + 5.6, hy - 3.5], 0);
  ball(g, hx, hy, 6.8, 6, '#9560dc');
  ball(g, hx + 0.8, hy + 1.5, 4, 3, '#d4b4f4', 0, 0, false);
  for (let i = -1; i <= 1; i += 2) { g.beginPath(); g.ellipse(hx + 0.8 + i * 3.1, hy - 0.8, 2.2, 2.4, 0, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.1; g.strokeStyle = OUT; g.stroke(); ball(g, hx + 1.4 + i * 3.1, hy - 0.4, 1.1, 1.5, '#e01a3a', 0, 0, false); }
  g.beginPath(); g.moveTo(hx - 4.4, hy - 4.2); g.lineTo(hx - 0.3, hy - 1.8); g.moveTo(hx + 6, hy - 4.2); g.lineTo(hx + 3.2, hy - 2); g.lineWidth = 1.8; g.strokeStyle = OUT; g.stroke();
  const mo = kb * 1.5 + kf * 2;
  g.beginPath(); g.ellipse(hx + 1, hy + 3.4, 2.6, 1.3 + mo, 0, 0, TAU); g.fillStyle = '#3a0f2a'; g.fill();
  poly(g, '#fff', [hx - 1.2, hy + 2.8, hx - 0.4, hy + 5, hx + 0.4, hy + 2.8], 1); poly(g, '#fff', [hx + 1.8, hy + 2.8, hx + 2.6, hy + 5, hx + 3.2, hy + 2.8], 1);
}

function phoenix(g, p) {
  const t = p.t, hv = p.hover || 0, fl = Math.sin(t * (p.moving ? 9 : 7)), fa = 0.5 + fl * 0.55;
  g.translate(0, -8 + hv);
  for (let i = 0; i < 5; i++) { const q = (t * 1.6 + i * 0.2) % 1; glow(g, -10 - q * 20, -12 + Math.sin(t * 5 + i) * 3, 8 * (1 - q * 0.6), i % 2 ? '#ff7a1a' : '#ffc03a', 0.7 * (1 - q)); }
  const tails = [[-0.5, 26, '#ff5a1a'], [0.05, 22, '#ff8a2a'], [0.6, 18, '#ffb040']];
  for (let i = 0; i < 3; i++) { g.translate(-8, -12 + i); g.rotate(-Math.PI / 2 + tails[i][0] + Math.sin(t * 4 + i) * 0.12); flame(g, 0, 0, tails[i][1], t, i * 1.7); g.rotate(Math.PI / 2 - tails[i][0] - Math.sin(t * 4 + i) * 0.12); g.translate(8, 12 - i); }
  wing(g, -2, -15, 24, fa, -1, '#ff7a1a', '#c8300a', '#ffc03a'); wing(g, 4, -15, 24, fa, 1, '#ff8a22', '#c8300a', '#ffd25a');
  for (let s = -1; s <= 1; s += 2) { g.translate(s * (4 + 20 * Math.cos(fa)), -15 - 22 * Math.sin(fa) * 0.9); flame(g, 0, 0, 9, t, s * 2); g.translate(-s * (4 + 20 * Math.cos(fa)), 15 + 22 * Math.sin(fa) * 0.9); }
  for (let i = -1; i <= 1; i += 2) { limb(g, i * 2.5, -5, i * 3, -0.5, 1.8, '#ffc03a', 1.4); }
  ball(g, 0, -13, 10.5, 8.4, '#ff6a1a');
  ball(g, 2.5, -11.5, 6.4, 5, '#ffd84a', 0, 0, false);
  g.beginPath(); g.ellipse(0, -13, 10.5, 8.4, 0, 0, TAU); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
  const hx = 9, hy = -20 - p.kb * 1;
  for (let i = 0; i < 3; i++) { g.translate(hx - 3 + i * 2.2, hy - 5); g.rotate(-0.5 + i * 0.4); flame(g, 0, 0, 8 - i, t, i); g.rotate(0.5 - i * 0.4); g.translate(-(hx - 3 + i * 2.2), -(hy - 5)); }
  rrect(g, 4.8, -17.5, 4, 9, 2, p.tc, 1.6); ball(g, 6.5, -13, 2, 2, lit(p.tc, 0.5), 1, 0, false); glow(g, 6.5, -13, 6, p.tc, 0.5);
  ball(g, hx, hy, 6.4, 6, '#ff7a22');
  const mo = p.kf * 3;
  poly(g, '#ffd84a', [hx + 4, hy - 1.8, hx + 12, hy + 0.6 - mo * 0.3, hx + 4, hy + 1], 1.8); poly(g, '#e8a020', [hx + 4, hy + 0.6, hx + 11, hy + 1.2 + mo, hx + 4, hy + 3.2], 1.8);
  ball(g, hx + 1.4, hy - 1.6, 2.1, 2.3, '#fff', 1.3, 0, false); ball(g, hx + 2, hy - 1.4, 1.1, 1.4, OUT, 0, 0, false);
  g.beginPath(); g.moveTo(hx - 2, hy - 4); g.lineTo(hx + 4, hy - 2.6); g.lineWidth = 1.6; g.strokeStyle = OUT; g.stroke();
  if (p.kf > 0.05) { glow(g, hx + 14, hy + 1, 10 * p.kf + 4, '#ffd060', 0.8); }
}

function fairy(g, p) {
  const t = p.t, hv = p.hover || 0, fa = Math.sin(t * (p.moving ? 24 : 18));
  g.translate(0, -11 + hv);
  const kb = p.kb, kf = p.kf;
  // wind ribbons
  for (let r = 0; r < 2; r++) {
    g.beginPath();
    for (let i = 0; i <= 14; i++) { const s = i / 14, a = t * 3.5 + s * 6 + r * Math.PI, R = 6 + s * 8; const x = Math.cos(a) * R * 1.1 - s * 6, y = -9 + s * 10 + Math.sin(a) * R * 0.4; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.lineCap = 'round'; g.lineWidth = 3.4; g.strokeStyle = 'rgba(20,130,140,.55)'; g.stroke(); g.lineWidth = 1.7; g.strokeStyle = 'rgba(225,255,250,.95)'; g.stroke();
  }
  // wings (two pairs)
  for (let s = -1; s <= 1; s += 2) for (let q = 0; q < 2; q++) {
    g.translate(s * 1.5, -9); g.rotate(s * (0.9 + q * 1.4 - fa * 0.3));
    g.beginPath(); g.ellipse(0, -8 + q * 0, 4.4 - q, 9.5 - q * 2.5, 0, 0, TAU);
    g.fillStyle = q ? 'rgba(170,255,240,.75)' : 'rgba(205,255,248,.82)'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#1b6a7a'; g.stroke();
    g.beginPath(); g.moveTo(0, -1); g.lineTo(0, -15); g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke();
    g.rotate(-s * (0.9 + q * 1.4 - fa * 0.3)); g.translate(-s * 1.5, 9);
  }
  // dress / body
  poly(g, '#2fc9b8', [-3.6, -9, 3.6, -9, 6, -2, 0, 0, -6, -2], 1.8);
  poly(g, p.tc, [-3.8, -9, 3.8, -9, 4.3, -6.6, -4.3, -6.6], 1.4);
  ball(g, -2, -1, 1.8, 1.4, '#ffe0c8', 1.2, 0, false); ball(g, 2, -1, 1.8, 1.4, '#ffe0c8', 1.2, 0, false);
  const hx = 1, hy = -15.5;
  poly(g, '#14a8a8', [hx - 5, hy - 2, hx - 11 + fa, hy + 0, hx - 6, hy + 3], 1.6);
  ball(g, hx, hy, 5.6, 5.4, '#ffe0c8');
  for (let i = 0; i < 4; i++) poly(g, i % 2 ? '#14a8a8' : '#2fd0c0', [hx - 5 + i * 3.2, hy - 3, hx - 4 + i * 3.2 + (i - 1.5) * 0.8, hy - 9 - (i % 2) * 2, hx - 2 + i * 3.2, hy - 3], 1.6);
  ball(g, hx - 1, hy - 3.4, 5.2, 2.6, '#14a8a8', 0, 0, false);
  eyes(g, hx + 1.6, hy + 0.4, 2.2, 1.5, 1.9, 0.6, '#0a4a6a');
  g.beginPath(); g.arc(hx + 2, hy + 2.6, 1.4, 0.2, Math.PI - 0.2); g.lineWidth = 1.1; g.strokeStyle = OUT; g.stroke();
  star(g, hx + 0.5, hy - 7, 2.2, 5, p.tc, 1, 0.5);
  // wand
  const wx = 6.5 + kf * 3 - kb * 2, wy = -5 - kb * 5, ang = 0.5 - kb * 0.7 + kf * 0.7;
  limb(g, 3, -7, wx, wy, 2.2, '#2fc9b8', 1.4);
  g.translate(wx, wy); g.rotate(ang);
  limb(g, 0, 2, 0, -9, 1.8, '#fff0b0', 1.2); glow(g, 0, -12, 9 + kf * 6, '#fff0a0', 0.9);
  star(g, 0, -12, 4.4, 5, '#ffe45a', 1.5, 0.45);
  g.rotate(-ang); g.translate(-wx, -wy);
}

function gargoyle(g, p) {
  const t = p.t, hv = p.hover || 0, fa = 0.45 + Math.sin(t * (p.moving ? 7 : 5)) * 0.5;
  g.translate(0, -8 + hv);
  const kb = p.kb, kf = p.kf, st = '#999aae', sd = '#6f7088';
  g.beginPath(); g.moveTo(-6, -6); g.quadraticCurveTo(-14, -2, -17, -9); g.lineWidth = 6; g.lineCap = 'round'; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = st; g.stroke();
  poly(g, sd, [-17, -9, -21, -13, -16, -13], 1.6);
  wing(g, -5, -16, 19, fa, -1, '#6c6c86', '#aeb0c4', '#585872'); wing(g, 5, -16, 19, fa, 1, '#777792', '#aeb0c4', '#62627c');
  for (let i = -1; i <= 1; i += 2) { ball(g, i * 5, -1.8, 4.2, 2.8, sd); for (let c = -1; c <= 1; c++) poly(g, '#d8d8e8', [i * 5 + c * 1.6 - 0.7, 0.4, i * 5 + c * 1.6, 2.6, i * 5 + c * 1.6 + 0.7, 0.4], 0.9); }
  ball(g, 0, -13, 9.5, 10.5, st);
  g.strokeStyle = 'rgba(27,18,48,.4)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-5, -17); g.lineTo(-2, -13); g.lineTo(-4, -9); g.moveTo(5, -6); g.lineTo(2, -9); g.stroke();
  for (let i = 0; i < 4; i++) ball(g, -5 + i * 3.4, -15 + (i % 2) * 7, 0.9, 0.9, '#c8c8d8', 0, 0, false);
  rrect(g, 0, -7, 14, 3.4, 1.5, p.tc, 1.6);
  poly(g, p.tc, [-3, -17, 3, -17, 2.4, -11, 0, -8.5, -2.4, -11], 1.6); glow(g, 0, -13, 7, p.tc, 0.5);
  // arms
  for (let i = -1; i <= 1; i += 2) {
    const ax = i * 11 + (i > 0 ? kf * 6 - kb * 3 : 0), ay = -9 + (i > 0 ? kf * 3 - kb * 5 : 0) + fa * i;
    limb(g, i * 6, -17, ax, ay, 4, '#85869c'); ball(g, ax, ay, 3.6, 3.4, st);
    for (let c = -1; c <= 1; c++) poly(g, '#e0e0f0', [ax + c * 1.8 - 0.9, ay + 2.4, ax + c * 1.9, ay + 6, ax + c * 1.8 + 0.9, ay + 2.4], 1);
  }
  const hx = 4, hy = -26;
  poly(g, '#d6d6e6', [hx - 6, hy - 4, hx - 12, hy - 9, hx - 11, hy - 14, hx - 5, hy - 8], 1.8); poly(g, '#d6d6e6', [hx + 4, hy - 8, hx + 8, hy - 15, hx + 11, hy - 8, hx + 7, hy - 3], 1.8);
  ball(g, hx, hy, 8.6, 7.6, st);
  ball(g, hx + 2, hy + 3.2, 5.8, 3.8, '#a8a9bc', 0, 0, false);
  for (let i = -1; i <= 1; i += 2) { glow(g, hx + 2 + i * 3.6, hy - 1, 6, '#ff2a2a', 0.9); g.beginPath(); g.ellipse(hx + 2 + i * 3.6, hy - 1, 2.3, 1.9, i * 0.3, 0, TAU); g.fillStyle = '#ff5a40'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = OUT; g.stroke(); }
  g.beginPath(); g.moveTo(hx - 3, hy - 5); g.lineTo(hx + 1, hy - 2.4); g.moveTo(hx + 9, hy - 5.4); g.lineTo(hx + 5.2, hy - 2.4); g.lineWidth = 2.2; g.strokeStyle = OUT; g.stroke();
  const mo = kb * 1.5 + kf * 2.5;
  g.beginPath(); g.ellipse(hx + 2.4, hy + 4.6, 3.8, 1.5 + mo, 0, 0, TAU); g.fillStyle = '#2a1a30'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = OUT; g.stroke();
  poly(g, '#fff', [hx - 0.6, hy + 3.4, hx + 0.4, hy + 6, hx + 1.4, hy + 3.4], 1); poly(g, '#fff', [hx + 3.6, hy + 3.4, hx + 4.6, hy + 6, hx + 5.6, hy + 3.4], 1);
}

export const FLY = {
  dragon: { sr: 13, spd: 9, bobAmp: 0, lift: 14, lunge: 2, draw: dragon },
  bats: { sr: 8, spd: 9, bobAmp: 0, lift: 10, lunge: 2, draw: bats },
  phoenix: { sr: 12, spd: 9, bobAmp: 0, lift: 12, lunge: 2, draw: phoenix },
  fairy: { sr: 7, spd: 9, bobAmp: 0, lift: 12, lunge: 1, draw: fairy },
  gargoyle: { sr: 11, spd: 9, bobAmp: 0, lift: 12, lunge: 2, draw: gargoyle },
};
