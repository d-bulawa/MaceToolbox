// Dictionaries: the frame's strings are in the frame dictionary, each module's strings in its own dictionary (or the
// frame's), no stale entries, placeholders survive. Strings that reach t() as data are listed in EXTRA.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DE as FRAME } from "../js/i18n-de.js";
import { DE as EQ } from "../js/modules/equipment/i18n-de.js";
import { DE as CL } from "../js/modules/checklists/i18n-de.js";
import { uiStrings, JS } from "./i18n-strings.mjs";
import { ORIGINS, CONDITIONS, PLACE_KINDS } from "../js/model/kit.js";

const defaults = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url)));
const pairs = (l) => l.map(([, label]) => label);
const EXTRA = {
  frame: [...defaults.categories.map(([, n]) => n), "Item", "Storage Place", "Template", "Checklist", "Not connected", "Not signed in", "No token", "Home Assistant rejected the token", "The data was changed elsewhere several times"],
  equipment: [...pairs(ORIGINS), ...pairs(CONDITIONS), ...pairs(PLACE_KINDS), "Already There", "Quantity Changed", "Matches Your Item", "Skip", "Update", "Update Quantity", "Link to Your Item", "Add as New", "Status",
    "The PDF is password protected. Save an unprotected copy and import that.", "Mace Home cannot be reached.", "Mace Home did not accept the token.", "Mace Home has no address yet (profile menu).", "Mace Home needs an https address here.", "New", "Add"],
  checklists: [],
};
const MODS = [["equipment", EQ], ["checklists", CL]];

test("frame strings are in the frame dictionary", () => {
  const used = new Set([...uiStrings(JS, { skip: ["modules"] }), ...EXTRA.frame]);
  assert.deepEqual([...used].filter((s) => !(s in FRAME)), []);
  assert.deepEqual(Object.keys(FRAME).filter((k) => !used.has(k)), []);
});

for (const [id, dict] of MODS) {
  test(`module ${id}: own dictionary covers its strings, nothing stale`, () => {
    const used = new Set([...uiStrings(path.join(JS, "modules", id)), ...EXTRA[id]]);
    assert.deepEqual([...used].filter((s) => !(s in dict) && !(s in FRAME)), []);
    assert.deepEqual(Object.keys(dict).filter((k) => !used.has(k)), []);
  });
}

test("placeholders survive translation, no empty entries", () => {
  for (const d of [FRAME, EQ, CL]) for (const [en, de] of Object.entries(d)) {
    const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    assert.equal(ph(de), ph(en), en);
    assert.ok(de.trim(), en);
  }
});

test("the same English text means the same German in every dictionary", () => {
  for (const [en, de] of Object.entries(EQ)) if (en in CL && !["Name"].includes(en)) assert.equal(CL[en], de, en);
});
