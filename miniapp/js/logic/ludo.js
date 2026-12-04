// Ludo ("Mench"). 15x15 board, 52 outer cells, four colours clockwise: 0 top-left, 1 top-right, 2 bottom-right, 3 bottom-left.
// A token position p: 0 = in the yard, 1..51 = outer track (1 is the colour's start cell), 52..56 = home lane, 57 = home.
export const HOME = 57;
export const START = [1, 14, 27, 40];
export const SAFE = new Set([...START, ...START.map((s) => (s + 8) % 52)]);

// Outer track in travel order (col,row) starting at the left arm's outer end.
export const TRACK = (() => {
  const t = [];
  for (let c = 0; c <= 5; c++) t.push([c, 6]);
  for (let r = 5; r >= 0; r--) t.push([6, r]);
  t.push([7, 0], [8, 0]);
  for (let r = 1; r <= 5; r++) t.push([8, r]);
  for (let c = 9; c <= 14; c++) t.push([c, 6]);
  t.push([14, 7], [14, 8]);
  for (let c = 13; c >= 9; c--) t.push([c, 8]);
  for (let r = 9; r <= 14; r++) t.push([8, r]);
  t.push([7, 14], [6, 14]);
  for (let r = 13; r >= 9; r--) t.push([6, r]);
  for (let c = 5; c >= 0; c--) t.push([c, 8]);
  t.push([0, 7]);
  return t;
})();

export const LANES = [
  [1, 2, 3, 4, 5].map((c) => [c, 7]),
  [1, 2, 3, 4, 5].map((r) => [7, r]),
  [13, 12, 11, 10, 9].map((c) => [c, 7]),
  [13, 12, 11, 10, 9].map((r) => [7, r]),
];
export const YARDS = [[1.5, 1.5], [10.5, 1.5], [10.5, 10.5], [1.5, 10.5]].map(([x, y]) => [
  [x, y], [x + 2, y], [x, y + 2], [x + 2, y + 2],
]);
export const GOAL = [[6.6, 7], [7, 6.6], [7.4, 7], [7, 7.4]]; // where finished tokens of each colour rest

export const globalIndex = (color, p) => (START[color] + p - 1) % 52;

// Grid cell of a token (a yard slot when p = 0, so the token index is needed).
export function cellOf(color, p, tokenIdx = 0) {
  if (p === 0) return YARDS[color][tokenIdx];
  if (p === HOME) return GOAL[color];
  if (p >= 52) return LANES[color][p - 52];
  return TRACK[globalIndex(color, p)];
}

export function newGame(colors, human = colors[colors.length - 1], rnd = Math.random) {
  const pos = {};
  for (const c of colors) pos[c] = [0, 0, 0, 0];
  return { colors, human, pos, turn: Math.floor(rnd() * colors.length), roll: null, sixes: 0, winner: null };
}

// A six is worth more here than on a fair die: players kept waiting forever to leave the yard.
// p6 is the chance of a six; pass sixChance() for the current player.
export function rollDie(rnd = Math.random, p6 = 1 / 6) {
  if (rnd() < p6) return 6;
  return 1 + Math.floor(rnd() * 5);
}
// Nobody on the track yet -> big boost, otherwise a mild one.
export function sixChance(g, color) {
  const onBoard = g.pos[color].some((p) => p > 0 && p < HOME);
  return onBoard ? 0.22 : 0.4;
}

export function legalMoves(g, color, roll) {
  const out = [];
  g.pos[color].forEach((p, i) => {
    if (p === HOME) return;
    if (p === 0) { if (roll === 6) out.push(i); return; }
    if (p + roll <= HOME) out.push(i);
  });
  return out;
}

// Tokens of other colours standing on outer cell `gi`.
function occupants(g, color, gi) {
  const list = [];
  for (const c of g.colors) {
    if (c === color) continue;
    g.pos[c].forEach((p, i) => { if (p >= 1 && p <= 51 && globalIndex(c, p) === gi) list.push({ color: c, idx: i }); });
  }
  return list;
}

// Applies a move; returns what happened so the view can animate it.
export function applyMove(g, color, idx, roll) {
  const from = g.pos[color][idx];
  const to = from === 0 ? 1 : from + roll;
  const path = from === 0 ? [1] : Array.from({ length: roll }, (_, k) => from + k + 1);
  g.pos[color][idx] = to;
  const captured = [];
  if (to >= 1 && to <= 51) {
    const gi = globalIndex(color, to);
    if (!SAFE.has(gi)) {
      for (const o of occupants(g, color, gi)) { g.pos[o.color][o.idx] = 0; captured.push(o); }
    }
  }
  const finished = to === HOME;
  if (g.pos[color].every((p) => p === HOME)) g.winner = color;
  g.sixes = roll === 6 ? g.sixes + 1 : 0;
  const extra = !g.winner && (roll === 6 || captured.length > 0 || finished) && g.sixes < 3;
  return { from, to, path, captured, finished, extra };
}

export function nextTurn(g, extra) {
  if (g.winner) return;
  if (!extra) {
    g.turn = (g.turn + 1) % g.colors.length;
    g.sixes = 0;
  }
  g.roll = null;
}

// Danger = how many opposing tokens could land on this cell with one roll (1..6 steps behind it).
function danger(g, color, p) {
  if (p < 1 || p > 51) return 0;
  const gi = globalIndex(color, p);
  if (SAFE.has(gi)) return 0;
  let n = 0;
  for (const c of g.colors) {
    if (c === color) continue;
    for (const q of g.pos[c]) {
      if (q < 1 || q > 51) continue;
      const d = (gi - globalIndex(c, q) + 52) % 52;
      if (d >= 1 && d <= 6) n++;
    }
  }
  return n;
}

export function botMove(g, color, roll, level = "medium", rnd = Math.random) {
  const moves = legalMoves(g, color, roll);
  if (!moves.length) return -1;
  if (moves.length === 1) return moves[0];
  if (level === "easy" && rnd() < 0.6) return moves[Math.floor(rnd() * moves.length)];
  let best = -Infinity, picks = [];
  for (const i of moves) {
    const p = g.pos[color][i];
    const to = p === 0 ? 1 : p + roll;
    let s = rnd() * 0.5; // tie-break noise
    if (to === HOME) s += 100;
    else if (to >= 52) s += 40 + to;
    if (p === 0) s += 35;
    if (to <= 51) {
      const gi = globalIndex(color, to);
      if (occupants(g, color, gi).length && !SAFE.has(gi)) s += 70;
      if (SAFE.has(gi)) s += 12;
      if (level !== "easy") s -= danger(g, color, to) * 14;
      if (level === "hard" && p >= 1) s += danger(g, color, p) * 16; // running away from a threat is worth it
    }
    s += to * 0.4; // advance the leader slightly
    if (s > best) { best = s; picks = [i]; } else if (s === best) picks.push(i);
  }
  return picks[Math.floor(rnd() * picks.length)];
}
