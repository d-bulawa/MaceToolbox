import { test } from "node:test";
import assert from "node:assert/strict";
import { colorSlots } from "../js/model/colors.js";
import { cleanOwners, knownOwners } from "../js/model/owners.js";

test("a category keeps its color in every tab", () => {
  const ranked = ["land", "fund", "metal", "crypto", "jewelry", "stock", "nft", "art", "watch"];
  const all = colorSlots(ranked, ranked.slice(0, 6)), physical = colorSlots(ranked, ["land", "metal", "jewelry", "art", "watch"]);
  for (const k of ["land", "metal", "jewelry"]) assert.equal(physical.get(k), all.get(k), k);
  assert.equal(new Set(physical.values()).size, 5, "no color twice in one view");
  assert.equal(colorSlots([], ["a", "b"]).size, 2);
});

test("owners: clean, unique, collected from accounts and assets", () => {
  assert.deepEqual(cleanOwners([" Alex ", "Alex", "", null, "Mia  M"]), ["Alex", "Mia M"]);
  assert.deepEqual(cleanOwners(undefined), []);
  assert.deepEqual(knownOwners({ a: { owners: ["Mia"] }, b: {} }, { v: { assets: { x: { owners: ["Alex", "Mia"] }, y: {} } } }, ["Sam"]), ["Alex", "Mia", "Sam"]);
});
