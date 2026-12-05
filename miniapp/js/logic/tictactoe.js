// Tic-tac-toe on a 3x3 board. Cells hold 0 (empty), 1 (X) or 2 (O).
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const newBoard = () => Array(9).fill(0);

export function winner(b) {
  for (const line of LINES) {
    const [x, y, z] = line;
    if (b[x] && b[x] === b[y] && b[y] === b[z]) return { who: b[x], line };
  }
  return null;
}
export const isFull = (b) => b.every(Boolean);
export const moves = (b) => b.flatMap((v, i) => (v ? [] : [i]));

// Returns the best achievable score for `me` (+1 win, 0 draw, -1 loss) with `turn` to move.
function minimax(b, turn, me, depth) {
  const w = winner(b);
  if (w) return (w.who === me ? 1 : -1) * (10 - depth) / 10;
  if (isFull(b)) return 0;
  let best = turn === me ? -Infinity : Infinity;
  for (const m of moves(b)) {
    b[m] = turn;
    const s = minimax(b, 3 - turn, me, depth + 1);
    b[m] = 0;
    best = turn === me ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}

const MISTAKE = { easy: 0.55, medium: 0.2, hard: 0 };

export function botMove(board, me, level = "medium", rnd = Math.random) {
  const free = moves(board);
  if (!free.length) return -1;
  if (rnd() < (MISTAKE[level] ?? 0.2)) return free[Math.floor(rnd() * free.length)];
  const b = board.slice();
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const m of free) {
    b[m] = me;
    const s = minimax(b, 3 - me, me, 1);
    b[m] = 0;
    if (s > bestScore + 1e-9) { bestScore = s; bestMoves = [m]; }
    else if (Math.abs(s - bestScore) < 1e-9) bestMoves.push(m);
  }
  return bestMoves[Math.floor(rnd() * bestMoves.length)];
}

// ---- Generic NxN board, K in a row (used for the big 5x5 / 4-in-a-row mode) ----
export const newBoardN = (n) => Array(n * n).fill(0);
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
export function winnerN(b, n, k) {
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const w = b[r * n + c]; if (!w) continue;
    for (const [dr, dc] of DIRS) {
      const line = [];
      for (let i = 0; i < k; i++) { const rr = r + dr * i, cc = c + dc * i; if (rr < 0 || rr >= n || cc < 0 || cc >= n || b[rr * n + cc] !== w) break; line.push(rr * n + cc); }
      if (line.length === k) return { who: w, line };
    }
  }
  return null;
}
// Heuristic: win now > block now > best line potential (+ centre bias).
function potential(b, n, k, i, who) {
  const r0 = Math.floor(i / n), c0 = i % n; let sc = 0;
  for (const [dr, dc] of DIRS) {
    let run = 1, open = 0;
    for (const sgn of [1, -1]) {
      let rr = r0 + dr * sgn, cc = c0 + dc * sgn;
      while (rr >= 0 && rr < n && cc >= 0 && cc < n && b[rr * n + cc] === who) { run++; rr += dr * sgn; cc += dc * sgn; }
      if (rr >= 0 && rr < n && cc >= 0 && cc < n && b[rr * n + cc] === 0) open++;
    }
    if (run >= k) sc += 10000; else if (open) sc += Math.pow(10, run - 1) * (open === 2 ? 2 : 1);
  }
  return sc;
}
export function botMoveN(b, n, k, me, level = "medium", rnd = Math.random) {
  const free = moves(b); if (!free.length) return -1;
  if (rnd() < ({ easy: 0.5, medium: 0.15, hard: 0 }[level] ?? 0.15)) return free[Math.floor(rnd() * free.length)];
  let best = -1, bs = -Infinity; const mid = (n - 1) / 2;
  for (const i of free) {
    const r = Math.floor(i / n), c = i % n;
    const s = potential(b, n, k, i, me) * 1.1 + potential(b, n, k, i, 3 - me) + 3 - (Math.abs(r - mid) + Math.abs(c - mid)) * 0.4 + rnd() * 0.5;
    if (s > bs) { bs = s; best = i; }
  }
  return best;
}
