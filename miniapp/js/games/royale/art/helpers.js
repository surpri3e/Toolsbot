// Shared drawing helpers for the RavenGuard Arena procedural art.
export const OUT = '#1b1230', BLUE = '#3aa0ff', RED = '#ff4d5e', TAU = Math.PI * 2;
export const tcol = (t) => (t ? RED : BLUE);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const lerp = (a, b, k) => a + (b - a) * k;

const cc = new Map();
function hex(c) {
  if (c[0] !== '#') return [255, 255, 255];
  if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
  const n = parseInt(c.slice(1, 7), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function mix(a, b, k) {
  const key = a + b + k; let v = cc.get(key); if (v) return v;
  const A = hex(a), B = hex(b);
  v = '#' + [0, 1, 2].map((i) => Math.round(A[i] + (B[i] - A[i]) * k).toString(16).padStart(2, '0')).join('');
  cc.set(key, v); return v;
}
export const lit = (c, k = 0.4) => mix(c, '#ffffff', k);
export const drk = (c, k = 0.35) => mix(c, '#14082a', k);
export function rgba(c, a) { const h = hex(c); return 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + a + ')'; }

let _sc;
function sctx() {
  if (!_sc) { const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(4, 4); _sc = c.getContext('2d'); }
  return _sc;
}
const GC = new Map();
export function cache(key, f) {
  let v = GC.get(key);
  if (v === undefined) { if (GC.size > 4000) GC.clear(); v = f(sctx()); GC.set(key, v); }
  return v;
}

// shaded, outlined ellipse (cartoon 3D ball)
export function ball(g, x, y, rx, ry, col, lw = 2, rot = 0, spec = true) {
  const gr = cache('b' + col + rx + '_' + ry, (c) => {
    const R = Math.max(rx, ry);
    const q = c.createRadialGradient(-rx * 0.35, -ry * 0.45, R * 0.08, 0, 0, R * 1.25);
    q.addColorStop(0, lit(col, 0.55)); q.addColorStop(0.5, col); q.addColorStop(1, drk(col, 0.42)); return q;
  });
  g.translate(x, y);
  g.beginPath(); g.ellipse(0, 0, rx, ry, rot, 0, TAU);
  g.fillStyle = gr; g.fill();
  if (lw) { g.lineWidth = lw; g.strokeStyle = OUT; g.stroke(); }
  if (spec && rx > 3.5 && ry > 3.5) {
    g.beginPath(); g.ellipse(-rx * 0.38, -ry * 0.48, rx * 0.26, ry * 0.15, -0.6, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fill();
  }
  g.translate(-x, -y);
}
// shaded outlined rounded rect centered at x,y
export function rrect(g, x, y, w, h, r, col, lw = 2) {
  const gr = cache('r' + col + w + '_' + h, (c) => {
    const q = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    q.addColorStop(0, lit(col, 0.42)); q.addColorStop(0.45, col); q.addColorStop(1, drk(col, 0.42)); return q;
  });
  g.translate(x, y);
  g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r);
  g.fillStyle = gr; g.fill();
  if (lw) { g.lineWidth = lw; g.strokeStyle = OUT; g.stroke(); }
  g.translate(-x, -y);
}
// flat polygon, pts flat array
export function poly(g, col, pts, lw = 2, close = true) {
  g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  if (close) g.closePath();
  if (col) { g.fillStyle = col; g.fill(); }
  if (lw) { g.lineWidth = lw; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke(); }
}
// thick outlined limb
export function limb(g, x0, y0, x1, y1, w, col, lw = 2) {
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
  g.lineWidth = w + lw * 2; g.strokeStyle = OUT; g.stroke();
  g.lineWidth = w; g.strokeStyle = col; g.stroke();
  g.beginPath(); g.moveTo(x0 - w * 0.18, y0 - w * 0.18); g.lineTo(x1 - w * 0.18, y1 - w * 0.18);
  g.lineWidth = w * 0.3; g.strokeStyle = 'rgba(255,255,255,.28)'; g.stroke();
}
export function shadow(g, x, y, rx, ry, a = 1) {
  const gr = cache('sh', (c) => {
    const q = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, 'rgba(14,6,34,.55)'); q.addColorStop(0.6, 'rgba(14,6,34,.32)'); q.addColorStop(1, 'rgba(14,6,34,0)'); return q;
  });
  g.save(); g.translate(x, y); g.scale(rx, ry); g.globalAlpha *= a;
  g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fillStyle = gr; g.fill(); g.restore();
}
// soft radial glow (pre-blurred gradient, no shadowBlur)
export function glow(g, x, y, r, col, a = 1, add = true) {
  const gr = cache('g' + col, (c) => {
    const q = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, rgba(col, 1)); q.addColorStop(0.35, rgba(col, 0.55)); q.addColorStop(1, rgba(col, 0)); return q;
  });
  g.save(); g.translate(x, y); g.scale(r, r); g.globalAlpha *= a;
  if (add) g.globalCompositeOperation = 'lighter';
  g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fillStyle = gr; g.fill(); g.restore();
}
export function smoke(g, x, y, r, a = 0.5, col = '#8a8296') {
  glow(g, x, y, r, col, a, false);
}
export function eyes(g, x, y, gap, rw, rh, look = 1.2, pup = '#1b1230') {
  for (let i = -1; i <= 1; i += 2) {
    g.beginPath(); g.ellipse(x + i * gap, y, rw, rh, 0, 0, TAU); g.fillStyle = '#fff'; g.fill();
    g.lineWidth = 1.2; g.strokeStyle = OUT; g.stroke();
    g.beginPath(); g.ellipse(x + i * gap + look, y + 0.4, rw * 0.5, rh * 0.62, 0, 0, TAU); g.fillStyle = pup; g.fill();
  }
}
export function drop(g, x, y, w, h, col, lw = 0) {
  g.beginPath(); g.moveTo(x, y - h);
  g.bezierCurveTo(x + w * 0.2, y - h * 0.5, x + w, y - w * 0.9, x + w, y);
  g.bezierCurveTo(x + w, y + w * 0.55, x + w * 0.55, y + w, x, y + w);
  g.bezierCurveTo(x - w * 0.55, y + w, x - w, y + w * 0.55, x - w, y);
  g.bezierCurveTo(x - w, y - w * 0.9, x - w * 0.2, y - h * 0.5, x, y - h);
  g.fillStyle = col; g.fill();
  if (lw) { g.lineWidth = lw; g.strokeStyle = '#7a1a1a'; g.stroke(); }
}
export function flame(g, x, y, s, t, ph = 0) {
  const sw = Math.sin(t * 9 + ph) * s * 0.18, h = s * (1 + 0.14 * Math.sin(t * 13 + ph * 2));
  drop(g, x + sw, y, s * 0.5, h, '#ff4a18', 1.4);
  drop(g, x + sw * 0.7, y + s * 0.05, s * 0.34, h * 0.75, '#ff9d1e');
  drop(g, x + sw * 0.4, y + s * 0.1, s * 0.18, h * 0.45, '#ffe66b');
}
export function star(g, x, y, r, n, col, lw = 1.5, inner = 0.45, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n, rr = i % 2 ? r * inner : r;
    i ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath(); g.fillStyle = col; g.fill();
  if (lw) { g.lineWidth = lw; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke(); }
}
// sword / blade pointing up in its own frame, rotated by ang (0 = up)
export function blade(g, x, y, ang, len, w, col, hilt = '#d9a93a', grip = '#5a3a2a') {
  g.translate(x, y); g.rotate(ang);
  g.fillStyle = grip; g.fillRect(-1.3, -1, 2.6, 6.5); g.lineWidth = 1.5; g.strokeStyle = OUT; g.strokeRect(-1.3, -1, 2.6, 6.5);
  const pts = [-w, -3, -w * 0.85, -len + w * 1.6, 0, -len, w * 0.85, -len + w * 1.6, w, -3];
  poly(g, col, pts, 2);
  g.beginPath(); g.moveTo(-w + 0.8, -3.5); g.lineTo(-w * 0.8 + 0.4, -len + w * 1.7); g.lineTo(0, -len + 1.2); g.lineTo(0, -3.5); g.closePath();
  g.fillStyle = 'rgba(255,255,255,.4)'; g.fill();
  rrect(g, 0, -2.5, w * 2 + 6, 3.4, 1.5, hilt, 1.6);
  g.rotate(-ang); g.translate(-x, -y);
}
export function arcTrail(g, x, y, r, a0, a1, w, col) {
  g.beginPath(); g.arc(x, y, r, a0, a1); g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = col; g.stroke();
}
export function seed(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
