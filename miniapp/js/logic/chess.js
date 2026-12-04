// Chess: full legal rules + a small alpha-beta bot. Pure logic, no DOM.
//
// Squares are 0..63, sq = row*8 + col, row 0 = rank 8 (black's back rank), col 0 = file a. So e2 = 52, e4 = 36.
// Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; white positive, black negative.
// A state is plain JSON: { b:[64], turn:1|-1, cast:bits(1 WK,2 WQ,4 BK,8 BQ), ep:sq|-1, half, full, kw, kb, keys:[...] }.
// A move is JSON too: { from, to, promo? } with promo one of "q","r","b","n".
// apply() never mutates: it returns a new state (and throws on an illegal move).
export const WHITE = 1;
export const BLACK = -1;
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const VAL = [0, 100, 320, 330, 500, 900, 20000];
const PROMO = { q: 5, r: 4, b: 3, n: 2 };
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const sqName = (sq) => "abcdefgh"[sq & 7] + (8 - (sq >> 3));
export const parseSq = (s) => (8 - Number(s[1])) * 8 + "abcdefgh".indexOf(s[0]);

// ---- precomputed geometry
const KN = [], KG = [], RAYS = [];
const DIRS = [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [-1, -1], [1, 1], [1, -1]]; // 0-3 straight, 4-7 diagonal
for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3, c = sq & 7;
  KN[sq] = []; KG[sq] = []; RAYS[sq] = [];
  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) KN[sq].push(nr * 8 + nc);
  }
  DIRS.forEach(([dr, dc], d) => {
    const ray = [];
    for (let nr = r + dr, nc = c + dc; nr >= 0 && nr < 8 && nc >= 0 && nc < 8; nr += dr, nc += dc) ray.push(nr * 8 + nc);
    RAYS[sq][d] = ray;
    if (ray.length) KG[sq].push(ray[0]);
  });
}
const CAST_MASK = new Array(64).fill(15);
CAST_MASK[60] = ~3; CAST_MASK[63] = ~1; CAST_MASK[56] = ~2; CAST_MASK[4] = ~12; CAST_MASK[7] = ~4; CAST_MASK[0] = ~8;

function isAttacked(b, sq, by) {
  const r = sq >> 3, c = sq & 7;
  const pr = by === 1 ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (c > 0 && b[pr * 8 + c - 1] === by) return true;
    if (c < 7 && b[pr * 8 + c + 1] === by) return true;
  }
  for (const n of KN[sq]) if (b[n] === 2 * by) return true;
  for (const n of KG[sq]) if (b[n] === 6 * by) return true;
  for (let d = 0; d < 4; d++) for (const s of RAYS[sq][d]) { const v = b[s]; if (v) { if (v === 4 * by || v === 5 * by) return true; break; } }
  for (let d = 4; d < 8; d++) for (const s of RAYS[sq][d]) { const v = b[s]; if (v) { if (v === 3 * by || v === 5 * by) return true; break; } }
  return false;
}

// ---- state construction
function keyOf(s) { return s.b.join(",") + "|" + s.turn + "|" + s.cast + "|" + s.ep; }

export function fromFen(fen) {
  const [place, side = "w", cs = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
  const b = new Array(64).fill(0);
  let kw = -1, kb = -1;
  place.split("/").forEach((row, r) => {
    let c = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { c += Number(ch); continue; }
      const t = "pnbrqk".indexOf(ch.toLowerCase()) + 1, v = ch === ch.toUpperCase() ? t : -t;
      b[r * 8 + c] = v;
      if (v === 6) kw = r * 8 + c;
      if (v === -6) kb = r * 8 + c;
      c++;
    }
  });
  const s = {
    b, turn: side === "w" ? 1 : -1,
    cast: (cs.includes("K") ? 1 : 0) | (cs.includes("Q") ? 2 : 0) | (cs.includes("k") ? 4 : 0) | (cs.includes("q") ? 8 : 0),
    ep: ep === "-" ? -1 : parseSq(ep), half: Number(half), full: Number(full), kw, kb, keys: [],
  };
  s.keys = [keyOf(s)];
  return s;
}
export const newGame = () => fromFen(START);
export const pieceAt = (s, sq) => s.b[sq];

// ---- move generation
function pseudo(s, capsOnly = false) {
  const b = s.b, us = s.turn, out = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p || sgn(p) !== us) continue;
    const t = Math.abs(p);
    if (t === 1) {
      const r = sq >> 3, c = sq & 7, dr = us === 1 ? -1 : 1, nr = r + dr, last = us === 1 ? 0 : 7;
      const push = (to, victim) => {
        const sc = victim ? 100 + 10 * victim - 1 : 0;
        if (nr === last) for (const pr of "qrbn") out.push({ from: sq, to, promo: pr, score: sc + 80 + PROMO[pr] });
        else out.push({ from: sq, to, score: sc });
      };
      if (b[nr * 8 + c] === 0 && (!capsOnly || nr === last)) {
        push(nr * 8 + c, 0);
        if (!capsOnly && r === (us === 1 ? 6 : 1) && b[(nr + dr) * 8 + c] === 0) out.push({ from: sq, to: (nr + dr) * 8 + c, score: 0 });
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (nc < 0 || nc > 7) continue;
        const to = nr * 8 + nc, v = b[to];
        if (v && sgn(v) === -us) push(to, Math.abs(v));
        else if (v === 0 && to === s.ep) out.push({ from: sq, to, score: 100 + 10 - 1 });
      }
    } else if (t === 2 || t === 6) {
      for (const n of t === 2 ? KN[sq] : KG[sq]) {
        const v = b[n];
        if (v === 0) { if (!capsOnly) out.push({ from: sq, to: n, score: 0 }); }
        else if (sgn(v) === -us) out.push({ from: sq, to: n, score: 100 + 10 * Math.abs(v) - t });
      }
      if (t === 6 && !capsOnly) {
        if (us === 1 && sq === 60) {
          if (s.cast & 1 && b[61] === 0 && b[62] === 0 && b[63] === 4 && !isAttacked(b, 60, -1) && !isAttacked(b, 61, -1) && !isAttacked(b, 62, -1)) out.push({ from: 60, to: 62, score: 1 });
          if (s.cast & 2 && b[59] === 0 && b[58] === 0 && b[57] === 0 && b[56] === 4 && !isAttacked(b, 60, -1) && !isAttacked(b, 59, -1) && !isAttacked(b, 58, -1)) out.push({ from: 60, to: 58, score: 1 });
        } else if (us === -1 && sq === 4) {
          if (s.cast & 4 && b[5] === 0 && b[6] === 0 && b[7] === -4 && !isAttacked(b, 4, 1) && !isAttacked(b, 5, 1) && !isAttacked(b, 6, 1)) out.push({ from: 4, to: 6, score: 1 });
          if (s.cast & 8 && b[3] === 0 && b[2] === 0 && b[1] === 0 && b[0] === -4 && !isAttacked(b, 4, 1) && !isAttacked(b, 3, 1) && !isAttacked(b, 2, 1)) out.push({ from: 4, to: 2, score: 1 });
        }
      }
    } else {
      const from = t === 3 ? 4 : 0, to = t === 4 ? 4 : 8;
      for (let d = from; d < to; d++) for (const n of RAYS[sq][d]) {
        const v = b[n];
        if (v === 0) { if (!capsOnly) out.push({ from: sq, to: n, score: 0 }); continue; }
        if (sgn(v) === -us) out.push({ from: sq, to: n, score: 100 + 10 * Math.abs(v) - t });
        break;
      }
    }
  }
  return out;
}

// Board-only successor, used by search/perft (no repetition keys).
function step(s, m) {
  const b = s.b.slice(), p = b[m.from], us = sgn(p), t = Math.abs(p), cap = b[m.to];
  let epCap = false;
  if (t === 1 && m.to === s.ep && cap === 0 && (m.from & 7) !== (m.to & 7)) { b[m.to + (us === 1 ? 8 : -8)] = 0; epCap = true; }
  b[m.to] = p; b[m.from] = 0;
  const lastRow = us === 1 ? 0 : 7;
  if (t === 1 && (m.to >> 3) === lastRow) b[m.to] = us * (PROMO[m.promo] || 5);
  if (t === 6 && Math.abs(m.to - m.from) === 2) {
    if (m.to > m.from) { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = 0; } else { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = 0; }
  }
  return {
    b, turn: -s.turn, cast: s.cast & CAST_MASK[m.from] & CAST_MASK[m.to],
    ep: t === 1 && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) >> 1 : -1,
    half: t === 1 || cap || epCap ? 0 : s.half + 1, full: s.full + (us === -1 ? 1 : 0),
    kw: t === 6 && us === 1 ? m.to : s.kw, kb: t === 6 && us === -1 ? m.to : s.kb,
  };
}
const safe = (s, m) => { const n = step(s, m); return !isAttacked(n.b, s.turn === 1 ? n.kw : n.kb, -s.turn); };
const legal = (s, capsOnly = false) => pseudo(s, capsOnly).filter((m) => safe(s, m));
const strip = (m) => (m.promo ? { from: m.from, to: m.to, promo: m.promo } : { from: m.from, to: m.to });

export function legalMoves(s, from) {
  return legal(s).filter((m) => from === undefined || m.from === from).map(strip);
}
export function isLegal(s, m) {
  return legal(s).some((x) => x.from === m.from && x.to === m.to && (x.promo || "") === (needsPromo(s, m) ? m.promo || "q" : ""));
}
export const needsPromo = (s, m) => Math.abs(s.b[m.from]) === 1 && (m.to >> 3) === (s.turn === 1 ? 0 : 7);

// Applies a legal move and returns the new state (keeps the repetition history). Throws if the move is illegal.
export function apply(s, m) {
  const mv = needsPromo(s, m) ? { ...m, promo: m.promo || "q" } : { from: m.from, to: m.to };
  if (!isLegal(s, mv)) throw new Error("illegal move");
  const n = step(s, mv);
  n.keys = s.keys.concat(keyOf(n));
  return n;
}

export function inCheck(s) { return isAttacked(s.b, s.turn === 1 ? s.kw : s.kb, -s.turn); }

function insufficient(b) {
  const minors = [];
  for (let sq = 0; sq < 64; sq++) {
    const t = Math.abs(b[sq]);
    if (t === 1 || t === 4 || t === 5) return false;
    if (t === 2 || t === 3) minors.push({ t, sq, col: sgn(b[sq]) });
  }
  if (minors.length <= 1) return true;
  if (minors.every((m) => m.t === 3)) { const sh = (m) => ((m.sq >> 3) + (m.sq & 7)) & 1; return minors.every((m) => sh(m) === sh(minors[0])); }
  return false;
}

// -> { over, result: "white"|"black"|"draw"|null, reason, check }
export function status(s) {
  const check = inCheck(s);
  if (!legal(s).length) {
    return check ? { over: true, result: s.turn === 1 ? "black" : "white", reason: "checkmate", check }
      : { over: true, result: "draw", reason: "stalemate", check };
  }
  if (insufficient(s.b)) return { over: true, result: "draw", reason: "insufficient", check };
  if (s.half >= 100) return { over: true, result: "draw", reason: "fifty", check };
  const k = s.keys && s.keys[s.keys.length - 1];
  if (k && s.keys.filter((x) => x === k).length >= 3) return { over: true, result: "draw", reason: "repetition", check };
  return { over: false, result: null, reason: "", check };
}

// Material on the board per side (pawns=1 ... queen=9) for the captured-pieces display.
export function material(s) {
  const w = [0, 1, 3, 3, 5, 9, 0];
  let white = 0, black = 0;
  for (const v of s.b) if (v > 0) white += w[v]; else if (v < 0) black += w[-v];
  return { white, black };
}

export function perft(s, depth) {
  if (depth === 0) return 1;
  const ms = legal(s);
  if (depth === 1) return ms.length;
  let n = 0;
  for (const m of ms) n += perft(step(s, m), depth - 1);
  return n;
}

// ---------------------------------------------------------------- bot
const T = {
  1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};
const KEND = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
const MATE = 30000;

// static score from the side-to-move's point of view
function evaluate(s) {
  const b = s.b;
  let white = 0, black = 0, nonPawn = 0;
  for (let sq = 0; sq < 64; sq++) { const t = Math.abs(b[sq]); if (t > 1 && t < 6) nonPawn += VAL[t]; }
  const end = nonPawn <= 2400;
  for (let sq = 0; sq < 64; sq++) {
    const v = b[sq];
    if (!v) continue;
    const t = Math.abs(v), tab = t === 6 && end ? KEND : T[t];
    if (v > 0) white += VAL[t] + tab[sq]; else black += VAL[t] + tab[((7 - (sq >> 3)) << 3) + (sq & 7)];
  }
  return (s.turn === 1 ? 1 : -1) * (white - black);
}

class Timeout extends Error {}

function search(ctx, s, depth, alpha, beta, ply) {
  if ((++ctx.nodes & 1023) === 0 && ctx.deadline && Date.now() > ctx.deadline) throw new Timeout();
  const us = s.turn, check = isAttacked(s.b, us === 1 ? s.kw : s.kb, -us);
  if (check && ply < 24) depth++;
  if (depth <= 0) return ctx.qs ? quiesce(ctx, s, alpha, beta, 0) : evaluate(s);
  const moves = pseudo(s).sort((x, y) => y.score - x.score);
  let best = -Infinity, any = false;
  for (const m of moves) {
    const n = step(s, m);
    if (isAttacked(n.b, us === 1 ? n.kw : n.kb, -us)) continue;
    any = true;
    const v = -search(ctx, n, depth - 1, -beta, -alpha, ply + 1);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  if (!any) return check ? -MATE + ply : 0;
  return best;
}

function quiesce(ctx, s, alpha, beta, q) {
  if ((++ctx.nodes & 1023) === 0 && ctx.deadline && Date.now() > ctx.deadline) throw new Timeout();
  const stand = evaluate(s);
  if (q >= 6 || stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const us = s.turn;
  for (const m of pseudo(s, true).sort((x, y) => y.score - x.score)) {
    const n = step(s, m);
    if (isAttacked(n.b, us === 1 ? n.kw : n.kb, -us)) continue;
    const v = -quiesce(ctx, n, -beta, -alpha, q + 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

const LEVELS = { easy: { depth: 1, qs: false, blunder: 0.3, ms: 0 }, medium: { depth: 3, qs: true, blunder: 0, ms: 700 }, hard: { depth: 7, qs: true, blunder: 0, ms: 900 } };

// Picks a legal move. opts: { timeMs, maxDepth } override the level (used by tests to keep games fast).
export function botMove(s, level = "medium", rnd = Math.random, opts = {}) {
  const cfg = LEVELS[level] || LEVELS.medium;
  const moves = legal(s);
  if (!moves.length) return null;
  if (moves.length === 1) return strip(moves[0]);
  if (cfg.blunder && rnd() < cfg.blunder) return strip(moves[Math.floor(rnd() * moves.length)]);
  // tiny opening variety so games don't all start alike
  if (s.full === 1 && level !== "easy") {
    const book = s.turn === 1 ? ["e2e4", "d2d4", "g1f3", "c2c4"] : ["g8f6", "e7e6", "c7c6", "b8c6"];
    const pool = moves.filter((m) => book.includes(sqName(m.from) + sqName(m.to)));
    if (pool.length) return strip(pool[Math.floor(rnd() * pool.length)]);
  }
  const maxDepth = opts.maxDepth || cfg.depth, ms = opts.timeMs ?? cfg.ms;
  const ctx = { nodes: 0, qs: cfg.qs, deadline: ms ? Date.now() + ms : 0 };
  let order = moves.slice().sort((x, y) => y.score - x.score), bestMove = order[0];
  // a move that would complete a threefold repetition scores as a draw
  const repeats = (m) => { const n = step(s, m); n.keys = s.keys; const k = keyOf(n); return s.keys.filter((x) => x === k).length >= 2; };
  for (let d = 1; d <= maxDepth; d++) {
    let alpha = -Infinity, iterBest = null, iterScore = -Infinity;
    try {
      for (const m of order) {
        const n = step(s, m);
        let v = repeats(m) ? 0 : -search(ctx, n, d - 1, -Infinity, -alpha, 1);
        if (v > iterScore) { iterScore = v; iterBest = m; }
        if (v > alpha) alpha = v;
      }
    } catch (e) { if (e instanceof Timeout) break; throw e; }
    bestMove = iterBest;
    order = [iterBest, ...order.filter((m) => m !== iterBest)];
    if (iterScore > MATE - 50) break;
  }
  return strip(bestMove);
}
