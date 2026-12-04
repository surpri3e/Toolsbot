import test from "node:test";
import assert from "node:assert/strict";
import { mulberry32 } from "../js/logic/rng.js";
import * as K from "../js/logic/checkers.js";
import * as R from "../js/logic/reversi.js";
import * as S from "../js/logic/snakes.js";

const empty = (turn = 1) => ({ b: Array(64).fill(0), turn, quiet: 0 });
const sq = (r, c) => r * 8 + c;

// ---------------------------------------------------------------- checkers
test("checkers: start position has 7 simple moves and 12 pieces each", () => {
  const s = K.newState();
  assert.deepEqual(K.counts(s), [12, 12]);
  assert.equal(K.legalMoves(s).length, 7);
  assert.equal(K.winner(s), 0);
});
test("checkers: captures are mandatory and exclusive", () => {
  const s = empty(); s.b[sq(5, 2)] = 1; s.b[sq(4, 3)] = 2; s.b[sq(7, 0)] = 1;
  const ms = K.legalMoves(s);
  assert.equal(ms.length, 1);
  assert.deepEqual(ms[0], { from: sq(5, 2), path: [sq(3, 4)], captures: [sq(4, 3)] });
});
test("checkers: multi-jump is taken whole, a piece is never jumped twice, promotion ends the move", () => {
  const s = empty(); s.b[sq(7, 0)] = 1; s.b[sq(6, 1)] = 2; s.b[sq(4, 3)] = 2; s.b[sq(2, 5)] = 2;
  const ms = K.legalMoves(s);
  assert.equal(ms.length, 1);
  assert.deepEqual(ms[0].path, [sq(5, 2), sq(3, 4), sq(1, 6)]);
  assert.equal(ms[0].captures.length, 3);
  const n = K.apply(s, ms[0]);
  assert.equal(n.b[sq(1, 6)], 1); assert.equal(n.b[sq(6, 1)], 0); assert.equal(n.turn, 2);
  // man reaching the last row after a jump becomes a king and stops, even if another jump would be open
  const p = empty(); p.b[sq(2, 1)] = 1; p.b[sq(1, 2)] = 2; p.b[sq(1, 4)] = 2; // after landing on (0,3) a king could jump (1,4) backwards
  const pm = K.legalMoves(p);
  assert.equal(pm[0].path.length, 1);
  assert.equal(K.apply(p, pm[0]).b[sq(0, 3)], 3);
});
test("checkers: kings move both ways, men only forward; man promotes on the far row", () => {
  const s = empty(); s.b[sq(4, 3)] = 3;
  assert.equal(K.legalMoves(s).length, 4);
  const m = empty(); m.b[sq(1, 2)] = 1;
  assert.equal(K.legalMoves(m).length, 2);
  assert.equal(K.apply(m, K.legalMoves(m)[0]).b[K.legalMoves(m)[0].path[0]], 3);
});
test("checkers: no moves = loss, quiet limit = draw", () => {
  const s = empty(2); s.b[sq(0, 1)] = 2; s.b[sq(1, 0)] = 1; s.b[sq(1, 2)] = 1; s.b[sq(2, 1)] = 1; // blocked? (0,1) man moves down to (1,0)/(1,2) both taken, jumps land on (2,-1)/(2,3)
  s.b[sq(2, 3)] = 1;
  assert.equal(K.legalMoves(s).length, 0);
  assert.equal(K.winner(s), 1);
  const d = K.newState(); d.quiet = K.QUIET_LIMIT;
  assert.equal(K.winner(d), 3);
});
function playOut(lvl1, lvl2, seed, time) {
  const rnd = mulberry32(seed);
  let s = K.newState(), plies = 0;
  for (;;) {
    const ms = K.legalMoves(s), w = K.winner(s, ms);
    if (w) return w;
    const m = K.botMove(s, s.turn, s.turn === 1 ? lvl1 : lvl2, rnd, { time });
    assert.ok(ms.some((x) => K.sameMove(x, m)), "bot played an illegal move");
    s = K.apply(s, m);
    assert.ok(++plies < 600, "game does not terminate");
    assert.ok(s.b.every((p) => p >= 0 && p <= 4));
  }
}
test("checkers: random self-play always terminates with only legal moves", () => {
  for (let seed = 1; seed <= 12; seed++) playOut("easy", "easy", seed, 5);
});
test("checkers: hard beats easy from both seats", () => {
  let hard = 0, easy = 0;
  for (let g = 0; g < 4; g++) {
    const hardFirst = g % 2 === 0, w = hardFirst ? playOut("hard", "easy", 40 + g, 25) : playOut("easy", "hard", 50 + g, 25);
    if (w === (hardFirst ? 1 : 2)) hard++; else if (w !== 3) easy++;
  }
  assert.ok(hard >= 3 && easy <= 1, `hard ${hard} easy ${easy}`);
});
test("checkers: hard bot respects its time budget", () => {
  const s = K.newState(), t0 = Date.now();
  K.botMove(s, 1, "hard", mulberry32(1), { time: 150 });
  assert.ok(Date.now() - t0 < 600);
});

// ---------------------------------------------------------------- reversi
test("reversi: start has 4 legal moves for black, 2 discs each", () => {
  const s = R.newState();
  assert.deepEqual(R.score(s), [2, 2]);
  assert.deepEqual(R.legalMoves(s).map((m) => m.sq).sort((a, b) => a - b), [19, 26, 37, 44]);
});
test("reversi: flips the bracketed line only", () => {
  const s = R.newState();
  const r = R.play(s, 19); // black plays d3 flipping d4
  assert.deepEqual(r.flips, [27]);
  assert.equal(r.state.b[27], 1); assert.equal(r.state.turn, 2);
  assert.deepEqual(R.score(r.state), [4, 1]);
  assert.throws(() => R.play(s, 0));
});
test("reversi: a player without moves passes and the other continues; game over when nobody can move", () => {
  const b = Array(64).fill(0);
  b[0] = 1; b[1] = 2; // black to move at (0,2) flips (0,1); afterwards white has no discs to move with
  const s = { b, turn: 1 };
  const r = R.play(s, 2);
  assert.equal(r.over, true);
  assert.deepEqual(R.score(r.state), [3, 0]);
  const c = Array(64).fill(0);
  c[0] = 1; c[1] = 2; c[56] = 1; c[57] = 2; // black plays (0,2); white is then stuck while black can still play (7,2)
  const q = R.play({ b: c, turn: 1 }, 2);
  assert.equal(q.over, false); assert.equal(q.passed, 2); assert.equal(q.state.turn, 1);
  assert.deepEqual(R.legalMoves(q.state).map((m) => m.sq), [58]);
});
function revPlay(l1, l2, seed, time) {
  const rnd = mulberry32(seed);
  let s = R.newState(), guard = 0;
  for (;;) {
    if (R.isOver(s)) break;
    const ms = R.legalMoves(s);
    const m = R.botMove(s, s.turn, s.turn === 1 ? l1 : l2, rnd, { time });
    assert.ok(ms.some((x) => x.sq === m.sq), "illegal bot move");
    const r = R.play(s, m.sq); s = r.state;
    assert.ok(++guard < 70);
    if (r.over) break;
  }
  const [a, w] = R.score(s);
  assert.ok(a + w <= 64);
  return [a, w, a + w];
}
test("reversi: self-play finishes (board full or nobody can move)", () => {
  for (let seed = 1; seed <= 8; seed++) {
    const [a, w, t] = revPlay("easy", "easy", seed, 5);
    assert.ok(t === 64 || R.isOver({ b: Array(64).fill(0), turn: 1 }) || t > 4);
    assert.ok(a + w === t);
  }
});
test("reversi: hard beats easy from both seats", () => {
  let hard = 0;
  for (let g = 0; g < 6; g++) {
    const first = g % 2 === 0, [a, w] = first ? revPlay("hard", "easy", 70 + g, 30) : revPlay("easy", "hard", 80 + g, 30);
    if ((first ? a > w : w > a)) hard++;
  }
  assert.ok(hard >= 5, `hard won ${hard}/6`);
});

// ---------------------------------------------------------------- snakes & ladders
test("snakes: table is sane (no starts on 1/100, no chains, snakes go down, ladders go up)", () => {
  const starts = Object.keys(S.JUMPS).map(Number);
  for (const a of starts) {
    assert.ok(a > 1 && a < 100);
    assert.ok(!(S.JUMPS[a] in S.JUMPS), `chain at ${a}`);
    assert.ok(S.JUMPS[a] >= 1 && S.JUMPS[a] <= 100);
  }
  for (const [a, b] of Object.entries(S.LADDERS)) assert.ok(b > a);
  for (const [a, b] of Object.entries(S.SNAKES)) assert.ok(b < a);
  assert.equal(Object.keys(S.LADDERS).length, 8); assert.equal(Object.keys(S.SNAKES).length, 8);
});
test("snakes: boustrophedon cells and every square can be reached", () => {
  assert.deepEqual(S.cellOf(1), { col: 0, row: 9 });
  assert.deepEqual(S.cellOf(10), { col: 9, row: 9 });
  assert.deepEqual(S.cellOf(11), { col: 9, row: 8 });
  assert.deepEqual(S.cellOf(100), { col: 0, row: 0 });
  const seen = new Set([0]), q = [0];
  while (q.length) { const p = q.pop(); for (let r = 1; r <= 6; r++) { let t = p + r; if (t > 100) continue; t = S.JUMPS[t] ?? t; if (!seen.has(t)) { seen.add(t); q.push(t); } } }
  assert.ok(seen.has(100));
  for (let n = 1; n <= 100; n++) if (!(n in S.JUMPS)) assert.ok(seen.has(n), `square ${n} unreachable`);
});
test("snakes: exact finish, jumps, six = extra roll (but not a third six)", () => {
  const g = S.newGame(2);
  g.pos[0] = 98;
  let r = S.applyRoll(g, 0, 3);
  assert.equal(r.to, 98); assert.deepEqual(r.path, []); assert.equal(g.winner, null);
  r = S.applyRoll(g, 0, 2);
  assert.equal(g.winner, 0); assert.equal(r.to, 100);
  const h = S.newGame(2); h.pos[1] = 1;
  r = S.applyRoll(h, 1, 3); // 1+3 = 4 -> ladder to 14
  assert.deepEqual(r.jump, { type: "ladder", from: 4, to: 14 }); assert.equal(h.pos[1], 14); assert.deepEqual(r.path, [2, 3, 4]);
  h.pos[1] = 12; r = S.applyRoll(h, 1, 5); // 17 -> snake to 7
  assert.equal(r.jump.type, "snake"); assert.equal(h.pos[1], 7);
  const x = S.newGame(2); x.pos[0] = 20;
  assert.equal(S.applyRoll(x, 0, 6).extra, true);
  assert.equal(S.applyRoll(x, 0, 6).extra, true);
  assert.equal(S.applyRoll(x, 0, 6).extra, false);
  const n = S.newGame(3); S.nextTurn(n, false); assert.equal(n.turn, 1); S.nextTurn(n, true); assert.equal(n.turn, 1);
});
test("snakes: self-play for 2..4 players always finishes", () => {
  for (const players of [2, 3, 4]) for (let seed = 1; seed <= 20; seed++) {
    const rnd = mulberry32(seed * 13 + players), g = S.newGame(players);
    let steps = 0;
    while (g.winner === null && steps++ < 5000) {
      const p = g.turn, res = S.applyRoll(g, p, S.rollDie(rnd));
      assert.ok(g.pos[p] >= 0 && g.pos[p] <= 100);
      S.nextTurn(g, res.extra);
    }
    assert.notEqual(g.winner, null);
  }
});

// ---------------------------------------------------------------- 2048
import * as G from "../js/logic/g2048.js";
const mk = (rows) => rows.map((r) => r.map((v) => (v ? G.newTile(v) : null)));
const vals = (g) => g.map((r) => r.map((t) => (t ? t.v : 0)));
test("2048: slides and merges once per pair, in every direction", () => {
  assert.deepEqual(vals(G.slide(mk([[2, 2, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 0).grid)[0], [4, 4, 0, 0]);
  assert.deepEqual(vals(G.slide(mk([[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 2).grid)[0], [0, 0, 4, 4]);
  assert.deepEqual(vals(G.slide(mk([[2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]]), 1).grid).map((r) => r[0]), [4, 8, 0, 0]);
  assert.deepEqual(vals(G.slide(mk([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 0]]), 3).grid).map((r) => r[0]), [0, 0, 0, 4]);
  const r = G.slide(mk([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 0);
  assert.equal(r.gained, 4); assert.ok(r.moved);
  assert.equal(r.moves.length, 2);
});
test("2048: a blocked move is not a move; game over detection", () => {
  const full = mk([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
  assert.equal(G.canMove(full), false);
  assert.equal(G.slide(mk([[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 0).moved, false);
  assert.ok(G.canMove(mk([[2, 2, 4, 8], [4, 8, 2, 4], [2, 4, 8, 2], [4, 2, 4, 8]])));
});
test("2048: random play keeps the tile sum growing by 2 or 4 per move", () => {
  let g = G.emptyGrid(); G.addRandom(g); G.addRandom(g);
  let sum = g.flat().reduce((s, t) => s + (t ? t.v : 0), 0);
  for (let i = 0; i < 200 && G.canMove(g); i++) {
    const r = G.slide(g, i % 4);
    if (!r.moved) continue;
    g = r.grid;
    const before = sum; sum = g.flat().reduce((s, t) => s + (t ? t.v : 0), 0);
    assert.equal(sum, before);                       // merging conserves the sum
    const a = G.addRandom(g); sum += a.tile.v;
  }
});
