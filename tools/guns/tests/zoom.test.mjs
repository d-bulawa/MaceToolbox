import test from "node:test";
import assert from "node:assert/strict";
import { zoomAt, panBy, viewBoxOf, pickHit, ZOOM_MAX } from "../js/model/zoom.js";

const full = { k: 1, x: 0, y: 0 };

test("zoom keeps the point under the pointer in place", () => {
  const at = { x: 40, y: -30 }, v = zoomAt(full, 4, at, 100);
  const rel = (w) => [(at.x - w.x) * w.k, (at.y - w.y) * w.k];
  assert.equal(v.k, 4);
  rel(v).forEach((q, i) => assert.ok(Math.abs(q - rel(full)[i]) < 1e-9));
});

test("zoom and pan stay inside the target", () => {
  assert.deepEqual(zoomAt(full, 0.2, { x: 90, y: 0 }, 100), full);
  assert.equal(zoomAt(full, 999, null, 100).k, ZOOM_MAX);
  assert.deepEqual(panBy({ k: 2, x: 0, y: 0 }, 500, -500, 100), { k: 2, x: 50, y: -50 });
  assert.deepEqual(panBy(full, 10, 10, 100), full);
  assert.equal(viewBoxOf({ k: 2, x: 50, y: -50 }, 100), "0 -100 100 100");
});

test("pick: nearest within reach, the selected one first when the finger is on it", () => {
  const hits = [{ x: 0, y: 0 }, { x: 5, y: 0 }];
  assert.equal(pickHit(hits, { x: 4, y: 0 }, 4.5), 1);
  assert.equal(pickHit(hits, { x: 2, y: 0 }, 9, 1), 1);
  assert.equal(pickHit(hits, { x: 0, y: 6 }, 4.5), -1);
});
