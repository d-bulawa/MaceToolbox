// Drills: every entry of drills/drills.json is complete (both languages, known category, known target type),
// and the pure helpers in js/model/drills.js filter and match sessions as expected.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { filterDrills, drillText, drillSessions, myGunGroups, startDelay } from "../js/model/drills.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const data = read("../drills/drills.json");
const typeIds = new Set(read("../targets/index.json").types);

test("every drill is complete", () => {
  const cats = new Set(data.categories.map((c) => c.id));
  const ids = new Set();
  for (const d of data.drills) {
    assert.ok(!ids.has(d.id), `duplicate ${d.id}`); ids.add(d.id);
    assert.ok(cats.has(d.cat), `${d.id}: category ${d.cat}`);
    assert.ok(d.guns.length && d.guns.every((g) => g === "pistol" || g === "rifle"), `${d.id}: guns`);
    assert.ok(["ready", "holster", "table"].includes(d.start), `${d.id}: start`);
    assert.ok(d.par === null || (d.par > 0 && d.par < 600), `${d.id}: par`);
    assert.ok(Number.isInteger(d.rounds) && d.rounds >= 0, `${d.id}: rounds`);
    assert.equal(typeof d.live, "boolean", `${d.id}: live`);
    assert.ok(!d.type || typeIds.has(d.type), `${d.id}: target type ${d.type}`);
    assert.ok(d.origin, `${d.id}: origin`);
    for (const l of ["en", "de"]) {
      const x = d[l];
      assert.ok(x.summary && x.target && x.standard, `${d.id} ${l}: text`);
      assert.ok(x.steps.length >= 2, `${d.id} ${l}: steps`);
    }
    assert.equal(d.en.steps.length, d.de.steps.length, `${d.id}: same number of steps`);
    assert.equal(d.en.tips.length, d.de.tips.length, `${d.id}: same number of tips`);
  }
  for (const c of cats) assert.ok(data.drills.some((d) => d.cat === c), `empty category ${c}`);
});

test("filters", () => {
  const all = data.drills;
  assert.ok(filterDrills(all, { gun: "rifle" }).every((d) => d.guns.includes("rifle")));
  assert.ok(filterDrills(all, { fire: "dry" }).every((d) => !d.live));
  assert.ok(filterDrills(all, { fire: "live" }).every((d) => d.live));
  assert.deepEqual(filterDrills(all, { q: "wilson" }).map((d) => d.id), ["bill-drill"]);
  assert.equal(filterDrills(all, { gun: "mine" }, new Set()).length, all.length);     // no guns: all
  const pistolOnly = filterDrills(all, { gun: "mine" }, new Set(["pistol"]));
  assert.ok(pistolOnly.length && pistolOnly.every((d) => d.guns.includes("pistol")));
  assert.equal(filterDrills(all, { cat: "dry" }).length, all.filter((d) => d.cat === "dry").length);
});

test("text in German falls back to English", () => {
  const d = { name: "X", nameDe: "Y", en: { summary: "e", target: "t", steps: ["a", "b"], standard: "s", tips: ["p"] }, de: { summary: "d" } };
  const de = drillText(d, "de");
  assert.equal(de.name, "Y"); assert.equal(de.summary, "d"); assert.deepEqual(de.steps, ["a", "b"]);
  assert.equal(drillText(d, "en").name, "X");
});

test("sessions of a drill and gun groups", () => {
  const book = {
    guns: { g1: { kind: "revolver" }, g2: { kind: "rifle", archived: true } },
    sessions: { s1: { id: "s1", date: "2026-01-02", discipline: "bill drill" }, s2: { id: "s2", date: "2026-03-01", discipline: "Bill Drill " }, s3: { id: "s3", date: "2026-03-01", discipline: "Z9" } },
  };
  assert.deepEqual(drillSessions(book, { name: "Bill Drill" }).map((s) => s.id), ["s2", "s1"]);
  assert.deepEqual([...myGunGroups(book)], ["pistol"]);
  assert.equal(startDelay(() => 0), 2000);
  assert.equal(startDelay(() => 1), 4000);
});
