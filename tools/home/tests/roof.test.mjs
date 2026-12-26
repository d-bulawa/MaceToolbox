import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeHouse, floorVisibility, outerWalls, wallReach, ceilingAt, firstFloor, under } from "../js/model/house.js";
import { roofBodies, roofTop, carriesRoof, roofFacets, clipHalf, outline } from "../js/model/roof.js";
import { SAMPLE_HOUSE } from "../js/model/sample-house.js";
import { area } from "../js/model/geometry.js";

// an invented 8 × 6 m house: cellar, ground floor (facade) with an annex in the east, attic under a gable roof
const box = (p, x0, y0, x1, y1, t = 0.3) => [["n", [x0, y0], [x1, y0]], ["e", [x1, y0], [x1, y1]], ["s", [x1, y1], [x0, y1]], ["w", [x0, y1], [x0, y0]]].map(([id, a, b]) => ({ id: p + id, a, b, thickness: t }));
const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const HOUSE = normalizeHouse({ floors: [
  { id: "kg", elevation: -2.2, height: 2.2, wallHeight: 2, walls: box("k", 0, 0, 8, 6), rooms: [{ id: "c", polygon: R(0.2, 0.2, 7.8, 5.8) }] },
  { id: "eg", elevation: 0, height: 2.8, wallHeight: 2.5, facade: true, walls: [...box("g", 0, 0, 11, 6), { id: "gi", a: [8, 0], b: [8, 6], thickness: 0.2 }],
    rooms: [{ id: "l", polygon: R(0.2, 0.2, 7.9, 5.8) }, { id: "a", polygon: R(8.1, 0.2, 10.8, 5.8) }] },
  { id: "dg", elevation: 2.8, height: 2.6, wallHeight: 2.4, walls: box("d", 0, 0, 8, 6), rooms: [{ id: "b", polygon: R(0.2, 0.2, 7.8, 5.8) }],
    slopes: [{ a: [0, 5.8], b: [7.8, 5.8], knee: 0.8, pitch: 45 }, { a: [7.8, 0], b: [7.8, 5.8], knee: 1.2, pitch: 45 }],
    roof: { kind: "gable", axis: "x", box: [0, 0, 8, 6], eave: 1, rise: 3, overhang: 0.4, verge: 0.1, parts: [
      { kind: "dormer", side: "s", box: [2, 4, 4, 6], eave: 5.5, overhang: 0.1 }, { kind: "lean", sides: "se", pitch: 20, box: [8, 0, 11, 6], eave: 2.6 }] } },
] });
const [kg, eg, dg] = HOUSE.floors;

test("cellar: hidden unless chosen; a facade floor stays solid below the chosen one; first floor above ground", () => {
  assert.deepEqual(Object.fromEntries(floorVisibility(HOUSE, "all")), { kg: "hidden", eg: "solid", dg: "solid" });
  assert.deepEqual(Object.fromEntries(floorVisibility(HOUSE, "dg")), { kg: "hidden", eg: "solid", dg: "solid" });
  assert.deepEqual(Object.fromEntries(floorVisibility(HOUSE, "kg")), { kg: "solid", eg: "hidden", dg: "hidden" });
  assert.equal(firstFloor(HOUSE).id, "eg");
});

test("outer walls, their closed outline and what stands under the storey above", () => {
  const o = outerWalls(eg);
  assert.deepEqual([...o.keys()].map((w) => w.id).sort(), ["ge", "gn", "gs", "gw"]);
  assert.deepEqual(o.get(eg.walls[0]).map(Math.round), [0, -1]);
  assert.equal(outline(eg).length, 4, "an inner wall does not break the outline");
  assert.ok(under(dg, [3, 0], [0, -1]));
  assert.ok(!under(dg, [10, 0], [0, -1]), "the annex has no storey above");
});

test("walls close flush at corners, end free without sticking out", () => {
  const f = normalizeHouse({ floors: [{ walls: [{ id: "a", a: [0, 0], b: [4, 0], thickness: 0.4 }, { id: "b", a: [4, 0], b: [4, 3], thickness: 0.2 }, { id: "t", a: [2, 0], b: [2, 2], thickness: 0.6 }, { id: "c", a: [0, 0], b: [-2, 0], thickness: 0.4 }] }] }).floors[0];
  const [a, b, t] = f.walls;
  assert.ok(Math.abs(wallReach(f, a, "b") - 0.1) < 1e-9, "half of the wall it meets, not of its own");
  assert.ok(Math.abs(wallReach(f, b, "a") - 0.2) < 1e-9);
  assert.equal(wallReach(f, a, "a"), 0, "goes on in a line");
  assert.equal(wallReach(f, t, "a"), 0, "ends inside another wall");
  assert.equal(wallReach(f, t, "b"), 0, "free end");
});

test("two slopes that meet in a corner keep the corner low", () => {
  assert.ok(ceilingAt(dg, 8.1, 6.1) <= 1.2);
  assert.equal(ceilingAt(dg, -0.3, 5), 2.4, "a slope that ends alone does not go on");
});

test("roof: gable surface, overhang below the eave, dormer opens the main roof, wing leans on", () => {
  const b = roofBodies(dg), at = (x, y) => Math.round(roofTop(b, x, y) * 100) / 100;
  assert.equal(at(1, 3), 6.8);
  assert.equal(at(1, 0), 3.8);
  assert.equal(at(1, -0.3), 3.5, "the overhang goes on down the slope");
  assert.equal(at(3, 5.5), 5.5, "dormer");
  assert.equal(at(3, 4.05), 5.75, "above the dormer the main roof is higher");
  assert.equal(at(11, 3), 2.6);
  assert.equal(roofTop(b, 20, 3), null);
  const facets = roofFacets(b), main = facets.filter((f) => f.b === -1);
  const seen = main.reduce((s, f) => s + area(f.poly), 0);
  // south slope 8.2 × 3.4 m minus the dormer's 2 × (6 − 4.3) m
  assert.ok(Math.abs(seen - (8.2 * 3.4 - 2 * 1.7)) < 0.02, `south slope ${seen}`);
});

test("clipHalf cuts a convex polygon; the sample house's roof still covers its walls", () => {
  assert.equal(area(clipHalf(R(0, 0, 4, 2), [1, 0, -1])), 6);
  assert.equal(clipHalf(R(0, 0, 4, 2), [1, 0, -9]), null);
  const h = normalizeHouse(SAMPLE_HOUSE), at = h.floors[2];
  for (const w of at.walls) for (const p of [w.a, w.b]) assert.ok(roofTop(roofBodies(at), ...p) > at.elevation);
});

test("a wall under a mere overhang does not carry the roof", () => {
  const b = roofBodies(HOUSE.floors.find((f) => f.id === "dg"));
  assert.ok(roofTop(b, 4, 6.3) != null, "the overhang covers this point");
  assert.equal(carriesRoof(b, 4, 6.3), false);
  assert.equal(carriesRoof(b, 4, 6), true);
});

test("a wall split along its line has no reach at the joint, also where an inner wall meets it", () => {
  const walls = [{ id: "a", a: [0, 0], b: [4, 0], thickness: 0.3 }, { id: "b", a: [4, 0], b: [8, 0], thickness: 0.3 }, { id: "i", a: [3.9, 0], b: [3.9, 5], thickness: 0.3 }, { id: "e", a: [8, 0], b: [8, 5], thickness: 0.3 }];
  const [a, b] = walls;
  assert.equal(wallReach({ walls }, a, "b"), 0);
  assert.equal(wallReach({ walls }, b, "a"), 0);
  assert.ok(wallReach({ walls }, b, "b") > 0.1, "the real corner still closes");
});
