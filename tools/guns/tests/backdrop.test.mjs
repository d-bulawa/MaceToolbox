import test from "node:test";
import assert from "node:assert/strict";
import { backdropOf } from "../js/model/backdrop.js";

const picture = (width, height, at) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { data, width, height };
};

test("flat background with noise, the item touching the edge", () => {
  const p = picture(60, 40, (x, y) => (y > 15 && y < 24 ? [30, 30, 30, 255] : [250 + (x % 5), 252, 250 + (y % 4), 255]));
  const c = backdropOf(p);
  assert.ok(c && c.every((v) => v >= 250), String(c));
});

test("any flat colour counts, not only white", () => {
  assert.deepEqual(backdropOf(picture(20, 20, () => [40, 90, 60, 255])), [40, 90, 60]);
});

test("no fill for a cut-out or a busy background", () => {
  assert.equal(backdropOf(picture(20, 20, () => [0, 0, 0, 0])), null);
  assert.equal(backdropOf(picture(40, 40, (x, y) => [x * 6, y * 6, (x * y) % 255, 255])), null);
});
