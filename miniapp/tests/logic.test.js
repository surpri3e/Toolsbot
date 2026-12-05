import test from "node:test";
import assert from "node:assert/strict";
import { mulberry32 } from "../js/logic/rng.js";
import * as ttt from "../js/logic/tictactoe.js";
import * as c4 from "../js/logic/connect4.js";
import * as dots from "../js/logic/dots.js";
import * as ludo from "../js/logic/ludo.js";

// ---------------------------------------------------------------- tic-tac-toe
test("ttt: detects wins and full boards", () => {
  assert.equal(ttt.winner([1, 1, 1, 0, 2, 2, 0, 0, 0]).who, 1);
  assert.equal(ttt.winner([2, 0, 1, 0, 2, 1, 0, 0, 2]).who, 2);
  assert.equal(ttt.winner(ttt.newBoard()), null);
  assert.ok(ttt.isFull([1, 2, 1, 2, 1, 2, 2, 1, 2]));
});
test("ttt: hard bot never loses to any opening line and takes forced wins and blocks", () => {
  // bot (2) must win now
  assert.equal(ttt.botMove([2, 2, 0, 1, 1, 0, 0, 0, 0], 2, "hard"), 2);
  // bot (2) must block X at 2
  assert.equal(ttt.botMove([1, 1, 0, 0, 2, 0, 0, 0, 0], 2, "hard"), 2);
  // exhaustive: human tries every move sequence against the perfect bot, bot never loses
  const rnd = mulberry32(5);
  let games = 0;
  const walk = (b, turn) => {
    const w = ttt.winner(b);
    if (w) { assert.notEqual(w.who, 1, "human beat the hard bot"); games++; return; }
    if (ttt.isFull(b)) { games++; return; }
    if (turn === 1) { for (const m of ttt.moves(b)) { b[m] = 1; walk(b, 2); b[m] = 0; } }
    else { const m = ttt.botMove(b, 2, "hard", rnd); b[m] = 2; walk(b, 1); b[m] = 0; }
  };
  walk(ttt.newBoard(), 1);
  walk(ttt.newBoard(), 2);
  assert.ok(games > 100);
});
test("ttt: easy bot is beatable", () => {
  const rnd = mulberry32(9);
  let humanWins = 0;
  for (let g = 0; g < 200; g++) {
    const b = ttt.newBoard();
    let turn = 1;
    while (!ttt.winner(b) && !ttt.isFull(b)) {
      const m = turn === 1 ? ttt.botMove(b, 1, "hard", rnd) : ttt.botMove(b, 2, "easy", rnd);
      b[m] = turn; turn = 3 - turn;
    }
    if (ttt.winner(b)?.who === 1) humanWins++;
  }
  assert.ok(humanWins > 60, `perfect player only won ${humanWins}/200 against easy`);
});

// ---------------------------------------------------------------- connect four
test("c4: gravity, wins in all directions, full board", () => {
  const b = c4.newBoard();
  assert.equal(c4.drop(b, 3, 1), 5);
  assert.equal(c4.drop(b, 3, 2), 4);
  for (let i = 0; i < 4; i++) c4.drop(c4.newBoard(), 0, 1);
  const horiz = c4.newBoard(); [0, 1, 2, 3].forEach((c) => c4.drop(horiz, c, 1));
  assert.equal(c4.winLine(horiz).who, 1);
  const vert = c4.newBoard(); for (let i = 0; i < 4; i++) c4.drop(vert, 2, 2);
  assert.equal(c4.winLine(vert).cells.length, 4);
  const diag = c4.newBoard();
  [[0, 1], [1, 2], [1, 1], [2, 2], [2, 2], [2, 1], [3, 2], [3, 2], [3, 2], [3, 1]].forEach(([c, w]) => c4.drop(diag, c, w));
  assert.equal(c4.winLine(diag).who, 1);
  const full = c4.newBoard(); for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) c4.drop(full, c, ((c + r) >> 1) % 2 + 1);
  assert.equal(c4.drop(full, 0, 1), -1);
});
test("c4: bot wins when it can and blocks when it must", () => {
  const b = c4.newBoard();
  [0, 1, 2].forEach((c) => c4.drop(b, c, 2));
  assert.equal(c4.botMove(b, 2, "easy"), 3);   // takes the win
  const t = c4.newBoard();
  [0, 1, 2].forEach((c) => c4.drop(t, c, 1));
  assert.equal(c4.botMove(t, 2, "easy"), 3);   // blocks
});
test("c4: hard beats easy from both seats; games always finish", () => {
  const rnd = mulberry32(3);
  let hardWins = 0, easyWins = 0;
  for (let g = 0; g < 6; g++) {
    const b = c4.newBoard();
    const hardIs = g % 2 ? 2 : 1;
    let turn = 1;
    for (let guard = 0; guard < 50; guard++) {
      const m = c4.botMove(b, turn, turn === hardIs ? "hard" : "easy", rnd);
      c4.drop(b, m, turn);
      const w = c4.winLine(b);
      if (w) { w.who === hardIs ? hardWins++ : easyWins++; break; }
      if (c4.isFull(b)) break;
      turn = 3 - turn;
    }
  }
  assert.ok(hardWins >= 5 && easyWins <= 1, `hard ${hardWins} easy ${easyWins}`);
});
test("c4: hard bot answers quickly", () => {
  const rnd = mulberry32(1);
  const b = c4.newBoard();
  for (let i = 0; i < 10; i++) { const m = c4.validCols(b)[Math.floor(rnd() * c4.validCols(b).length)]; c4.drop(b, m, (i % 2) + 1); }
  const t0 = Date.now();
  c4.botMove(b, 1, "hard", rnd);
  assert.ok(Date.now() - t0 < 1500, "depth-7 search too slow for a phone");
});

// ---------------------------------------------------------------- dots and boxes
test("dots: edge ids are unique and every box has 4 distinct edges", () => {
  const seen = new Set();
  for (let r = 0; r < dots.N; r++) for (let c = 0; c < dots.N; c++) {
    const es = dots.boxEdges(r, c);
    assert.equal(new Set(es).size, 4);
    es.forEach((e) => { assert.ok(e >= 0 && e < dots.EDGES); seen.add(e); });
  }
  assert.equal(seen.size, dots.EDGES);
});
test("dots: closing a box scores it and keeps the turn; the bot grabs free boxes", () => {
  const s = dots.newState();
  const [a, b, c, d] = dots.boxEdges(0, 0);
  assert.deepEqual(dots.play(s, a, 1), []);
  dots.play(s, b, 2); dots.play(s, c, 1);
  assert.deepEqual(dots.play(s, d, 2), [0]);
  assert.equal(s.boxes[0], 2);
  const t = dots.newState();
  dots.boxEdges(1, 1).slice(0, 3).forEach((e) => dots.play(t, e, 1));
  assert.equal(dots.boxEdges(1, 1).includes(dots.botMove(t, 2, "hard")), true);
});
test("dots: random games between bots always finish with all 25 boxes owned", () => {
  const rnd = mulberry32(11);
  for (const [l1, l2] of [["easy", "easy"], ["medium", "hard"], ["hard", "hard"]]) {
    const s = dots.newState();
    let turn = 1, guard = 0;
    while (!dots.isOver(s) && guard++ < 200) {
      const e = dots.botMove(s, turn, turn === 1 ? l1 : l2, rnd);
      if (dots.play(s, e, turn).length === 0) turn = 3 - turn;
    }
    assert.ok(dots.isOver(s));
    assert.equal(dots.score(s).reduce((x, y) => x + y), 25);
  }
});
test("dots: hard beats easy most of the time", () => {
  const rnd = mulberry32(21);
  let hard = 0;
  for (let g = 0; g < 30; g++) {
    const s = dots.newState();
    const hardIs = g % 2 ? 2 : 1;
    let turn = 1;
    while (!dots.isOver(s)) {
      const e = dots.botMove(s, turn, turn === hardIs ? "hard" : "easy", rnd);
      if (dots.play(s, e, turn).length === 0) turn = 3 - turn;
    }
    const [a, b] = dots.score(s);
    if ((hardIs === 1 ? a : b) > (hardIs === 1 ? b : a)) hard++;
  }
  assert.ok(hard >= 20, `hard won only ${hard}/30`);
});

// ---------------------------------------------------------------- ludo
test("ludo: board geometry is a closed loop of 52 distinct neighbouring cells", () => {
  assert.equal(ludo.TRACK.length, 52);
  assert.equal(new Set(ludo.TRACK.map((p) => p.join())).size, 52);
  // the classic board turns each of its four inner corners diagonally, everything else is a straight step
  let diagonals = 0;
  for (let i = 0; i < 52; i++) {
    const [a, b] = [ludo.TRACK[i], ludo.TRACK[(i + 1) % 52]];
    const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
    if (dx === 1 && dy === 1) diagonals++; else assert.equal(dx + dy, 1, `gap between cell ${i} and ${(i + 1) % 52}`);
  }
  assert.equal(diagonals, 4);
  ludo.TRACK.forEach(([x, y]) => assert.ok(x >= 0 && x < 15 && y >= 0 && y < 15));
});
test("ludo: starts, lanes and home entry line up", () => {
  const key = (p) => p.join();
  const outer = new Set(ludo.TRACK.map(key));
  ludo.LANES.forEach((lane, c) => {
    assert.equal(lane.length, 5);
    lane.forEach((p) => assert.ok(!outer.has(key(p)), "lane cell on the outer loop"));
    const entry = ludo.TRACK[ludo.globalIndex(c, 51)];       // last outer cell before the lane
    const first = lane[0];
    assert.equal(Math.abs(entry[0] - first[0]) + Math.abs(entry[1] - first[1]), 1);
    for (let i = 0; i < 4; i++) assert.equal(Math.abs(lane[i][0] - lane[i + 1][0]) + Math.abs(lane[i][1] - lane[i + 1][1]), 1);
  });
  assert.deepEqual(ludo.START.map((s) => ludo.TRACK[s]), [[1, 6], [8, 1], [13, 8], [6, 13]]);
  assert.deepEqual([...ludo.SAFE].sort((a, b) => a - b), [1, 9, 14, 22, 27, 35, 40, 48]);
});
test("ludo: needs a six to leave the yard, exact roll to finish, captures only on unsafe cells", () => {
  const g = ludo.newGame([0, 2], 2);
  assert.deepEqual(ludo.legalMoves(g, 0, 3), []);
  assert.deepEqual(ludo.legalMoves(g, 0, 6), [0, 1, 2, 3]);
  g.pos[0] = [55, 0, 0, 0];
  assert.deepEqual(ludo.legalMoves(g, 0, 3), []);
  assert.deepEqual(ludo.legalMoves(g, 0, 2), [0]);
  // colour 0 token lands on the cell where colour 2 token stands
  const h = ludo.newGame([0, 2], 2);
  h.pos[0] = [5, 0, 0, 0];
  const gi = ludo.globalIndex(0, 8);
  h.pos[2] = [((gi - ludo.START[2] + 52) % 52) + 1, 0, 0, 0];
  const r = ludo.applyMove(h, 0, 0, 3);
  assert.deepEqual(r.captured, [{ color: 2, idx: 0 }]);
  assert.equal(h.pos[2][0], 0);
  assert.equal(r.extra, true);
  // a safe cell protects
  const s = ludo.newGame([0, 2], 2);
  s.pos[0] = [8, 0, 0, 0];                      // moving to p=9 -> global 9 = a star cell
  s.pos[2] = [((9 - ludo.START[2] + 52) % 52) + 1, 0, 0, 0];
  assert.deepEqual(ludo.applyMove(s, 0, 0, 1).captured, []);
});
test("ludo: three sixes end the extra turns; a six or a capture gives another roll", () => {
  const g = ludo.newGame([0, 2], 2);
  g.pos[0] = [3, 10, 0, 0];
  assert.equal(ludo.applyMove(g, 0, 0, 6).extra, true);
  assert.equal(ludo.applyMove(g, 0, 0, 6).extra, true);
  assert.equal(ludo.applyMove(g, 0, 0, 6).extra, false);
  const h = ludo.newGame([0, 2], 2);
  h.pos[0] = [3, 0, 0, 0];
  assert.equal(ludo.applyMove(h, 0, 0, 2).extra, false);
});
test("ludo: bot-vs-bot games finish for 2 and 4 players with consistent state", () => {
  for (const colors of [[1, 3], [0, 1, 2, 3]]) {
    for (let seed = 1; seed <= 6; seed++) {
      const rnd = mulberry32(seed * 7);
      const g = ludo.newGame(colors, 3, rnd);
      let steps = 0;
      while (!g.winner && steps++ < 5000) {
        const color = g.colors[g.turn];
        const roll = ludo.rollDie(rnd);
        const idx = ludo.botMove(g, color, roll, ["easy", "medium", "hard"][seed % 3], rnd);
        let extra = false;
        if (idx >= 0) extra = ludo.applyMove(g, color, idx, roll).extra;
        // invariants
        const occupied = new Map();
        for (const c of g.colors) g.pos[c].forEach((p) => {
          assert.ok(p >= 0 && p <= 57);
          if (p >= 1 && p <= 51) {
            const gi = ludo.globalIndex(c, p);
            if (!ludo.SAFE.has(gi)) { assert.ok(!occupied.has(gi) || occupied.get(gi) === c, "two colours share an unsafe cell"); occupied.set(gi, c); }
          }
        });
        ludo.nextTurn(g, extra);
      }
      assert.ok(g.winner !== null, `game ${colors} seed ${seed} did not finish`);
      assert.ok(g.pos[g.winner].every((p) => p === 57));
    }
  }
});
test("ludo: medium bot prefers capturing and finishing over random moves", () => {
  const g = ludo.newGame([0, 2], 2);
  g.pos[0] = [56, 5, 0, 0];
  assert.equal(ludo.botMove(g, 0, 1, "hard", () => 0.1), 0);     // finish
  const h = ludo.newGame([0, 2], 2);
  h.pos[0] = [5, 20, 0, 0];
  const target = ludo.globalIndex(0, 8);
  h.pos[2] = [((target - ludo.START[2] + 52) % 52) + 1, 0, 0, 0];
  assert.equal(ludo.botMove(h, 0, 3, "medium", () => 0.1), 0);   // capture
});
