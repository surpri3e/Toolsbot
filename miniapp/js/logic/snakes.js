// Snakes & ladders, 10x10, squares 1..100 in boustrophedon order from the bottom-left. Position 0 = not on the board yet.
export const LADDERS = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67, 63: 81, 71: 91 };
export const SNAKES = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 99: 78 };
export const JUMPS = { ...LADDERS, ...SNAKES };

// Centre of square n on a 10x10 grid: col 0..9 from the left, row 0..9 from the TOP.
export function cellOf(n) {
  const i = n - 1, fromBottom = Math.floor(i / 10), k = i % 10;
  return { col: fromBottom % 2 === 0 ? k : 9 - k, row: 9 - fromBottom };
}

export const newGame = (n = 2) => ({ n, pos: Array(n).fill(0), turn: 0, sixes: 0, winner: null });
export const rollDie = (rnd = Math.random) => 1 + Math.floor(rnd() * 6);

// Mutates g. Overshooting 100 means staying put. A six gives another roll (but the third six in a row does not).
export function applyRoll(g, player, roll) {
  const from = g.pos[player];
  let to = from, path = [], jump = null;
  if (from + roll <= 100) {
    to = from + roll;
    path = Array.from({ length: roll }, (_, k) => from + k + 1);
    const j = JUMPS[to];
    if (j) { jump = { type: j > to ? "ladder" : "snake", from: to, to: j }; to = j; }
  }
  g.pos[player] = to;
  g.sixes = roll === 6 ? g.sixes + 1 : 0;
  if (to === 100) g.winner = player;
  const extra = !g.winner && roll === 6 && g.sixes < 3;
  return { from, to, path, jump, extra, winner: g.winner };
}
export function nextTurn(g, extra) {
  if (g.winner !== null) return;
  if (!extra) { g.turn = (g.turn + 1) % g.n; g.sixes = 0; }
}
