// Ground units + drawUnit dispatcher. Characters face +x (right); face=-1 mirrors.
import { OUT, TAU, BLUE, RED, tcol, clamp, ease, lerp, lit, drk, rgba, ball, rrect, poly, limb, shadow, glow, smoke, eyes, flame, blade, arcTrail, star } from './helpers.js';
import { FLY } from './flyers.js';

export const P = { t: 0, w: 0, s: 0, moving: false, atk: 0, k: 0, kb: 0, kf: 0, bob: 0, team: 0, tc: BLUE, td: '', tl: '', lift: 0 };
const G = {};

function human(g, p, c) {
  const hip = -c.lh - p.bob, sh = hip - c.th, tw = c.tw;
  G.hip = hip; G.sh = sh; G.tw = tw; G.hr = c.hr; G.hx = c.hx || 0; G.hy = sh - c.hr * 0.62 + (c.hy || 0);
  const ax = c.ax == null ? 3 : c.ax;
  G.rx = tw + ax; G.ry = sh + c.th * 0.78; G.lx = -(tw + ax); G.ly = G.ry; G.ang = 0;
  if (p.moving) { const a = p.s * (c.arm == null ? 2.5 : c.arm); G.ry += a; G.ly -= a; }
  if (c.back) c.back(g, p, G);
  if (c.custom) c.custom(g, p, G);
  else {
    for (let j = 0; j < 2; j++) {
      const i = j ? 1 : -1, ph = p.moving ? Math.sin(p.w + (j ? 0 : Math.PI)) : 0;
      const lift = Math.max(0, ph) * c.step, fx = i * c.lx;
      limb(g, i * c.lx * 0.7, hip + 2, fx, -lift - c.bh, c.lw, c.leg);
      ball(g, fx + i * 0.5, -lift - c.bh + 1, c.bw, c.bh, c.boot);
    }
    rrect(g, 0, sh + c.th / 2, tw * 2, c.th, c.tr || 4, c.torso);
  }
  if (c.body) c.body(g, p, G);
  if (c.pose) c.pose(p, G);
  limb(g, -tw + 1, sh + 3.5, G.lx, G.ly, c.aw, c.sleeve);
  if (c.itemL) c.itemL(g, p, G);
  ball(g, G.lx, G.ly, c.hr2, c.hr2, c.hand);
  c.head(g, p, G);
  limb(g, tw - 1, sh + 3.5, G.rx, G.ry, c.aw, c.sleeve);
  if (c.itemR) c.itemR(g, p, G);
  ball(g, G.rx, G.ry, c.hr2, c.hr2, c.hand);
  if (c.front) c.front(g, p, G);
}
const slash = (g, p, x, y, r, rot) => {
  if (p.atk > 0.7) arcTrail(g, x, y, r, rot - 1.9, rot - 0.2, 5, 'rgba(255,255,255,' + (0.55 * (1 - Math.abs(p.atk - 0.85) / 0.3)).toFixed(2) + ')');
};
const mouth = (g, x, y, w, col = OUT) => { g.beginPath(); g.arc(x, y, w, 0.15, Math.PI - 0.15); g.lineWidth = 1.5; g.strokeStyle = col; g.stroke(); };

// ---------------- KNIGHT ----------------
const KNIGHT = {
  lh: 7, th: 10, tw: 8, hr: 7.5, lx: 4.5, lw: 4.5, step: 3.5, bw: 4.8, bh: 3, leg: '#6c7fa6', boot: '#4a5578', torso: '#9bb2d6', sleeve: '#7e93b8', hand: '#c4d2e8', aw: 4.5, hr2: 3.3,
  back(g, p, G) {
    const sw = Math.sin(p.t * 3) * 1.5 + (p.moving ? 2.5 + p.s * 1.5 : 0);
    poly(g, p.tc, [-G.tw + 1, G.sh + 1, G.tw - 1, G.sh + 1, G.tw + 3 - sw, G.hip + 6, -G.tw - 3 - sw, G.hip + 7], 2);
    poly(g, p.td, [-G.tw + 2, G.hip + 2, G.tw - 2, G.hip + 2, G.tw + 3 - sw, G.hip + 6, -G.tw - 3 - sw, G.hip + 7], 0);
  },
  body(g, p, G) {
    rrect(g, 0, G.sh + 6, 5.5, 11, 2, p.tc, 1.5);
    rrect(g, 0, G.hip - 1.5, 16, 3, 1, '#6b4a2a', 1.5); rrect(g, 0, G.hip - 1.5, 4, 3.4, 1, '#e8b93a', 1.2);
    ball(g, -G.tw + 1, G.sh + 2, 4.4, 3.6, '#b9c9e6'); ball(g, G.tw - 1, G.sh + 2, 4.4, 3.6, '#b9c9e6');
  },
  pose(p, G) {
    const k = p.k; G.rx = G.tw + 4 + p.kf * 5 - p.kb * 4; G.ry = G.sh + 7 - p.kb * 11 + p.kf * 5;
    G.ang = 0.35 + (k < 0 ? 1.95 * k : 1.55 * k); G.lx += p.kf * 2;
  },
  itemL(g, p, G) {
    const x = G.lx - 3, y = G.ly + 2;
    poly(g, '#c4d2e8', [x - 8, y - 10, x + 7, y - 10, x + 7, y + 3, x - 0.5, y + 14, x - 8, y + 3], 2);
    poly(g, p.tc, [x - 5.5, y - 7.5, x + 4.5, y - 7.5, x + 4.5, y + 2, x - 0.5, y + 10, x - 5.5, y + 2], 0);
    poly(g, p.td, [x - 0.5, y - 7.5, x + 4.5, y - 7.5, x + 4.5, y + 2, x - 0.5, y + 10], 0);
    ball(g, x - 0.5, y - 1, 2.6, 2.6, '#f0c040', 1.4);
  },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr, sw = Math.sin(p.t * 5) * 1.5 + (p.moving ? p.s * 1.5 : 0);
    g.beginPath(); g.moveTo(x - 2, y - r + 2); g.bezierCurveTo(x - 4 + sw, y - r - 14, x - 15 + sw, y - r - 9, x - 15 + sw, y - r + 1);
    g.bezierCurveTo(x - 10 + sw, y - r - 4, x - 6, y - r, x + 3, y - r + 3); g.closePath();
    g.fillStyle = p.tc; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    ball(g, x, y, r, r, '#aebfdc');
    g.fillStyle = OUT; g.beginPath(); g.roundRect(x - r * 0.45, y - 1.6, r * 1.45, 3.6, 1.6); g.fill();
    g.fillStyle = '#fff'; g.fillRect(x + 1.5, y - 0.6, 1.8, 1.6); g.fillRect(x + 5, y - 0.6, 1.8, 1.6);
    ball(g, x, y - r + 1, 2.6, 2, '#e8b93a', 1.4);
    g.beginPath(); g.moveTo(x + 1, y - r + 1.5); g.lineTo(x + 1, y - 2.5); g.lineWidth = 1.6; g.strokeStyle = 'rgba(27,18,48,.7)'; g.stroke();
  },
  itemR(g, p, G) { blade(g, G.rx, G.ry, G.ang, 16, 2.7, '#e3ecf8'); slash(g, p, G.rx, G.ry, 15, G.ang + Math.PI / 2 + 1.4 - 1.2 + 0.4); },
};

// ---------------- ARCHER ----------------
const ARCHER = {
  lh: 6.5, th: 9, tw: 6.5, hr: 7.6, hy: 0.5, lx: 3.8, lw: 3.8, step: 3.2, bw: 4.2, bh: 2.8, leg: '#7a5a3a', boot: '#5b3d24', torso: '#4faa56', sleeve: '#3f9248', hand: '#f1c6a0', aw: 3.8, hr2: 2.8, tr: 4, arm: 1.5,
  back(g, p, G) {
    const sw = Math.sin(p.t * 3) * 1 + (p.moving ? 1.5 : 0);
    poly(g, '#35863f', [-G.tw, G.sh + 1, G.tw, G.sh + 1, G.tw + 3 - sw, G.hip + 5, -G.tw - 3 - sw, G.hip + 6], 2);
    g.save(); g.translate(-G.tw - 1, G.sh - 1); g.rotate(-0.45);
    rrect(g, 0, 0, 5.5, 13, 2, '#7b4e2c'); ball(g, 0, 6, 3, 1.6, '#4a2e18', 1.2);
    for (let i = 0; i < 3; i++) { g.fillStyle = i == 1 ? p.tc : '#f4f0e0'; g.beginPath(); g.moveTo(-2 + i * 2, -6); g.lineTo(-2 + i * 2 - 1, -11); g.lineTo(-2 + i * 2 + 1.2, -11); g.fill(); }
    g.restore();
  },
  body(g, p, G) {
    poly(g, p.tc, [-G.tw + 1, G.sh + 1.5, -G.tw + 5, G.sh + 1.5, G.tw - 1, G.hip - 1, G.tw - 5, G.hip - 1], 1.8);
    rrect(g, 0, G.hip - 1.5, 13.5, 3, 1, '#6b4a2a', 1.4);
  },
  pose(p, G) {
    G.rx = G.tw + 8; G.ry = G.sh + 4.5 + (p.moving ? 0 : 0);
    G.lx = G.tw + 4 - p.kb * 11; G.ly = G.sh + 5.5;
    if (p.moving) { G.ry = G.sh + 4.5 + p.s * 1; G.ly = G.sh + 5.5 - p.s; }
  },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    poly(g, '#2f7d3a', [x - r + 1, y - 1, x - r - 6, y + 4, x - r + 1, y + 7], 2);
    ball(g, x, y, r + 0.8, r, '#46a652');
    ball(g, x + 1.8, y + 1.8, 5.4, 4.8, '#f1c6a0', 1.6, 0, false);
    eyes(g, x + 2.2, y + 1.2, 2.3, 1.5, 1.8, 0.7);
    mouth(g, x + 3.5, y + 3.2, 1.3);
    g.beginPath(); g.arc(x, y - 1, r + 1.4, Math.PI * 1.1, Math.PI * 1.95); g.lineWidth = 2; g.strokeStyle = '#2f7d3a'; g.stroke();
    poly(g, p.tc, [x - 1, y - r + 1, x + 1, y - r - 8, x + 4, y - r + 1], 1.6);
  },
  itemR(g, p, G) {
    const bx = G.rx, by = G.ry, px = G.lx, py = G.ly;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(bx - 1, by - 13); g.quadraticCurveTo(bx + 11, by, bx - 1, by + 13);
    g.lineWidth = 6; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 3; g.strokeStyle = '#a86a32'; g.stroke();
    g.beginPath(); g.moveTo(bx - 1, by - 13); g.lineTo(px, py); g.lineTo(bx - 1, by + 13); g.lineWidth = 1.2; g.strokeStyle = '#f4efe2'; g.stroke();
    if (p.kb > 0.02 || p.atk === 0) {
      g.beginPath(); g.moveTo(px, py); g.lineTo(bx + 9, by); g.lineWidth = 1.8; g.strokeStyle = '#d8c8a0'; g.stroke();
      poly(g, '#dfe6f0', [bx + 8, by - 2, bx + 13, by, bx + 8, by + 2], 1.2);
      poly(g, p.tc, [px, py, px + 3, py - 2, px + 3, py + 2], 1);
    }
  },
};

// ---------------- GOBLIN ----------------
const GOBLIN = {
  lh: 5, th: 7.5, tw: 5.6, hr: 7.2, hx: 2, hy: 1, lx: 3.6, lw: 3.6, step: 3, bw: 4, bh: 2.5, leg: '#5ea63a', boot: '#6b4524', torso: null, sleeve: '#6cb844', hand: '#7fcf4a', aw: 3.4, hr2: 2.8, arm: 3.5, ax: 3,
  custom(g, p, G) {
    for (let j = 0; j < 2; j++) {
      const i = j ? 1 : -1, ph = p.moving ? Math.sin(p.w + (j ? 0 : Math.PI)) : 0, lift = Math.max(0, ph) * 3, fx = i * 3.6 + (p.moving ? ph * 1.5 : 0);
      limb(g, i * 2.6, G.hip + 2, fx, -lift - 2.5, 3.6, '#5ea63a'); ball(g, fx + 0.8, -lift - 1.4, 4, 2.5, '#6b4524');
    }
    rrect(g, 1, G.sh + 3.8, 11.6, 7.8, 3.5, p.tc);
    rrect(g, 1, G.hip - 1.6, 11.6, 2.6, 1, '#5a3a1c', 1.2);
  },
  pose(p, G) { G.rx = G.tw + 4 + p.kf * 5 - p.kb * 4; G.ry = G.sh + 6 - p.kb * 8 + p.kf * 4; G.ang = 0.5 + (p.k < 0 ? 1.6 * p.k : 1.5 * p.k); G.lx += 2; },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr, fl = Math.sin(p.t * 12) * (p.moving ? 1.5 : 0.4);
    poly(g, '#6cbd3f', [x - r + 2, y - 2, x - r - 10, y - 8 + fl, x - r - 6, y + 1, x - r + 1, y + 4], 2);
    poly(g, '#6cbd3f', [x + r - 2, y - 2, x + r + 10, y - 9 - fl, x + r + 5, y + 1, x + r - 1, y + 4], 2);
    poly(g, '#e89aa0', [x - r - 1, y - 2, x - r - 7, y - 6 + fl, x - r - 4, y + 0], 0);
    ball(g, x, y, r, r - 0.6, '#7fcf4a');
    eyes(g, x + 1.8, y - 1, 2.8, 2.1, 2.5, 1.0, '#c8201a');
    g.beginPath(); g.moveTo(x - 4, y - 4.6); g.lineTo(x + 0.5, y - 2.8); g.moveTo(x + 8, y - 4.8); g.lineTo(x + 4, y - 2.8); g.lineWidth = 1.8; g.strokeStyle = OUT; g.stroke();
    g.beginPath(); g.arc(x + 1.5, y + 2.4, 3.8, 0.05, Math.PI - 0.05); g.fillStyle = '#3a0f1a'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = OUT; g.stroke();
    g.fillStyle = '#fff'; g.fillRect(x - 1.4, y + 2.4, 1.6, 2); g.fillRect(x + 3, y + 2.4, 1.6, 2);
    g.beginPath(); g.ellipse(x, y - r + 2, r + 0.5, 4.2, -0.05, Math.PI, TAU); g.fillStyle = '#8a5a2c'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    rrect(g, x + 1, y - r + 3, r * 2 + 3, 2.6, 1.2, '#5a381a', 1.5);
  },
  itemR(g, p, G) {
    g.translate(G.rx, G.ry); g.rotate(G.ang);
    g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -4); g.quadraticCurveTo(0.5, -9, 4.5, -13); g.quadraticCurveTo(-0.5, -11, -2.6, -5); g.lineTo(-2.6, 2); g.closePath();
    g.fillStyle = '#e0e8f0'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke();
    rrect(g, 0, -4.5, 6, 2.2, 1, '#6a4a2a', 1.2);
    g.rotate(-G.ang); g.translate(-G.rx, -G.ry);
    slash(g, p, G.rx, G.ry, 11, G.ang + 1.8);
  },
};

// ---------------- SKELETON ----------------
const BONE = '#f0ead2';
const SKEL = {
  lh: 7, th: 9, tw: 6, hr: 7, hy: 0.5, lx: 3.8, lw: 2.8, step: 3.5, bw: 3.6, bh: 2.2, leg: '#e4dcc0', boot: '#d6ccb0', torso: '#cfc7aa', sleeve: '#e4dcc0', hand: BONE, aw: 2.8, hr2: 2.5, tr: 3, arm: 3.2,
  back(g, p, G) { if (p.moving) { G.jx = Math.sin(p.t * 45) * 0.5; } else G.jx = 0; },
  body(g, p, G) {
    g.lineWidth = 1.6; g.strokeStyle = OUT; g.fillStyle = '#2a2342';
    for (let i = 0; i < 3; i++) { g.beginPath(); g.roundRect(-4, G.sh + 2.5 + i * 2.8, 8, 1.8, 0.9); g.fill(); }
    g.beginPath(); g.moveTo(0, G.sh + 1.5); g.lineTo(0, G.hip - 1); g.lineWidth = 2; g.stroke();
    rrect(g, 0, G.hip - 1.5, 13, 3, 1, p.tc, 1.4);
    ball(g, -G.tw + 0.5, G.sh + 2, 3.6, 3, BONE); ball(g, G.tw - 0.5, G.sh + 2, 3.6, 3, BONE);
  },
  pose(p, G) { G.rx = G.tw + 4 + p.kf * 5 - p.kb * 4; G.ry = G.sh + 7 - p.kb * 10 + p.kf * 4; G.ang = 0.35 + (p.k < 0 ? 1.9 * p.k : 1.5 * p.k); },
  itemL(g, p, G) {
    const x = G.lx - 2.5, y = G.ly + 1;
    ball(g, x, y, 6, 6, '#a8743c'); ball(g, x, y, 3.8, 3.8, p.tc, 1.4); ball(g, x, y, 1.4, 1.4, '#d8d0b0', 1);
  },
  head(g, p, G) {
    const x = G.hx + (G.jx || 0), y = G.hy, r = G.hr;
    ball(g, x, y, r + 0.4, r, BONE);
    rrect(g, x + 0.8, y + r - 1.8, 8.6, 4.4, 2, '#e4dcc0', 1.8);
    g.strokeStyle = OUT; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 3; i++) { g.moveTo(x + 3 + i * 2.2, y + r - 1); g.lineTo(x + 3 + i * 2.2, y + r + 2); } g.stroke();
    for (let i = -1; i <= 1; i += 2) {
      g.beginPath(); g.ellipse(x + 1 + i * 2.9, y - 0.8, 2.5, 2.9, 0, 0, TAU); g.fillStyle = '#10082a'; g.fill();
      glow(g, x + 1.6 + i * 2.9, y - 0.8, 4.5, '#3df4ff', 0.9);
      g.beginPath(); g.arc(x + 1.8 + i * 2.9, y - 0.8, 1.2, 0, TAU); g.fillStyle = '#d8ffff'; g.fill();
    }
    poly(g, '#10082a', [x + 2.4, y + 2.4, x + 0.6, y + 5.2, x + 4.2, y + 5.2], 1.2);
    g.beginPath(); g.moveTo(x - 3, y - r + 1.2); g.lineTo(x - 1.5, y - 3.8); g.lineWidth = 1; g.strokeStyle = 'rgba(27,18,48,.45)'; g.stroke();
  },
  itemR(g, p, G) { blade(g, G.rx, G.ry, G.ang, 15, 2.5, '#b8895f', '#7a5a3a', '#4a3020'); slash(g, p, G.rx, G.ry, 14, G.ang + 1.0); },
};

// ---------------- DARK KNIGHT ----------------
const DARK = {
  lh: 9, th: 13, tw: 10.5, hr: 8.5, lx: 5.5, lw: 5.6, step: 3.5, bw: 5.8, bh: 3.5, leg: '#2b2545', boot: '#1d1830', torso: '#3b3358', sleeve: '#2f2a4a', hand: '#4a4268', aw: 5.4, hr2: 4, tr: 5, ax: 2,
  back(g, p, G) {
    const t = p.t;
    for (let i = 0; i < 3; i++) { const q = (t * 0.7 + i / 3) % 1; glow(g, Math.sin(t * 2 + i * 2.1) * 12, -6 - q * 46, 7 * (1 - q * 0.5), '#9b4dff', 0.6 * (1 - q)); }
    const sw = Math.sin(t * 3) * 1.8 + (p.moving ? 3 + p.s * 1.5 : 0);
    poly(g, p.td, [-G.tw, G.sh + 1, G.tw, G.sh + 1, G.tw + 5 - sw, G.hip + 8, -G.tw - 5 - sw, G.hip + 9], 2);
  },
  body(g, p, G) {
    poly(g, p.tc, [-3.5, G.hip - 1, 3.5, G.hip - 1, 4.5, G.hip + 9, 0, G.hip + 13, -4.5, G.hip + 9], 1.8);
    rrect(g, 0, G.sh + 7, 10, 3, 1.4, '#7a3cff', 1.4);
    rrect(g, 0, G.hip - 1.5, 21, 3.4, 1, '#1d1830', 1.5);
    for (let i = -1; i <= 1; i += 2) { ball(g, i * (G.tw - 0.5), G.sh + 1.5, 6, 4.6, '#463d6c'); poly(g, '#2a2342', [i * (G.tw + 1) - 2.5, G.sh - 1.5, i * (G.tw + 5), G.sh - 11, i * (G.tw + 5.5) + 1.2 * i, G.sh - 1], 2); poly(g, '#2a2342', [i * (G.tw - 4) - 2, G.sh - 2.5, i * (G.tw - 3), G.sh - 9, i * (G.tw - 1.5), G.sh - 2], 1.8); }
  },
  pose(p, G) {
    G.rx = G.tw + 2 + p.kf * 7 - p.kb * 5; G.ry = G.sh + 10 - p.kb * 16 + p.kf * 4;
    G.ang = 0.28 + (p.k < 0 ? 2.1 * p.k : 1.65 * p.k);
    G.lx = G.rx - 4 - Math.cos(G.ang) * 0; G.ly = G.ry + 3;
  },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    for (let i = -1; i <= 1; i += 2) {
      g.beginPath(); g.moveTo(x + i * (r - 1), y - 3); g.quadraticCurveTo(x + i * (r + 8), y - 6, x + i * (r + 6), y - r - 9); g.quadraticCurveTo(x + i * (r + 3), y - r - 1, x + i * (r - 4), y - r + 2); g.closePath();
      g.fillStyle = '#d9cfe8'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    }
    ball(g, x, y, r, r, '#463d6c');
    poly(g, '#2a2342', [x - 2, y - r + 1, x + 2, y - r - 8, x + 6, y - r + 1], 2);
    g.beginPath(); g.roundRect(x - r * 0.7 + 1.5, y - 2.4, r * 1.6, 4.4, 2); g.fillStyle = '#10082a'; g.fill();
    glow(g, x + 2.5, y - 0.2, 10, '#a64dff', 0.8);
    g.beginPath(); g.roundRect(x - r * 0.5 + 1.5, y - 1.2, r * 1.3, 2, 1); g.fillStyle = '#e3b8ff'; g.fill();
    g.beginPath(); g.moveTo(x + 1, y + 2); g.lineTo(x + 1, y + r - 1); g.lineWidth = 1.6; g.strokeStyle = 'rgba(27,18,48,.8)'; g.stroke();
  },
  itemR(g, p, G) {
    blade(g, G.rx, G.ry, G.ang, 33, 4.4, '#7d7ca0', '#7a3cff', '#241a38');
    g.translate(G.rx, G.ry); g.rotate(G.ang); g.beginPath(); g.moveTo(0, -8); g.lineTo(0, -30); g.lineWidth = 1.4; g.strokeStyle = 'rgba(200,140,255,.85)'; g.stroke(); g.rotate(-G.ang); g.translate(-G.rx, -G.ry);
    ball(g, G.lx, G.ly, 4, 4, '#4a4268');
    slash(g, p, G.rx, G.ry, 28, G.ang + 1.0);
  },
};

// ---------------- BOMBER ----------------
const BOMBER = {
  lh: 5.5, th: 8, tw: 6.6, hr: 7.6, hy: 0.5, lx: 3.8, lw: 3.8, step: 3.2, bw: 4.4, bh: 2.8, leg: '#5a4a6a', boot: '#3e2e22', torso: '#8a5e3a', sleeve: '#c9784a', hand: '#f1c6a0', aw: 3.8, hr2: 2.8, arm: 2.5,
  back(g, p, G) {
    const sw = Math.sin(p.t * 6) * 1.5 + (p.moving ? 2 : 0);
    poly(g, p.tc, [-G.tw + 2, G.sh - 2, -G.tw - 7 - sw, G.sh + 1 + sw * 0.4, -G.tw - 8 - sw, G.sh + 6, -G.tw + 1, G.sh + 3], 1.8);
  },
  body(g, p, G) {
    g.beginPath(); g.moveTo(-G.tw + 1, G.sh + 1); g.lineTo(-G.tw + 5.5, G.sh + 1); g.lineTo(G.tw - 1, G.hip - 0.5); g.lineTo(G.tw - 5.5, G.hip - 0.5); g.closePath();
    g.fillStyle = '#5a3a22'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = OUT; g.stroke();
    for (let i = 0; i < 3; i++) ball(g, -1.5 + i * 3.4, G.sh + 3.4 + i * 1.9, 2.3, 2.3, '#2a2438', 1.3);
    rrect(g, 0, G.sh + 1, 15, 4, 2, p.tc, 1.6);
  },
  pose(p, G) { G.rx = G.tw + 3 + p.kf * 7 - p.kb * 6; G.ry = G.sh + 4 - p.kb * 13 + p.kf * 1; G.lx += 1; },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    ball(g, x, y, r, r - 0.4, '#f1c6a0');
    ball(g, x - 2, y - r + 1.5, 6.6, 4.6, '#6a3f22', 1.8);
    ball(g, x + 5, y - r + 3, 3.4, 2.6, '#6a3f22', 1.4);
    rrect(g, x + 0.5, y - 3.8, r * 2 + 1, 3, 1.5, '#7a5a38', 1.4);
    for (let i = -1; i <= 1; i += 2) { ball(g, x + 1.2 + i * 3.6, y - 2.4, 3.9, 3.9, '#d9a93a', 1.8); ball(g, x + 1.6 + i * 3.6, y - 2.4, 2.4, 2.4, '#9fe8ff', 1, 0, false); g.fillStyle = '#fff'; g.fillRect(x + 0.4 + i * 3.6, y - 3.6, 1.4, 1.4); }
    g.beginPath(); g.arc(x + 2.5, y + 2.6, 3.2, 0.1, Math.PI - 0.1); g.fillStyle = '#5a1a1a'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = OUT; g.stroke();
    g.fillStyle = '#fff'; g.fillRect(x + 1.4, y + 2.7, 2.6, 1.3);
    rrect(g, x - 1, y + 5.8, 12, 5, 2.5, p.tc, 1.6);
  },
  itemR(g, p, G) {
    if (p.atk > 0.9) return;
    const x = G.rx + 1.5, y = G.ry - 4.5;
    g.beginPath(); g.moveTo(x, y - 4); g.quadraticCurveTo(x + 3, y - 8, x + 6, y - 6); g.lineWidth = 1.8; g.strokeStyle = '#8a6a3a'; g.stroke();
    ball(g, x, y, 5.2, 5.2, '#35304a', 1.8);
    glow(g, x + 6, y - 6.5, 7, '#ffb02e', 0.9); ball(g, x + 6, y - 6.5, 1.6, 1.6, '#fff4a0', 0, 0, false);
    for (let i = 0; i < 3; i++) { const a = p.t * 20 + i * 2.1; g.fillStyle = '#ffd24a'; g.fillRect(x + 6 + Math.cos(a) * 3, y - 6.5 + Math.sin(a) * 3, 1, 1); }
  },
};

// ---------------- ICE WARRIOR ----------------
const ICE = {
  lh: 8, th: 12, tw: 9, hr: 8, lx: 4.8, lw: 5.2, step: 3.4, bw: 5.4, bh: 3.4, leg: '#74c4f0', boot: '#cdeeff', torso: '#a8e4ff', sleeve: '#86d0f5', hand: '#e6f8ff', aw: 5, hr2: 5, tr: 4, ax: 4,
  back(g, p, G) {
    for (let i = 0; i < 4; i++) { const q = (p.t * 0.5 + i * 0.27) % 1; glow(g, -10 + i * 7 + Math.sin(p.t * 2 + i) * 3, -3 - q * 10, 8 + q * 4, '#d8f4ff', 0.45 * (1 - q), false); }
  },
  body(g, p, G) {
    poly(g, p.tc, [0, G.sh + 2.5, 4.2, G.sh + 7, 0, G.sh + 12.5, -4.2, G.sh + 7], 1.8); poly(g, lit(p.tc, 0.5), [0, G.sh + 3.5, -3, G.sh + 7, 0, G.sh + 7], 0);
    rrect(g, 0, G.hip - 1.5, 18, 3.4, 1.4, p.tc, 1.5);
    for (let i = -1; i <= 1; i += 2) {
      ball(g, i * (G.tw - 0.5), G.sh + 1, 5.6, 4.4, '#cdeeff');
      poly(g, '#e8fbff', [i * (G.tw + 1) - 3, G.sh - 2, i * (G.tw + 6), G.sh - 12, i * (G.tw + 5) + 1.5 * i, G.sh - 1], 2);
      poly(g, '#bfeaff', [i * (G.tw - 4) - 2, G.sh - 3, i * (G.tw - 3), G.sh - 10, i * (G.tw - 1), G.sh - 2.5], 1.8);
      poly(g, '#e8fbff', [i * (G.tw + 3), G.sh + 1, i * (G.tw + 10), G.sh - 4, i * (G.tw + 5), G.sh + 4], 1.8);
    }
  },
  pose(p, G) {
    G.rx = G.tw + 4 + p.kf * 7 - p.kb * 4; G.ry = G.sh + 9 - p.kb * 22 + p.kf * 10;
    G.lx = -(G.tw + 4) + p.kf * 17 + p.kb * 3; G.ly = G.sh + 9 - p.kb * 22 + p.kf * 10 + (p.moving ? -p.s * 2.5 - 0 : 0);
  },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr, sw = Math.sin(p.t * 4) * 0.8;
    poly(g, '#e8fbff', [x - r + 1, y - 3, x - r - 5 + sw, y - 6, x - r - 1, y + 2], 1.8);
    ball(g, x, y, r, r, '#d7f3ff');
    for (let i = 0; i < 5; i++) poly(g, i % 2 ? '#bfe8ff' : '#f4fdff', [x - 7 + i * 3.4, y - r + 3, x - 6 + i * 3.4 + 1.2 * (i - 2), y - r - 7 - (i % 2) * 3, x - 3.6 + i * 3.4, y - r + 3.5], 1.8);
    ball(g, x - 1, y - r + 1.5, r - 0.5, 3.4, '#e8fbff', 0, 0, false);
    eyes(g, x + 2, y + 0.5, 3, 2, 2.4, 1, '#12a0ff');
    g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 1.5, y - 1.6); g.moveTo(x + 8.5, y - 3.2); g.lineTo(x + 5.5, y - 1.6); g.lineWidth = 1.8; g.strokeStyle = OUT; g.stroke();
    mouth(g, x + 2.4, y + 4.6, 2);
  },
  itemR(g, p, G) { ice(g, G.rx, G.ry, 1); },
  front(g, p, G) { ice(g, G.lx, G.ly, -1); if (p.atk > 0.85) { arcTrail(g, G.rx - 4, G.ry + 8, 9, 0.1, Math.PI - 0.1, 3, 'rgba(220,245,255,.7)'); } },
};
function ice(g, x, y, d) {
  poly(g, '#dff6ff', [x - 3.5, y - 3, x - 2, y - 9, x, y - 3.5], 1.6); poly(g, '#dff6ff', [x + 0.5, y - 4, x + 3.5, y - 8.5, x + 5, y - 2], 1.6);
  ball(g, x, y, 5.2, 5, '#cdeeff'); glow(g, x, y, 8, '#aee6ff', 0.4);
}

// ---------------- ARMORED SOLDIER ----------------
const ARMORED = {
  lh: 8, th: 12, tw: 9.5, hr: 7.6, lx: 5, lw: 5.4, step: 3, bw: 5.6, bh: 3.4, leg: '#7a8094', boot: '#565c70', torso: '#9aa1b4', sleeve: '#80879c', hand: '#bcc3d4', aw: 5, hr2: 3.6, tr: 4, ax: 2, arm: 1.5,
  body(g, p, G) {
    rrect(g, 0, G.sh + 5.5, 7, 9, 2, '#bcc3d4', 1.6);
    rrect(g, 0, G.hip - 1.5, 19, 3.4, 1, '#5a4a3a', 1.5);
    for (let i = -1; i <= 1; i += 2) ball(g, i * (G.tw - 0.5), G.sh + 1.5, 5.6, 4.4, '#b4bccc');
  },
  pose(p, G) { G.rx = G.tw + 5 + p.kf * 9 - p.kb * 4; G.ry = G.sh + 8 - p.kb * 1; G.ang = 0; G.lx = -(G.tw + 2); G.ly = G.sh + 8 + (p.moving ? p.s * 1 : 0); },
  itemL(g, p, G) { },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    ball(g, x, y, r, r, '#a7aebf');
    g.fillStyle = OUT; g.beginPath(); g.roundRect(x - r * 0.55 + 1, y - 1.2, r * 1.5, 3.2, 1.4); g.fill();
    g.beginPath(); g.roundRect(x + 1, y - 1.2, 2.4, 8, 1.2); g.fill();
    g.fillStyle = '#fff'; g.fillRect(x + 2, y - 0.4, 1.6, 1.4); g.fillRect(x + 5.4, y - 0.4, 1.6, 1.4);
    poly(g, p.tc, [x - 4, y - r + 1.5, x - 1, y - r - 5, x + 5, y - r - 5, x + 7, y - r + 2], 1.8);
  },
  itemR(g, p, G) {
    g.translate(G.rx, G.ry); g.rotate(Math.PI / 2);
    g.fillStyle = '#7a5a38'; g.fillRect(-4, -1.6, 28, 3.2); g.lineWidth = 1.6; g.strokeStyle = OUT; g.strokeRect(-4, -1.6, 28, 3.2);
    poly(g, '#e3ecf8', [-2.4, -24, 0, -33, 2.4, -24], 1.8); rrect(g, 0, -24, 8, 3, 1, '#c9a43a', 1.4);
    g.rotate(-Math.PI / 2); g.translate(-G.rx, -G.ry);
  },
  front(g, p, G) {
    const x = G.lx - 1.5, y = G.sh + 8;
    rrect(g, x, y, 16, 27, 5, '#a9b3c8'); rrect(g, x, y, 11.6, 22.6, 3, p.tc, 1.2);
    g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.roundRect(x - 5.5, y - 10.5, 4, 20, 2); g.fill();
    star(g, x, y - 1, 4.8, 5, '#ffd84a', 1.5, 0.5);
    ball(g, G.lx + 1, G.ly - 1, 3.6, 3.6, '#bcc3d4');
  },
};

// ---------------- WARRIOR KING ----------------
function axe(g, x, y, ang, len) {
  g.translate(x, y); g.rotate(ang);
  g.fillStyle = '#6a4326'; g.fillRect(-1.9, -len, 3.8, len + 10); g.lineWidth = 2; g.strokeStyle = OUT; g.strokeRect(-1.9, -len, 3.8, len + 10);
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-1.5, -len, 1.2, len + 10);
  for (let s = -1; s <= 1; s += 2) {
    g.scale(s, 1);
    g.beginPath(); g.moveTo(1.5, -len + 1); g.bezierCurveTo(8, -len - 9, 17, -len - 6, 15, -len + 7); g.bezierCurveTo(16, -len + 16, 8, -len + 15, 1.5, -len + 9); g.closePath();
    g.fillStyle = '#cfd8e6'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke();
    g.beginPath(); g.moveTo(2.5, -len + 1.5); g.bezierCurveTo(8, -len - 6, 13, -len - 4, 12, -len + 4); g.lineTo(3, -len + 5); g.closePath(); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill();
    g.scale(s, 1);
  }
  ball(g, 0, -len + 5, 3, 3, '#e8b93a', 1.6);
  g.rotate(-ang); g.translate(-x, -y);
}
const KING = {
  lh: 10, th: 15, tw: 12.5, hr: 10, hy: 1.5, lx: 6.5, lw: 6.6, step: 3.5, bw: 6.6, bh: 4, leg: '#3a4a8a', boot: '#5a3a22', torso: '#4a5cb0', sleeve: '#3a4a8a', hand: '#f0c298', aw: 6.4, hr2: 4.6, tr: 5, ax: 2,
  back(g, p, G) {
    const sw = Math.sin(p.t * 2.6) * 2 + (p.moving ? 4 + p.s * 2 : 0);
    poly(g, p.tc, [-G.tw - 1, G.sh - 1, G.tw + 1, G.sh - 1, G.tw + 6 - sw, G.hip + 9, -G.tw - 6 - sw, G.hip + 10], 2);
    poly(g, p.td, [-G.tw, G.hip - 2, G.tw, G.hip - 2, G.tw + 6 - sw, G.hip + 9, -G.tw - 6 - sw, G.hip + 10], 0);
  },
  body(g, p, G) {
    rrect(g, 0, G.sh + 7.5, 11, 13, 3, '#6a7cd0', 1.6); star(g, 0, G.sh + 7.5, 4.6, 5, '#ffd84a', 1.4, 0.5);
    rrect(g, 0, G.hip - 1.5, 25, 4, 1.4, '#6b4a2a', 1.6); rrect(g, 0, G.hip - 1.5, 6, 4.4, 1.2, '#f0c040', 1.4);
    for (let i = -1; i <= 1; i += 2) { ball(g, i * (G.tw + 0.5), G.sh + 1, 8, 6.4, '#e8b93a'); ball(g, i * (G.tw + 0.5), G.sh + 1, 4, 3, '#fff0a0', 1.2, 0, false); }
  },
  pose(p, G) { G.rx = G.tw + 4 + p.kf * 6 - p.kb * 6; G.ry = G.sh + 13 - p.kb * 20 + p.kf * 4; G.ang = 0.3 + (p.k < 0 ? 2.1 * p.k : 1.6 * p.k); G.lx = G.rx - 5; G.ly = G.ry - 3; },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    ball(g, x, y, r, r - 0.6, '#f0c298');
    poly(g, '#d27d28', [x - r - 0.5, y + 1, x - r + 1, y + r + 8, x, y + r + 12, x + r - 0.5, y + r + 8, x + r + 0.5, y + 1, x + 2, y + 6, x - 2, y + 6], 2.2);
    ball(g, x + 2, y + 4.4, 5.2, 3, '#e89a40', 0, 0, false); mouth(g, x + 2.5, y + 4.6, 2.2);
    eyes(g, x + 2, y - 1.4, 3.4, 2.4, 2.8, 1.1);
    g.beginPath(); g.moveTo(x - 4.5, y - 4.8); g.lineTo(x + 0.8, y - 3); g.moveTo(x + 9.5, y - 5); g.lineTo(x + 5, y - 3); g.lineWidth = 2.4; g.strokeStyle = '#a05a18'; g.stroke();
    ball(g, x + 3.2, y + 0.6, 1.8, 1.4, '#e08a6a', 0, 0, false);
    const cy = y - r + 2;
    poly(g, '#ffd84a', [x - 8, cy, x - 9, cy - 9, x - 4, cy - 4, x, cy - 11, x + 4, cy - 4, x + 9, cy - 9, x + 8, cy], 2.2);
    rrect(g, x, cy + 0.5, 17, 3.4, 1.6, '#f0b82a', 1.8);
    ball(g, x, cy - 3, 1.8, 1.8, p.tc, 1.2); ball(g, x - 6, cy - 3, 1.2, 1.2, '#ff5a8a', 1); ball(g, x + 6, cy - 3, 1.2, 1.2, '#5af0a0', 1);
  },
  itemR(g, p, G) { axe(g, G.rx, G.ry, G.ang, 33); slash(g, p, G.rx, G.ry, 30, G.ang + 1.0); ball(g, G.lx, G.ly, 4.6, 4.6, '#f0c298'); },
};

// ---------------- FIRE WIZARD ----------------
const WIZ = {
  lh: 6, th: 11, tw: 6.6, hr: 7.2, hy: 1, lx: 3.4, lw: 3, step: 2.5, bw: 3.8, bh: 2.4, leg: '#a3162f', boot: '#3a1a20', torso: '#c4203a', sleeve: '#a3162f', hand: '#f1c6a0', aw: 3.8, hr2: 2.8, arm: 1.5, ax: 3,
  custom(g, p, G) {
    for (let j = 0; j < 2; j++) {
      const i = j ? 1 : -1, ph = p.moving ? Math.sin(p.w + (j ? 0 : Math.PI)) : 0, lift = Math.max(0, ph) * 3;
      ball(g, i * 3.8 + 1, -lift - 1.8, 4.2, 2.6, '#3a1a20');
    }
    const sw = p.moving ? p.s * 1.2 : Math.sin(p.t * 2) * 0.5;
    g.beginPath(); g.moveTo(-G.tw + 1, G.sh + 1); g.lineTo(G.tw - 1, G.sh + 1); g.quadraticCurveTo(G.tw + 3, G.sh + 10, G.tw + 6, -2 - p.bob * 0.3);
    g.quadraticCurveTo(0 + sw, 1.6, -G.tw - 6, -2 - p.bob * 0.3); g.quadraticCurveTo(-G.tw - 3, G.sh + 10, -G.tw + 1, G.sh + 1); g.closePath();
    const gr = g.createLinearGradient(-12, -20, 12, 0); gr.addColorStop(0, '#e03a52'); gr.addColorStop(0.5, '#c4203a'); gr.addColorStop(1, '#7a0f26');
    g.fillStyle = gr; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    g.beginPath(); g.moveTo(-G.tw - 5.5, -2.8 - p.bob * 0.3); g.quadraticCurveTo(sw, 0.4, G.tw + 5.5, -2.8 - p.bob * 0.3); g.lineWidth = 2.4; g.strokeStyle = '#f0b82a'; g.stroke();
  },
  body(g, p, G) {
    rrect(g, 0, G.sh + 7, 13, 3.4, 1.4, p.tc, 1.6); ball(g, 0, G.sh + 7, 2.4, 2.4, '#ffd84a', 1.2);
    poly(g, p.tc, [1, G.sh + 8, 3, G.sh + 8, 4.5, G.sh + 16, 1.5, G.sh + 15], 1.5);
    poly(g, '#f0b82a', [-G.tw + 1, G.sh + 1, 0, G.sh + 6, G.tw - 1, G.sh + 1, 0, G.sh + 3], 1.6);
  },
  pose(p, G) { G.rx = G.tw + 4 + p.kf * 5 - p.kb * 2; G.ry = G.sh + 9 - p.kb * 5 + p.kf * 2; G.ang = 0.12 + (p.k < 0 ? 0.9 * p.k : 1.15 * p.k); G.lx = -(G.tw + 3); G.ly = G.sh + 8 - p.kb * 4; },
  itemL(g, p, G) { flame(g, G.lx - 0.5, G.ly - 3, 7 + p.kb * 3, p.t, 1.3); glow(g, G.lx, G.ly - 6, 9, '#ff7a1a', 0.5); },
  head(g, p, G) {
    const x = G.hx, y = G.hy, r = G.hr;
    ball(g, x - 1, y, r + 0.6, r + 0.4, '#c4203a');
    g.beginPath(); g.moveTo(x - r + 1, y - 3); g.quadraticCurveTo(x - 4, y - r - 8, x - 9, y - r - 12 + Math.sin(p.t * 3)); g.quadraticCurveTo(x + 2, y - r - 4, x + r, y - r + 3); g.closePath();
    g.fillStyle = '#b01c34'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke();
    ball(g, x + 1.8, y + 1.6, 5.4, 4.9, '#f1c6a0', 1.6, 0, false);
    poly(g, '#f4f0e0', [x - 1, y + 5, x + 6.5, y + 5, x + 3, y + 11], 1.6);
    eyes(g, x + 2.4, y + 0.6, 2.3, 1.5, 1.8, 0.7, '#a03008');
    g.beginPath(); g.arc(x - 1, y - 1, r + 1.2, Math.PI * 1.05, Math.PI * 1.9); g.lineWidth = 2.2; g.strokeStyle = '#f0b82a'; g.stroke();
  },
  itemR(g, p, G) {
    g.translate(G.rx, G.ry); g.rotate(G.ang);
    limb(g, 0, 10, 0, -22, 2.6, '#8a5a2c');
    ball(g, 0, -24, 4.4, 4.4, '#7a4a22', 1.6);
    const fl = 1 + p.kf * 1.2 + p.kb * 0.3;
    glow(g, 0, -27, 13 * fl, '#ff6a1a', 0.75); ball(g, 0, -27, 4.4, 4.4, '#ff8a2a', 1.6);
    flame(g, 0, -29, 8 * fl, p.t, 0.4);
    ball(g, 0, -27, 2, 2, '#fff2a0', 0, 0, false);
    if (p.atk > 0.8) glow(g, 6, -27, 18, '#ffd060', 0.8);
    g.rotate(-G.ang); g.translate(-G.rx, -G.ry);
  },
};

// ---------------- STONE GIANT ----------------
const stone = '#938fa6';
function golem(g, p) {
  const t = p.t, sx = p.moving ? Math.sin(p.w) * 1.6 : 0, bob = p.bob, hip = -15 - bob;
  // dust puffs on each footfall
  if (p.moving) { const q = (p.w / Math.PI) % 1, side = Math.floor(p.w / Math.PI) % 2 ? 1 : -1; if (q < 0.55) { const k = q / 0.55; smoke(g, side * 10 - 4, -2, 5 + k * 9, 0.55 * (1 - k)); smoke(g, side * 10 + 6 + k * 6, -3 - k * 3, 4 + k * 5, 0.4 * (1 - k)); } }
  for (let j = 0; j < 2; j++) {
    const i = j ? 1 : -1, ph = p.moving ? Math.sin(p.w + (j ? 0 : Math.PI)) : 0, lift = Math.max(0, ph) * 4.5;
    rrect(g, i * 10 + sx * 0.3, -9 - lift, 14, 14, 5, stone);
    ball(g, i * 10 + sx * 0.3 + 1, -lift - 3, 9.5, 4.6, '#7d7990');
  }
  const cx = sx * 0.6, ty = hip - 15;
  // arms (behind torso handled by order: arms hang at sides)
  const kb = p.kb, kf = p.kf;
  for (let j = 0; j < 2; j++) {
    const i = j ? 1 : -1, ph = p.moving ? Math.sin(p.w + (j ? Math.PI : 0)) * 3 : 0;
    const fx = i * 26 + cx + (i > 0 ? kf * 9 - kb * 2 : kf * 17 + kb * 2), fy = -17 - bob - ph - kb * 36 + kf * 12;
    limb(g, i * 19 + cx, ty - 8, fx, fy + 0, 11, '#847f98', 2.2);
    ball(g, fx, fy + 2, 11, 10.5, stone, 2.4);
    ball(g, fx - 3, fy - 2, 3.2, 2.6, '#5f9a3a', 0, 0, false);
    g.beginPath(); g.moveTo(fx + 2, fy - 1); g.lineTo(fx + 5, fy + 4); g.lineWidth = 1.4; g.strokeStyle = '#ff8a1e'; g.stroke();
  }
  rrect(g, cx, ty, 40, 30, 11, stone, 2.4);
  ball(g, cx - 10, ty - 10, 6, 3.4, '#5f9a3a', 0, 0, false); ball(g, cx + 12, ty + 5, 5, 3, '#5f9a3a', 0, 0, false);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const crack = (pts) => { g.beginPath(); g.moveTo(cx + pts[0], ty + pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(cx + pts[i], ty + pts[i + 1]); };
  const pul = 0.75 + Math.sin(t * 3) * 0.25;
  for (const c of [[-12, -4, -8, 3, -12, 9], [10, -10, 6, -2, 12, 3, 8, 10]]) { crack(c); g.lineWidth = 5; g.strokeStyle = 'rgba(255,120,20,' + (0.35 * pul) + ')'; g.stroke(); crack(c); g.lineWidth = 2; g.strokeStyle = '#ffb040'; g.stroke(); }
  rrect(g, cx, hip - 1.5, 38, 6, 2, p.tc, 2);
  poly(g, '#e8b93a', [cx - 3.5, hip - 1.5, cx, hip - 6, cx + 3.5, hip - 1.5, cx, hip + 3], 1.6);
  poly(g, p.tc, [cx - 2.2, ty - 1, cx, ty - 5, cx + 2.2, ty - 1, cx, ty + 3], 1.4); glow(g, cx, ty - 1, 8, p.tc, 0.5);
  for (let i = -1; i <= 1; i += 2) { ball(g, cx + i * 19, ty - 12, 11, 8.5, stone, 2.4); ball(g, cx + i * 20 - i * 3, ty - 17, 4, 2.4, '#5f9a3a', 0, 0, false); }
  const hy = ty - 22 + (p.moving ? Math.abs(Math.sin(p.w)) * -1 : 0), hx = cx + 3;
  ball(g, hx, hy, 12, 10.5, '#a09cb2', 2.4);
  ball(g, hx - 3, hy - 8, 6, 3, '#5f9a3a', 0, 0, false);
  poly(g, '#7d7990', [hx - 9, hy - 7, hx - 6, hy - 14, hx - 3, hy - 8], 1.8); poly(g, '#7d7990', [hx + 6, hy - 8, hx + 9, hy - 14, hx + 11, hy - 6], 1.8);
  g.beginPath(); g.moveTo(hx - 9, hy - 2); g.lineTo(hx - 3, hy - 5); g.moveTo(hx + 13, hy - 1); g.lineTo(hx + 6, hy - 5); g.lineWidth = 3.4; g.strokeStyle = OUT; g.stroke();
  for (let i = -1; i <= 1; i += 2) { glow(g, hx + 2 + i * 5, hy - 0.5, 9, '#ff7a14', 0.85); g.beginPath(); g.ellipse(hx + 2 + i * 5, hy - 0.5, 3, 2.3, 0, 0, TAU); g.fillStyle = '#ffd070'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = OUT; g.stroke(); }
  g.beginPath(); g.roundRect(hx - 5, hy + 5, 14, 4, 1.5); g.fillStyle = '#2a2038'; g.fill(); g.lineWidth = 1.6; g.stroke();
  g.fillStyle = '#c9c4d6'; g.fillRect(hx - 2, hy + 5.4, 2.4, 2); g.fillRect(hx + 3, hy + 5.4, 2.4, 2);
  if (kf > 0.4) { smoke(g, 20, -2, 14 * kf, 0.6 * (1 - Math.abs(p.atk - 0.9) * 3)); }
}

// ---------------- DEFS ----------------
const H = (cfg) => (g, p) => human(g, p, cfg);
const DEFS = {
  knight: { sr: 10, spd: 11, bobAmp: 1.5, lunge: 3, draw: H(KNIGHT) },
  archer: { sr: 8.5, spd: 12, bobAmp: 1.2, lunge: 0, draw: H(ARCHER) },
  golem: { sr: 22, spd: 5.5, bobAmp: 2, lunge: 4, draw: golem },
  goblin: { sr: 7.5, spd: 17, bobAmp: 1.8, lunge: 3, draw: H(GOBLIN) },
  skeleton: { sr: 8.5, spd: 14, bobAmp: 1.1, lunge: 3, draw: H(SKEL) },
  darkknight: { sr: 12.5, spd: 9, bobAmp: 1.6, lunge: 4, draw: H(DARK) },
  bomber: { sr: 8.5, spd: 13, bobAmp: 1.4, lunge: 0, draw: H(BOMBER) },
  icewarrior: { sr: 11.5, spd: 8.5, bobAmp: 1.6, lunge: 3, draw: H(ICE) },
  armored: { sr: 11.5, spd: 9, bobAmp: 1.3, lunge: 3, draw: H(ARMORED) },
  warriorking: { sr: 16, spd: 7.5, bobAmp: 2, lunge: 4, draw: H(KING) },
  firewizard: { sr: 9.5, spd: 10, bobAmp: 1.2, lunge: 0, draw: H(WIZ) },
};
for (const id in FLY) DEFS[id] = FLY[id];

export const SIZE = {
  knight: { h: 35, r: 11 }, archer: { h: 30, r: 9 }, golem: { h: 60, r: 22 }, goblin: { h: 26, r: 8 }, skeleton: { h: 30, r: 9 }, darkknight: { h: 42, r: 13 },
  bomber: { h: 28, r: 9 }, icewarrior: { h: 38, r: 12 }, armored: { h: 36, r: 12 }, warriorking: { h: 52, r: 17 }, firewizard: { h: 36, r: 10 },
  dragon: { h: 40, r: 15 }, bats: { h: 22, r: 8 }, phoenix: { h: 38, r: 13 }, fairy: { h: 24, r: 7 }, gargoyle: { h: 34, r: 12 },
  cannon: { h: 34, r: 14 }, archertower: { h: 50, r: 15 }, bombtower: { h: 48, r: 16 }, barracks: { h: 44, r: 20 },
  fireball: { h: 0, r: 0 }, arrows: { h: 0, r: 0 }, lightning: { h: 0, r: 0 }, freeze: { h: 0, r: 0 },
  tower_p: { h: 58, r: 20 }, tower_k: { h: 78, r: 28 },
};

let scr = null, sg = null;
export function drawUnit(g, id, o) {
  const d = DEFS[id]; if (!d) return;
  const al = o.alpha == null ? 1 : o.alpha; if (al <= 0) return;
  const sc = o.scale || 1, face = o.face < 0 ? -1 : 1, fz = !!o.frozen;
  const p = P, tt = fz ? 0.35 : o.t || 0;
  p.t = tt; p.moving = !fz && !!o.moving; p.atk = fz ? 0 : o.atk || 0; p.team = o.team ? 1 : 0;
  p.tc = p.team ? RED : BLUE; p.td = p.team ? '#b0243a' : '#1f6fc4'; p.tl = lit(p.tc, 0.4);
  p.w = tt * d.spd; p.s = Math.sin(p.w);
  p.bob = p.moving ? Math.abs(Math.sin(p.w)) * d.bobAmp : Math.sin(tt * 2.4) * 0.6;
  const a = p.atk, k = a < 0.7 ? -ease(a / 0.7) : -1 + 2 * ease((a - 0.7) / 0.3);
  p.k = a > 0 ? k : 0; p.kb = p.k < 0 ? -p.k : 0; p.kf = p.k > 0 ? p.k : 0;
  p.lift = d.lift || 0;
  g.save(); g.globalAlpha *= al;
  const lunge = d.lunge ? p.kf * d.lunge * face * sc : 0;
  if (d.lift) { const hv = Math.sin(tt * 3.2) * 1.5; shadow(g, o.x + lunge, o.y, d.sr * sc * (1 - 0.12 * hv / 2), d.sr * 0.36 * sc, 0.8); p.hover = hv; }
  else shadow(g, o.x + lunge, o.y, d.sr * sc * 1.15, d.sr * 0.4 * sc, 1);
  g.translate(o.x + lunge, o.y); g.scale(sc * face, sc);
  if (o.flash > 0 || fz) {
    const m = g.getTransform(), kk = Math.min(6, Math.hypot(m.a, m.b)), S = 150;
    if (!scr) { scr = document.createElement('canvas'); sg = scr.getContext('2d'); }
    const W = Math.ceil(S * kk);
    if (scr.width !== W) { scr.width = W; scr.height = W; } else sg.clearRect(0, 0, W, W);
    sg.setTransform(kk, 0, 0, kk, W / 2, W * 0.8);
    d.draw(sg, p);
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-atop';
    if (fz) { sg.fillStyle = 'rgba(110,200,255,.5)'; sg.fillRect(0, 0, W, W); sg.fillStyle = 'rgba(235,250,255,.18)'; sg.fillRect(0, 0, W, W * 0.5); }
    if (o.flash > 0) { sg.fillStyle = 'rgba(255,255,255,' + Math.min(1, o.flash * 0.9) + ')'; sg.fillRect(0, 0, W, W); }
    sg.globalCompositeOperation = 'source-over';
    g.drawImage(scr, -S / 2, -S * 0.8, S, S);
    if (fz) { poly(g, 'rgba(200,240,255,.7)', [-6, 0, -3, -9, 0, 0], 1.4); poly(g, 'rgba(200,240,255,.7)', [3, 0, 7, -7, 9, 0], 1.4); }
  } else d.draw(g, p);
  g.restore();
}
