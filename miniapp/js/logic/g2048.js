// 2048 on a 4x4 grid. Cells hold {id, v} tiles so the view can animate each tile from its old to its new place.
export const N = 4;
let nextId = 1;
export const newTile = (v) => ({ id: nextId++, v });
export const emptyGrid = () => Array.from({ length: N }, () => Array(N).fill(null));
export function addRandom(g, rnd = Math.random) {
  const free = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!g[r][c]) free.push([r, c]);
  if (!free.length) return null;
  const [r, c] = free[Math.floor(rnd() * free.length)];
  g[r][c] = newTile(rnd() < 0.9 ? 2 : 4);
  return { r, c, tile: g[r][c] };
}
// dir: 0 left, 1 up, 2 right, 3 down. Returns {grid, moved, gained, moves:[{id, r, c, mergedInto}], merged:[{r,c,tile}]}
export function slide(g, dir) {
  const out = emptyGrid(), moves = [], merged = [];
  let gained = 0, moved = false;
  const at = (i, j) => (dir === 0 ? [i, j] : dir === 2 ? [i, N - 1 - j] : dir === 1 ? [j, i] : [N - 1 - j, i]);
  for (let i = 0; i < N; i++) {
    const line = [];
    for (let j = 0; j < N; j++) { const [r, c] = at(i, j); if (g[r][c]) line.push({ t: g[r][c], r, c }); }
    let w = 0;
    for (let k = 0; k < line.length; k++) {
      const [tr, tc] = at(i, w), cur = line[k];
      const next = line[k + 1];
      if (next && next.t.v === cur.t.v) {
        const nt = newTile(cur.t.v * 2);
        out[tr][tc] = nt; gained += nt.v;
        moves.push({ id: cur.t.id, r: tr, c: tc, into: nt.id }, { id: next.t.id, r: tr, c: tc, into: nt.id });
        merged.push({ r: tr, c: tc, tile: nt });
        if (cur.r !== tr || cur.c !== tc || next.r !== tr || next.c !== tc) moved = true;
        k++;
      } else {
        out[tr][tc] = cur.t; moves.push({ id: cur.t.id, r: tr, c: tc });
        if (cur.r !== tr || cur.c !== tc) moved = true;
      }
      w++;
    }
  }
  return { grid: out, moved, gained, moves, merged };
}
export const canMove = (g) => [0, 1, 2, 3].some((d) => slide(g, d).moved);
export const maxTile = (g) => Math.max(0, ...g.flat().map((t) => (t ? t.v : 0)));
