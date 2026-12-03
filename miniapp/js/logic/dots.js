// Dots and boxes on a 5x5 dot grid (4x4 boxes). 40 edges: ids 0..19 horizontal, 20..39 vertical.
export const N = 4; // boxes per side
export const EDGES = 2 * N * (N + 1);
export const hId = (r, c) => r * N + c; // r 0..N, c 0..N-1
export const vId = (r, c) => N * (N + 1) + r * (N + 1) + c; // r 0..N-1, c 0..N
export const boxEdges = (r, c) => [hId(r, c), hId(r + 1, c), vId(r, c), vId(r, c + 1)];

export function edgeGeometry(e) {
  if (e < N * (N + 1)) { const r = Math.floor(e / N), c = e % N; return { h: true, r, c }; }
  const k = e - N * (N + 1), r = Math.floor(k / (N + 1)), c = k % (N + 1);
  return { h: false, r, c };
}
const touching = (() => {
  const t = Array.from({ length: EDGES }, () => []);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) for (const e of boxEdges(r, c)) t[e].push(r * N + c);
  return t;
})();

export const newState = () => ({ edges: Array(EDGES).fill(0), boxes: Array(N * N).fill(0) });
export const clone = (s) => ({ edges: s.edges.slice(), boxes: s.boxes.slice() });
export const freeEdges = (s) => s.edges.flatMap((v, e) => (v ? [] : [e]));
export const isOver = (s) => s.boxes.every(Boolean);
export const score = (s) => [s.boxes.filter((v) => v === 1).length, s.boxes.filter((v) => v === 2).length];

const sides = (s, box) => boxEdges(Math.floor(box / N), box % N).filter((e) => s.edges[e]).length;

// Draws edge e for `who`. Returns the boxes it completed; the same player moves again when it completed any.
export function play(s, e, who) {
  if (s.edges[e]) throw new Error("edge taken");
  s.edges[e] = who;
  const done = [];
  for (const box of touching[e]) {
    if (!s.boxes[box] && sides(s, box) === 4) { s.boxes[box] = who; done.push(box); }
  }
  return done;
}

const makesThird = (s, e) => touching[e].some((box) => !s.boxes[box] && sides(s, box) === 2);
const completes = (s, e) => touching[e].some((box) => !s.boxes[box] && sides(s, box) === 3);

// How many boxes the opponent could grab greedily right after `e` is drawn.
function giveaway(s, e) {
  const t = clone(s);
  play(t, e, 1);
  let total = 0;
  for (;;) {
    const grab = freeEdges(t).find((x) => completes(t, x));
    if (grab === undefined) return total;
    total += play(t, grab, 2).length;
  }
}

export function botMove(s, me, level = "medium", rnd = Math.random) {
  const free = freeEdges(s);
  if (!free.length) return -1;
  const take = free.filter((e) => completes(s, e));
  const randomOf = (a) => a[Math.floor(rnd() * a.length)];
  if (level === "easy") return rnd() < 0.55 ? randomOf(free) : take.length ? randomOf(take) : randomOf(free);
  if (take.length) return randomOf(take);
  const safe = free.filter((e) => !makesThird(s, e));
  if (safe.length) return randomOf(safe);
  if (level === "medium") return randomOf(free);
  // Hard: every move hands something over, so hand over as little as possible.
  let best = Infinity, picks = [];
  for (const e of free) {
    const g = giveaway(s, e);
    if (g < best) { best = g; picks = [e]; } else if (g === best) picks.push(e);
  }
  return randomOf(picks);
}
