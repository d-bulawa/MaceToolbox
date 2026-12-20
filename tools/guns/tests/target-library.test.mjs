// Target library helpers: BDS codes, scoring kind, sizes, sorting and filters over the real target files, and
// the link to disciplines/bds.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bdsCode, family, scoringKind, sizes, sortTypes, filterTypes, disciplinesFor, distanceKey, targetsOfType } from "../js/model/target-library.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const types = read("../targets/index.json").types.map((id) => read(`../targets/${id}.json`));
const byId = Object.fromEntries(types.map((x) => [x.id, x]));
const disc = read("../disciplines/bds.json");

test("BDS codes, family and scoring kind", () => {
  assert.equal(bdsCode(byId["bds-25m-precision"]), "Z 9");
  assert.equal(bdsCode(byId["issf-50m-rifle"]), "Z 3");
  assert.equal(bdsCode(byId["issf-25m-rapid-fire"]), "");
  assert.equal(family(byId["issf-50m-rifle"]), "issf");
  assert.equal(scoringKind(byId["bds-z1-100m"]), "rings");
  assert.equal(scoringKind(byId["bds-z10-speed"]), "zones");
  assert.equal(scoringKind(byId["bds-z12-plate-200"]), "hit");
});

test("sizes and sorting", () => {
  const z = sizes(byId["issf-25m-precision"]);
  assert.equal(z.best, 50); assert.equal(z.bestValue, 10); assert.equal(z.outer, 500);
  const sorted = sortTypes(types);
  assert.equal(bdsCode(sorted[0]), "Z 1");
  assert.equal(sorted.length, types.length);
  const codes = sorted.map(bdsCode).filter(Boolean).map((c) => Number(c.slice(2)));
  assert.deepEqual(codes, [...codes].sort((a, b) => a - b));
});

test("filters", () => {
  assert.ok(filterTypes(types, { fam: "issf" }).every((x) => x.id.startsWith("issf-")));
  assert.deepEqual(filterTypes(types, { q: "z 20" }).map((x) => x.id), ["bds-z20-25m-interval"]);
  assert.ok(filterTypes(types, { dist: "25" }).every((x) => distanceKey(x) === "25"));
  assert.equal(distanceKey(byId["bds-z11-western"]), "other");
  for (const x of types) assert.ok(["10", "25", "50", "100", "300", "other"].includes(distanceKey(x)), x.id);
});

test("disciplines and own targets per type", () => {
  const z9 = disciplinesFor(disc, "bds-25m-precision");
  assert.ok(z9.length > 10);
  assert.ok(z9.every((d) => d.targets.some((t) => t.type === "bds-25m-precision")));
  assert.deepEqual(disciplinesFor(null, "x"), []);
  assert.equal(targetsOfType({ targets: { a: { typeId: "x" }, b: { typeId: "y" } } }, "x").length, 1);
});
