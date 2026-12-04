// Draughts / checkers, 8x8. Board index = row*8+col, row 0 on top. Dark squares are (row+col) odd.
// Pieces: 0 empty, 1 man of player 1, 2 man of player 2, 3 king of player 1, 4 king of player 2.
// Player 1 starts at the bottom (rows 5-7) and moves first. Captures are mandatory, multi-jumps are taken whole,
// a man that reaches the far row becomes a king and its move ends there. Kings move one square (no flying kings).
export const owner = (p) => (p === 0 ? 0 : p === 1 || p === 3 ? 1 : 2);
export const isKing = (p) => p >= 3;
export const QUIET_LIMIT = 80; // plies without a capture or a man move -> draw

export function newState() {
  const b = Array(64).fill(0);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) { if (r < 3) b[r * 8 + c] = 2; else if (r > 4) b[r * 8 + c] = 1; }
  return { b, turn: 1, quiet: 0 };
}
const ALL = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const dirsFor = (p) => (isKing(p) ? ALL : owner(p) === 1 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]]);

function jumps(b, start, piece, at, path, caps, out) {
  let any = false;
  const r = at >> 3, c = at & 7, me = owner(piece);
  for (const [dr, dc] of dirsFor(piece)) {
    const lr = r + 2 * dr, lc = c + 2 * dc;
    if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
    const mid = (r + dr) * 8 + c + dc, land = lr * 8 + lc, mp = b[mid];
    if (!mp || owner(mp) === me || caps.includes(mid) || b[land]) continue;
    any = true;
    path.push(land); caps.push(mid);
    const promotes = !isKing(piece) && ((me === 1 && lr === 0) || (me === 2 && lr === 7));
    if (promotes) out.push({ from: start, path: path.slice(), captures: caps.slice() });
    else jumps(b, start, piece, land, path, caps, out);
    path.pop(); caps.pop();
  }
  if (!any && path.length) out.push({ from: start, path: path.slice(), captures: caps.slice() });
}

export function legalMoves(s, who = s.turn) {
  const b = s.b, caps = [], simple = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p || owner(p) !== who) continue;
    b[sq] = 0; // the moving piece may pass over its own start square
    jumps(b, sq, p, sq, [], [], caps);
    b[sq] = p;
    if (caps.length) continue; // once a capture exists only captures count
    const r = sq >> 3, c = sq & 7;
    for (const [dr, dc] of dirsFor(p)) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7 || b[nr * 8 + nc]) continue;
      simple.push({ from: sq, path: [nr * 8 + nc], captures: [] });
    }
  }
  return caps.length ? caps : simple;
}

export function apply(s, m) {
  const b = s.b.slice();
  let piece = b[m.from];
  b[m.from] = 0;
  for (const x of m.captures) b[x] = 0;
  const end = m.path[m.path.length - 1], row = end >> 3;
  const man = !isKing(piece);
  if (man && ((owner(piece) === 1 && row === 0) || (owner(piece) === 2 && row === 7))) piece += 2;
  b[end] = piece;
  return { b, turn: 3 - s.turn, quiet: m.captures.length || man ? 0 : s.quiet + 1 };
}

export const sameMove = (a, b) => a.from === b.from && a.path.length === b.path.length && a.path.every((x, i) => x === b.path[i]);

// 0 = still playing, 1 / 2 = that player won, 3 = draw
export function winner(s, moves = legalMoves(s)) {
  if (!moves.length) return 3 - s.turn;
  return s.quiet >= QUIET_LIMIT ? 3 : 0;
}
export const counts = (s) => { const n = [0, 0, 0]; for (const p of s.b) if (p) n[owner(p)]++; return [n[1], n[2]]; };

function evaluate(s, who) {
  let v = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = s.b[sq];
    if (!p) continue;
    const o = owner(p), r = sq >> 3, c = sq & 7;
    let x = isKing(p) ? 175 : 100;
    if (!isKing(p)) { x += (o === 1 ? 7 - r : r) * 4; if ((o === 1 && r === 7) || (o === 2 && r === 0)) x += 7; }
    if (r >= 2 && r <= 5 && c >= 2 && c <= 5) x += 4;
    v += o === who ? x : -x;
  }
  return v;
}

const LEVEL = { easy: { depth: 1, time: 200 }, medium: { depth: 4, time: 600 }, hard: { depth: 7, time: 800 } };

export function botMove(s, who, level = "medium", rnd = Math.random, opts = {}) {
  const moves = legalMoves(s, who);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];
  const cfg = LEVEL[level] || LEVEL.medium;
  if (level === "easy" && rnd() < 0.35) return moves[Math.floor(rnd() * moves.length)];
  const deadline = Date.now() + (opts.time ?? cfg.time);
  let nodes = 0, aborted = false;
  const search = (st, depth, alpha, beta, ply) => {
    if ((++nodes & 255) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    const ms = legalMoves(st);
    if (!ms.length) return -10000 + ply;
    if (st.quiet >= QUIET_LIMIT) return 0;
    if (depth <= 0 && !(ms[0].captures.length && ply < 14)) return evaluate(st, st.turn);
    let best = -Infinity;
    for (const m of ms) {
      const v = -search(apply(st, m), depth - 1, -beta, -alpha, ply + 1);
      if (aborted) return 0;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  };
  let chosen = moves[Math.floor(rnd() * moves.length)];
  for (let d = 1; d <= cfg.depth; d++) {
    let best = -Infinity, pick = null, alpha = -Infinity;
    for (const m of moves) {
      const v = -search(apply(s, m), d - 1, -Infinity, -alpha, 1) + rnd() * 0.5;
      if (aborted) break;
      if (v > best) { best = v; pick = m; }
      if (best > alpha) alpha = best;
    }
    if (aborted) break;
    chosen = pick;
    if (best > 9000) break;
  }
  return chosen;
}
