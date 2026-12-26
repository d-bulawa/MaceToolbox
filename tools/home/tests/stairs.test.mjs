import { test } from "node:test";
import assert from "node:assert/strict";
import { turnedStairs, straightStairs } from "../js/model/stairs.js";
import { normalizeHouse } from "../js/model/house.js";

const area = (p) => Math.abs(p.reduce((a, [x, z], i) => { const q = p[(i + 1) % p.length]; return a + x * q[1] - q[0] * z; }, 0)) / 2;

test("a turned stair: the steps fill the flight, the first line is the entry, the last one straight", () => {
  for (const turn of [-1, 1]) for (const d of [3.4, 2.4, 1.4]) {
    const w = 1, s = turnedStairs({ w, d, h: 2.8, turn });
    assert.equal(s.treads.length, s.n);
    assert.ok(Math.abs(s.n * s.rise - 2.8) < 1e-9);
    // entry line from the inner corner to the front, on the side of the turn
    assert.ok(Math.hypot(s.lines[0].inner[0] - turn * w / 2, s.lines[0].inner[1] - (d / 2 - w)) < 1e-9);
    assert.ok(Math.hypot(s.lines[0].outer[0] - turn * w / 2, s.lines[0].outer[1] - d / 2) < 1e-9);
    const top = s.lines[s.n];
    assert.ok(Math.abs(top.inner[1] + d / 2) < 1e-9 && Math.abs(top.outer[1] + d / 2) < 1e-9, "the last line lies at the top end");
    // plain steps (no nosing) cover w × d exactly: no overlap, no gap
    const plain = s.lines.slice(1).map((b, k) => {
      const a = s.lines[k], corner = s.side.outer.find((p) => p[2] > k && p[2] < k + 1);
      return area([a.inner, a.outer, ...(corner ? [corner] : []), b.outer, b.inner]);
    });
    assert.ok(Math.abs(plain.reduce((x, y) => x + y, 0) - w * d) < 1e-6, `area for d ${d}`);
    // inner ends only move forward
    for (let k = 1; k <= s.n; k++) assert.ok(s.lines[k].inner[1] < s.lines[k - 1].inner[1] + 1e-9);
  }
});

test("turn, riser and railColor survive normalizing, only on stairs", () => {
  const f = normalizeHouse({ floors: [{ id: "a", walls: [], furniture: [
    { kind: "stairs", at: [0, 0], turn: -1, riser: true, railColor: "#1F1F22" }, { kind: "stairs", at: [0, 0], turn: 3, riser: true }, { kind: "box", at: [0, 0], turn: 1, riser: true }] }] }).floors[0].furniture;
  assert.deepEqual([f[0].turn, f[0].riser, f[0].railColor], [-1, true, "#1f1f22"]);
  assert.deepEqual([f[1].turn, f[1].riser], [undefined, true], "a straight stair may have closed steps");
  assert.deepEqual([f[2].turn, f[2].riser], [undefined, undefined]);
});

test("a straight stair in the same shape: even steps, the handrail side is the inner edge", () => {
  for (const [rail, x] of [[-1, -0.5], [1, 0.5], [undefined, -0.5]]) {
    const s = straightStairs({ w: 1, d: 3, h: 2.5, rail });
    assert.equal(s.treads.length, 13);
    assert.ok(s.side.inner.every((p) => p[0] === x) && s.side.outer.every((p) => p[0] === -x));
    assert.ok(Math.abs(s.lines[0].inner[1] - 1.5) < 1e-9 && Math.abs(s.lines[13].inner[1] + 1.5) < 1e-9);
  }
});
