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
