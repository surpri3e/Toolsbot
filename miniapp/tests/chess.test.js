import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../js/logic/chess.js";
import { mulberry32 } from "../js/logic/rng.js";

const mv = (s, uci) => C.apply(s, { from: C.parseSq(uci.slice(0, 2)), to: C.parseSq(uci.slice(2, 4)), promo: uci[4] });
const play = (s, line) => line.split(" ").reduce(mv, s);

test("chess: perft from the start position", () => {
  const s = C.newGame();
  assert.equal(C.perft(s, 1), 20);
  assert.equal(C.perft(s, 2), 400);
  assert.equal(C.perft(s, 3), 8902);
});
test("chess: perft on tricky positions (castling, pins, en passant, promotion)", () => {
  const cases = [
    ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
    ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812]],
    ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
    ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486]],
  ];
  for (const [fen, counts] of cases) counts.forEach((n, i) => assert.equal(C.perft(C.fromFen(fen), i + 1), n, `${fen} depth ${i + 1}`));
});
test("chess: fool's mate is checkmate, stalemate is a draw", () => {
  const mate = play(C.newGame(), "f2f3 e7e5 g2g4 d8h4");
  assert.deepEqual([C.status(mate).result, C.status(mate).reason, C.status(mate).check], ["black", "checkmate", true]);
  const st = C.status(C.fromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"));
  assert.deepEqual([st.over, st.result, st.reason], [true, "draw", "stalemate"]);
  assert.equal(C.status(C.newGame()).over, false);
});
test("chess: castling needs rights, empty path and no attacked squares", () => {
  const ok = C.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const tos = C.legalMoves(ok, 60).map((m) => m.to);
  assert.ok(tos.includes(62) && tos.includes(58));
  const after = mv(ok, "e1g1");
  assert.equal(after.b[61], 4); assert.equal(after.b[62], 6); assert.equal(after.b[63], 0);
  assert.equal(after.cast & 3, 0);                                        // white lost both rights
  assert.ok(!C.legalMoves(C.fromFen("r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1"), 60).some((m) => m.to === 62)); // f1 attacked
  assert.ok(!C.legalMoves(C.fromFen("r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1"), 60).some((m) => Math.abs(m.to - 60) === 2)); // in check
  assert.ok(!C.legalMoves(C.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1"), 60).some((m) => Math.abs(m.to - 60) === 2));
  const rookMoved = play(C.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"), "h1h2 a8a7");
  assert.equal(rookMoved.cast, 2 | 4);
  assert.ok(C.legalMoves(C.fromFen("r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1"), 60).every((m) => m.to !== 62));
});
test("chess: en passant works only immediately", () => {
  let s = play(C.newGame(), "e2e4 a7a6 e4e5 d7d5");
  assert.equal(s.ep, C.parseSq("d6"));
  const ep = mv(s, "e5d6");
  assert.equal(ep.b[C.parseSq("d5")], 0);
  assert.equal(ep.b[C.parseSq("d6")], 1);
  const late = play(s, "h2h3 h7h6");
  assert.ok(!C.legalMoves(late, C.parseSq("e5")).some((m) => m.to === C.parseSq("d6")));
});
test("chess: promotion offers four pieces and defaults to a queen", () => {
  const s = C.fromFen("8/P6k/8/8/8/8/8/K7 w - - 0 1");
  assert.deepEqual(C.legalMoves(s, 8).map((m) => m.promo).sort(), ["b", "n", "q", "r"]);
  assert.equal(mv(s, "a7a8n").b[0], 2);
  assert.equal(C.apply(s, { from: 8, to: 0 }).b[0], 5);
  const bl = C.fromFen("k7/8/8/8/8/8/p7/7K b - - 0 1");
  assert.equal(mv(bl, "a2a1r").b[56], -4);
  assert.throws(() => C.apply(C.newGame(), { from: 52, to: 28 }));
});
test("chess: draws by insufficient material, 50 moves and repetition", () => {
  assert.equal(C.status(C.fromFen("8/8/4k3/8/8/3K4/8/8 w - - 0 1")).reason, "insufficient");
  assert.equal(C.status(C.fromFen("8/8/4k3/8/8/3KN3/8/8 w - - 0 1")).reason, "insufficient");
  assert.equal(C.status(C.fromFen("8/8/4k3/8/8/3KP3/8/8 w - - 0 1")).over, false);
  assert.equal(C.status(C.fromFen("4k3/8/8/8/8/8/4R3/4K3 w - - 100 80")).reason, "fifty");
  const s = play(C.newGame(), "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
  assert.equal(C.status(s).reason, "repetition");
});
test("chess: check detection and pinned pieces", () => {
  assert.equal(C.status(C.fromFen("4k3/8/8/8/8/8/r7/4K3 w - - 0 1")).check, false);
  assert.equal(C.status(C.fromFen("4k3/8/8/8/8/8/4r3/4K3 w - - 0 1")).check, true);
  const pinned = C.fromFen("4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1");
  assert.equal(C.legalMoves(pinned, C.parseSq("e2")).length, 0);
});
test("chess: bot only plays legal moves and finishes a game against random play", () => {
  const rnd = mulberry32(4);
  for (const level of ["easy", "medium", "hard"]) {
    let s = C.newGame(), plies = 0;
    while (!C.status(s).over && plies < 200) {
      const legal = C.legalMoves(s);
      const m = s.turn === 1 ? C.botMove(s, level, rnd, { timeMs: 40, maxDepth: 3 }) : legal[Math.floor(rnd() * legal.length)];
      assert.ok(legal.some((x) => x.from === m.from && x.to === m.to && x.promo === m.promo), `illegal bot move at ply ${plies}`);
      s = C.apply(s, m); plies++;
    }
    assert.ok(C.status(s).over || plies === 200);
    if (C.status(s).over) assert.notEqual(C.status(s).result, "black", `${level} bot lost to random mover`);
  }
});
test("chess: the bot finds mate in one and takes a free queen", () => {
  const mate = C.fromFen("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1");
  const m = C.botMove(mate, "hard", mulberry32(1), { timeMs: 200, maxDepth: 3 });
  assert.equal(C.status(C.apply(mate, m)).reason, "checkmate");
  const free = C.fromFen("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1");
  const f = C.botMove(free, "medium", mulberry32(1), { timeMs: 200 });
  assert.deepEqual([f.from, f.to], [C.parseSq("d1"), C.parseSq("d5")]);
});
test("chess: hard beats easy", () => {
  const rnd = mulberry32(11);
  let points = 0;
  for (const hardIs of [1, -1]) {
    let s = C.newGame(), plies = 0;
    while (!C.status(s).over && plies < 160) {
      const m = C.botMove(s, s.turn === hardIs ? "hard" : "easy", rnd, { timeMs: 50, maxDepth: 4 });
      s = C.apply(s, m); plies++;
    }
    const st = C.status(s), mat = C.material(s);
    const diff = (hardIs === 1 ? 1 : -1) * (mat.white - mat.black);
    if (st.over) points += st.result === "draw" ? 0.5 : (st.result === "white") === (hardIs === 1) ? 1 : 0;
    else points += diff >= 3 ? 1 : diff <= -3 ? 0 : 0.5;
  }
  assert.ok(points >= 1.5, `hard scored ${points}/2`);
});
test("chess: hard bot answers within its time budget", () => {
  const s = play(C.newGame(), "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6");
  const t0 = Date.now();
  C.botMove(s, "hard", mulberry32(2));
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0}ms`);
});
