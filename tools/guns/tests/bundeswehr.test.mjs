// Bundeswehr exercises (disciplines/bundeswehr.json) and the reference faces (targets/ref): data checks and the
// pure helpers of model/bundeswehr.js and model/target-library.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { filterExercises, groupByWeapon, exercisesFor, isWue } from "../js/model/bundeswehr.js";
import { family, scoringKind, sortTypes, filterTypes, sizes, FAMILIES } from "../js/model/target-library.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const json = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const BW = json("disciplines/bundeswehr.json");
const TYPES = json("targets/index.json").types;
const REFS = json("targets/ref/index.json").types;
const ref = (id) => ({ ...json(`targets/ref/${id}.json`), ref: true });

test("bundeswehr.json: unique codes, known weapons and kinds, targets resolve, references given", () => {
  const codes = BW.exercises.map((e) => e.code);
  assert.equal(new Set(codes).size, codes.length);
  const weapons = new Set(BW.weapons.map((w) => w.id));
  const known = new Set([...TYPES, ...REFS]);
  for (const e of BW.exercises) {
    assert.ok(weapons.has(e.weapon), e.code);
    assert.ok(BW.kinds[e.kind], e.code);
    assert.ok(e.distance && e.shots && e.condition, e.code);
    assert.ok(e.refs?.length, `${e.code}: references`);
    for (const x of e.targets) {
      assert.ok(BW.targets[x.nr], `${e.code}: target Nr. ${x.nr} described`);
      if (x.type) assert.ok(known.has(x.type), `${e.code}: ${x.type} exists`);
    }
    if (e.wue) assert.ok(Array.isArray(e.wue) && e.wue.every((w) => ["bronze", "silver-gold"].includes(w)), e.code);
    if (e.notes) assert.ok(Array.isArray(e.notes), e.code);
  }
  assert.ok(BW.exercises.filter(isWue).length >= 10, "Wertungsübungen marked");
  assert.match(BW.source, /A2-222\/0-0-4750/);
  assert.ok(BW.schuetzenschnur.current.text.length && BW.schuetzenschnur.old.text.length);
});

test("exercise filters and grouping", () => {
  assert.ok(filterExercises(BW.exercises, { kind: "wue" }).every(isWue));
  assert.ok(filterExercises(BW.exercises, { kind: "wach" }).every((e) => e.kind === "wach"));
  const p = filterExercises(BW.exercises, { weapon: "P" });
  assert.ok(p.length && p.every((e) => e.weapon === "P"));
  assert.ok(filterExercises(BW.exercises, { q: "p-s-2" }).some((e) => e.code === "P-S-2"));
  const g = groupByWeapon(BW, BW.exercises);
  assert.equal(g.reduce((n, x) => n + x.list.length, 0), BW.exercises.length);
  assert.ok(exercisesFor(BW, "bw-nr7").length > 5);
  assert.deepEqual(exercisesFor(BW, "issf-10m-air-pistol"), []);
});

test("reference faces: listed, sized, sources, § 7 note on human figures, no personal names", () => {
  const files = fs.readdirSync(path.join(ROOT, "targets/ref")).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)).sort();
  assert.deepEqual([...REFS].sort(), files);
  const fams = new Set(FAMILIES.map(([k]) => k));
  for (const id of REFS) {
    const t = ref(id);
    assert.equal(t.id, id);
    assert.ok(fams.has(t.family), id);
    assert.ok(t.sheet.w > 0 && t.sheet.h > 0 && t.source && t.scoring?.length, id);
    assert.ok(t.face && (t.face.paper || t.face.fills?.length || t.face.lines?.length), `${id}: has a face`);
    if (!t.verified) assert.match(t.source, /NOT checked|not stated|assumed/i, `${id}: unverified says so`);
    if (["uspsa", "idpa"].includes(t.family) || /bw-nr(7|8|9|10)$/.test(id)) assert.match(t.note, /§ 7 AWaffV/, `${id}: § 7 note`);
    assert.doesNotMatch(JSON.stringify(t), /Dennis/, `${id}: no personal names in public data`);
  }
  assert.deepEqual(["ipsc-classic", "uspsa-metric", "idpa", "bw-nr7"].map((id) => family(ref(id))), ["ipsc", "uspsa", "idpa", "bw"]);
});

test("library helpers handle reference faces and Bundeswehr ring types", () => {
  const ipsc = ref("ipsc-classic"), nr7 = ref("bw-nr7");
  const nr2 = json("targets/bw-nr2.json");
  assert.equal(scoringKind(ipsc), "zones");
  assert.equal(scoringKind(nr7), "hit");
  assert.equal(scoringKind(nr2), "whole");
  assert.deepEqual([nr2.rings[0].d, nr2.rings[9].d], [100, 1000]);              // 5 cm ring spacing
  assert.equal(sizes(ipsc).count, 0);
  const bds = json("targets/bds-z1-100m.json");
  assert.deepEqual(sortTypes([nr7, ipsc, bds]).map((x) => x.id), ["bds-z1-100m", "ipsc-classic", "bw-nr7"]);
  assert.deepEqual(filterTypes([nr7, ipsc, bds], { fam: "bw" }).map((x) => x.id), ["bw-nr7"]);
});
