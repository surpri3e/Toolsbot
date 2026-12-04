// Reversi / Othello 8x8. Board index = row*8+col. 1 = black (moves first), 2 = white.
export const newState = () => {
  const b = Array(64).fill(0);
  b[27] = 2; b[28] = 1; b[35] = 1; b[36] = 2;
  return { b, turn: 1 };
};
const D8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

export function flipsFor(b, sq, who) {
  if (b[sq]) return [];
  const r0 = sq >> 3, c0 = sq & 7, out = [];
  for (const [dr, dc] of D8) {
    const line = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === 3 - who) { line.push(r * 8 + c); r += dr; c += dc; }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === who) out.push(...line);
  }
  return out;
}
export function legalMoves(s, who = s.turn) {
  const out = [];
  for (let sq = 0; sq < 64; sq++) { const f = flipsFor(s.b, sq, who); if (f.length) out.push({ sq, flips: f }); }
  return out;
}
// Plays `sq` for the side to move. passed = the player (1|2) who had to skip afterwards, 0 if nobody. over = neither can move.
export function play(s, sq) {
  const who = s.turn, flips = flipsFor(s.b, sq, who);
  if (!flips.length) throw new Error("illegal move");
  const b = s.b.slice();
  b[sq] = who;
  for (const f of flips) b[f] = who;
  const st = { b, turn: 3 - who };
  let passed = 0, over = false;
  if (!legalMoves(st).length) {
    if (legalMoves(st, who).length) { st.turn = who; passed = 3 - who; } else over = true;
  }
  return { state: st, flips, passed, over };
}
export const isOver = (s) => !legalMoves(s, 1).length && !legalMoves(s, 2).length;
export const score = (s) => { let a = 0, w = 0; for (const p of s.b) { if (p === 1) a++; else if (p === 2) w++; } return [a, w]; };

const W = [
  [120, -25, 12, 6, 6, 12, -25, 120], [-25, -50, -3, -3, -3, -3, -50, -25], [12, -3, 2, 1, 1, 2, -3, 12], [6, -3, 1, 0, 0, 1, -3, 6],
  [6, -3, 1, 0, 0, 1, -3, 6], [12, -3, 2, 1, 1, 2, -3, 12], [-25, -50, -3, -3, -3, -3, -50, -25], [120, -25, 12, 6, 6, 12, -25, 120],
].flat();
const moveList = (b, who) => { const o = []; for (let sq = 0; sq < 64; sq++) { if (b[sq]) continue; const f = flipsFor(b, sq, who); if (f.length) o.push([sq, f]); } return o; };
const after = (b, sq, f, who) => { const n = b.slice(); n[sq] = who; for (const x of f) n[x] = who; return n; };

function evaluate(b, who) {
  let pos = 0, mine = 0, theirs = 0, empty = 0;
  for (let i = 0; i < 64; i++) { const p = b[i]; if (!p) empty++; else if (p === who) { pos += W[i]; mine++; } else { pos -= W[i]; theirs++; } }
  const mob = moveList(b, who).length - moveList(b, 3 - who).length;
  return pos + mob * 7 + (empty < 14 ? (mine - theirs) * 6 : 0);
}
const LEVEL = { easy: 0, medium: 3, hard: 5 };

export function botMove(s, who, level = "medium", rnd = Math.random, opts = {}) {
  const ms = moveList(s.b, who);
  if (!ms.length) return null;
  const pick = (m) => ({ sq: m[0], flips: m[1] });
  if (level === "easy") {
    if (rnd() < 0.5) return pick(ms[Math.floor(rnd() * ms.length)]);
    return pick(ms.reduce((a, m) => (m[1].length + rnd() > a[1].length + 0.5 ? m : a)));
  }
  const maxD = LEVEL[level] ?? 3, deadline = Date.now() + (opts.time ?? (level === "hard" ? 800 : 500));
  let aborted = false, nodes = 0;
  const search = (b, p, depth, alpha, beta, passed) => {
    if ((++nodes & 127) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    const list = moveList(b, p);
    if (!list.length) {
      if (passed) { let d = 0; for (const x of b) d += x === p ? 1 : x ? -1 : 0; return d * 1000; }
      return -search(b, 3 - p, depth, -beta, -alpha, true);
    }
    if (depth <= 0) return evaluate(b, p);
    let best = -Infinity;
    for (const [sq, f] of list) {
      const v = -search(after(b, sq, f, p), 3 - p, depth - 1, -beta, -alpha, false);
      if (aborted) return 0;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  };
  let chosen = ms[Math.floor(rnd() * ms.length)];
  for (let d = 1; d <= maxD; d++) {
    let best = -Infinity, bm = null, alpha = -Infinity;
    for (const m of ms) {
      const v = -search(after(s.b, m[0], m[1], who), 3 - who, d - 1, -Infinity, -alpha, false) + rnd() * 0.5;
      if (aborted) break;
      if (v > best) { best = v; bm = m; }
      if (best > alpha) alpha = best;
    }
    if (aborted) break;
    chosen = bm;
  }
  return pick(chosen);
}
