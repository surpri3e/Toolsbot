import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { splitMp3 } from "../js/pod.js";
import { existsSync } from "node:fs";
const P = process.env.POD_MP3 || "/tmp/claude-0/-home-claude/6472e3c7-6b66-5b32-a2ca-6dbd92674121/scratchpad/t.mp3";
test("split mp3 into 30s parts", { skip: !existsSync(P) }, async () => {
  const buf = readFileSync(process.env.POD_MP3 || "/tmp/claude-0/-home-claude/6472e3c7-6b66-5b32-a2ca-6dbd92674121/scratchpad/t.mp3");
  const blob = new Blob([buf]);
  const r = await splitMp3(blob, 30);
  assert.ok(r.total > 120 && r.total < 130);
  assert.equal(r.parts.length, 5);
  assert.equal(r.parts[0].a, 0); assert.equal(r.parts.at(-1).b, buf.length);
  for (let i = 1; i < r.parts.length; i++) assert.equal(r.parts[i].a, r.parts[i - 1].b);
  assert.ok(r.parts.at(-1).dur < 30);
  assert.ok(Math.abs(r.parts[0].dur - 30) < 0.1);
  await assert.rejects(() => splitMp3(new Blob([Buffer.alloc(5000)]), 30));
});
