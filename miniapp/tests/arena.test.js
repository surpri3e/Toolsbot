import test from "node:test";
import assert from "node:assert/strict";
import { CARDS, IDS, STARTER, upNeed, upCoins, MAXLV, levelOf, xpFor, DICT, CHESTS } from "../js/games/arena/data.js";

test("24 original cards in 4 groups with complete data", () => {
  assert.equal(IDS.length, 24);
  const g = {}; for (const id of IDS) { const c = CARDS[id]; g[c.g] = (g[c.g] || 0) + 1; assert.ok(c.fa && c.en && c.cost >= 1 && c.cost <= 6 && c.r, id); if (c.g !== "spell") assert.ok(c.hp > 0, id); else assert.ok(c.dmg > 0 && c.radius > 0, id); }
  assert.deepEqual(g, { ground: 11, air: 5, spell: 4, building: 4 });
  assert.equal(new Set(IDS.map((i) => CARDS[i].fa)).size, 24);
});
test("starter deck is 8 valid cards", () => { assert.equal(STARTER.length, 8); STARTER.forEach((i) => assert.ok(CARDS[i])); });
test("upgrade tables cover every level", () => { for (let l = 1; l < MAXLV; l++) { assert.ok(upNeed(l) > 0 && upCoins(l) > 0); } assert.equal(upNeed(MAXLV), 0); });
test("player levels grow monotonically", () => { assert.equal(levelOf(0), 1); assert.equal(levelOf(xpFor(5)), 5); assert.ok(xpFor(6) > xpFor(5)); });
test("fa and en dictionaries have the same keys", () => { assert.deepEqual(Object.keys(DICT.fa).sort(), Object.keys(DICT.en).sort()); });
test("chests get better with tier", () => { const k = Object.keys(CHESTS); for (let i = 1; i < k.length; i++) { assert.ok(CHESTS[k[i]].time > CHESTS[k[i - 1]].time && CHESTS[k[i]].cards[1] > CHESTS[k[i - 1]].cards[1]); } });
