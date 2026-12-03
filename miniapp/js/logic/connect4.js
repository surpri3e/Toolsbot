// Connect four on a 7x6 board, row-major, row 0 is the top. Cells: 0 empty, 1 / 2 players.
export const COLS = 7;
export const ROWS = 6;
export const newBoard = () => Array(COLS * ROWS).fill(0);
const at = (b, r, c) => b[r * COLS + c];

export function dropRow(b, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (!at(b, r, col)) return r;
  return -1;
}
export function drop(b, col, who) {
  const r = dropRow(b, col);
  if (r < 0) return -1;
  b[r * COLS + col] = who;
  return r;
}
export const validCols = (b) => [3, 2, 4, 1, 5, 0, 6].filter((c) => !b[c]);
export const isFull = (b) => validCols(b).length === 0;

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
export function winLine(b) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const who = at(b, r, c);
      if (!who) continue;
      for (const [dr, dc] of DIRS) {
        const cells = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k, cc = c + dc * k;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || at(b, rr, cc) !== who) break;
          cells.push([rr, cc]);
        }
        if (cells.length === 4) return { who, cells };
      }
    }
  }
  return null;
}

function windowScore(w, me) {
  const mine = w.filter((v) => v === me).length;
  const theirs = w.filter((v) => v === 3 - me).length;
  const empty = 4 - mine - theirs;
  if (mine && theirs) return 0;
  if (mine === 3 && empty === 1) return 6;
  if (mine === 2 && empty === 2) return 2;
  if (theirs === 3 && empty === 1) return -7;
  if (theirs === 2 && empty === 2) return -2;
  return 0;
}
function evaluate(b, me) {
  let s = 0;
  for (let r = 0; r < ROWS; r++) if (at(b, r, 3) === me) s += 3;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * 3, ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        s += windowScore([0, 1, 2, 3].map((k) => at(b, r + dr * k, c + dc * k)), me);
      }
    }
  }
  return s;
}

// Scores the position from the point of view of the player to move (`turn`).
function search(b, depth, alpha, beta, turn, me) {
  const w = winLine(b);
  if (w) return -(100000 + depth); // the previous mover just won, so it is bad for `turn`
  const cols = validCols(b);
  if (!cols.length) return 0;
  if (depth === 0) return evaluate(b, turn);
  let best = -Infinity;
  for (const c of cols) {
    const r = drop(b, c, turn);
    const s = -search(b, depth - 1, -beta, -alpha, 3 - turn, me);
    b[r * COLS + c] = 0;
    if (s > best) best = s;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

const LEVELS = { easy: { depth: 2, mistake: 0.3 }, medium: { depth: 4, mistake: 0.08 }, hard: { depth: 7, mistake: 0 } };

export function botMove(board, me, level = "medium", rnd = Math.random) {
  const cols = validCols(board);
  if (!cols.length) return -1;
  const { depth, mistake } = LEVELS[level] ?? LEVELS.medium;
  // Always take an immediate win and always block an immediate loss, whatever the level.
  for (const who of [me, 3 - me]) {
    for (const c of cols) {
      const b = board.slice();
      drop(b, c, who);
      if (winLine(b)) return c;
    }
  }
  if (rnd() < mistake) return cols[Math.floor(rnd() * cols.length)];
  const b = board.slice();
  let bestScore = -Infinity, best = [];
  for (const c of cols) {
    const r = drop(b, c, me);
    const s = -search(b, depth - 1, -Infinity, Infinity, 3 - me, me);
    b[r * COLS + c] = 0;
    if (s > bestScore) { bestScore = s; best = [c]; } else if (s === bestScore) best.push(c);
  }
  return best[Math.floor(rnd() * best.length)];
}
