// Inventory, places, target vs. stock and checklist logic.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeKit, seedTemplates, emptyKit, live } from "../js/model/kit.js";
import { placeLabel, placeTree, wouldLoop, deadlineState, dueList, searchItems, exercisesOf, itemsIn } from "../js/model/items.js";
import { suggestItems, positionStatus, fromTemplate, setCheck, progress, weights, missedLastTime, previousOf, addItemTo, byCategory } from "../js/model/checklist.js";
import { sampleKit } from "../js/data/sample.js";

const defaults = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url)));
const NOW = Date.parse("2027-03-01T10:00:00Z");
const kit = () => sampleKit(NOW, defaults);

test("defaults: categories, templates with unique position ids, categories known", () => {
  const cats = new Set(defaults.categories.map(([id]) => id));
  for (const t of ["Biwak", "KLF/IGF", "Schulschießen", "Formaldienst", "Wache", "Streife", "Häuserkampf", "ABC"]) assert.ok(defaults.templates.some((x) => x.name === t), t);
  for (const t of defaults.templates) {
    assert.equal(new Set(t.positions.map((p) => p.id)).size, t.positions.length, t.name);
    for (const p of t.positions) assert.ok(cats.has(p.category), `${t.name}/${p.name}`);
  }
});

test("seedTemplates only fills a kit that never had templates", () => {
  const k = seedTemplates(emptyKit(), defaults);
  assert.equal(Object.keys(k.templates).length, defaults.templates.length);
  const gone = { ...emptyKit(), templates: { "tpl-biwak": { id: "tpl-biwak", deleted: true, updatedAt: 1 } } };
  assert.equal(seedTemplates(gone, defaults), gone);
});

test("normalizeKit keeps tombstones and cleans entries", () => {
  const k = normalizeKit({ items: { a: { name: " Helm ", qty: "2", weight: -5, origin: "x", deadlines: [{ due: "bad" }, { due: "2027-01-01", label: "F" }] }, b: { deleted: true, updatedAt: 5 } } });
  assert.deepEqual(k.items.b, { id: "b", deleted: true, updatedAt: 5 });
  assert.equal(k.items.a.name, "Helm"); assert.equal(k.items.a.qty, 2); assert.equal(k.items.a.weight, 0); assert.equal(k.items.a.origin, "private");
  assert.equal(k.items.a.deadlines.length, 1);
});

test("places: path label, tree order, loops, items below a place", () => {
  const k = kit();
  assert.equal(placeLabel(k, "pl_abc"), "ABC-Tasche · Kiste 3 · Keller");
  assert.ok(wouldLoop(k, "pl_keller", "pl_abc"));
  assert.ok(!wouldLoop(k, "pl_abc", "pl_kiste1"));
  const tree = placeTree(k).map((x) => `${x.depth}:${x.place.name}`);
  assert.equal(tree[0], "0:Keller");
  assert.ok(tree.indexOf("1:Kiste 3") < tree.indexOf("2:ABC-Tasche"));
  assert.ok(tree.includes("0:Kleiderschrank Dienst"));
  assert.ok(itemsIn(k, "pl_keller").some((it) => it.name === "Maskenfilter"));
});

test("deadlines: expired, soon, due list", () => {
  const k = kit(); const on = "2027-03-01";
  const filter = live(k.items).find((x) => x.name === "Maskenfilter");
  assert.equal(deadlineState(filter, on).expired.length, 1);
  const bat = live(k.items).find((x) => x.name === "Batterien AAA");
  assert.equal(deadlineState(bat, on).soon.length, 1);
  assert.deepEqual(dueList(k, on).map((d) => [d.item.name, d.expired]), [["Maskenfilter", true], ["Batterien AAA", false]]);
});

test("search ignores case and accents, finds by place and category name", () => {
  const k = kit();
  assert.deepEqual(searchItems(k, "SCHUTZBRILLE").map((x) => x.name), ["Schutzbrille"]);
  assert.ok(searchItems(k, "kiste 3").some((x) => x.name === "Kompass"));
  assert.ok(searchItems(k, "aid", (c) => (c === "medical" ? "First Aid" : c)).some((x) => x.name === "Erste-Hilfe-Päckchen"));
});

test("target vs. stock: ok, missing, short, expired, defective does not count", () => {
  const k = kit(); const on = "2027-03-20";
  const P = (name, category, qty, match) => ({ id: "p", name, category, qty, required: true, match, itemIds: [] });
  assert.ok(positionStatus(k, P("Schlafsack", "sleep", 1, ["schlafsack"]), on).ok);
  assert.ok(positionStatus(k, P("Biwaksack", "sleep", 1, ["biwaksack"]), on).missing);
  const fl = positionStatus(k, P("Feldflasche", "food", 2, ["feldflasche"]), on);
  assert.ok(fl.short); assert.equal(fl.have, 1); assert.equal(fl.need, 2);
  assert.equal(positionStatus(k, P("Maskenfilter", "cbrn", 1, ["filter"]), on).expired.length, 1);
  const knee = positionStatus(k, P("Knieschützer", "protection", 1, ["knie"]), on);
  assert.ok(knee.missing, "defective knee pads are not counted");
  // explicit links win over the suggestion
  const helm = live(k.items).find((x) => x.name === "Gefechtshelm SK (M (55-56))");
  assert.deepEqual(suggestItems(k, { ...P("Irgendwas", "other", 1, ["nichts"]), itemIds: [helm.id] }).map((x) => x.name), ["Gefechtshelm SK (M (55-56))"]);
  // without a match list the longer name words are used
  assert.deepEqual(suggestItems(k, { id: "p", name: "Gehörschutz", category: "protection", qty: 1, match: [], itemIds: [] }).map((x) => x.name), ["Gehörschutz"]);
});

test("checklist from template: suggested items, ticks, progress, weights", () => {
  const k = kit();
  let cl = fromTemplate(k, k.templates["tpl-biwak"], { title: "Test", date: "2027-04-01" });
  const sack = cl.positions.find((p) => p.name === "Schlafsack");
  assert.equal(sack.itemIds.length, 2, "Schlafsack and Schlafsacküberzug");
  assert.deepEqual(progress(cl), { done: 0, total: cl.positions.length, requiredOpen: cl.positions.filter((p) => p.required).length });
  cl = setCheck(cl, sack.id, true, 10);
  assert.equal(progress(cl).done, 1);
  const w = weights(k, cl);
  assert.equal(w.checked, 2100);
  assert.ok(w.total > 2100);
  assert.ok(w.unknown > 0, "positions without stock have no weight");
  // two bottles needed, one in stock: weight counts what is there
  const bottle = cl.positions.find((p) => p.name === "Feldflasche");
  const c2 = setCheck({ ...cl, checks: {} }, bottle.id, true, 1);
  assert.equal(weights(k, c2).checked, 400);
});

test("missing last time: unticked positions of the previous checklist of the same template", () => {
  const k = kit();
  const next = k.checklists.c_demo2;
  assert.equal(previousOf(k, next).id, "c_demo1");
  const missed = [...missedLastTime(k, next)].map((id) => next.positions.find((p) => p.id === id).name).sort();
  assert.deepEqual(missed, ["Ersatzbatterien", "Isomatte", "Taschenmesser"]);
  assert.equal(missedLastTime(k, k.checklists.c_demo1).size, 0);
});

test("exercises of an item, add an item to a checklist once", () => {
  const k = kit();
  const helm = live(k.items).find((x) => x.name === "Gefechtshelm SK (M (55-56))");
  assert.deepEqual(exercisesOf(k, helm.id).map((c) => c.id), ["c_demo3"]);
  const cl = addItemTo(k.checklists.c_demo2, helm);
  const added = cl.positions.at(-1);
  assert.ok(added.extra); assert.equal(added.required, false); assert.deepEqual(added.itemIds, [helm.id]);
  assert.equal(addItemTo(cl, helm), cl);
});

test("byCategory keeps the order of the category list", () => {
  const order = defaults.categories.map(([id]) => id);
  const g = byCategory(kit().checklists.c_demo2.positions, order).map((x) => x.category);
  assert.deepEqual(g, [...g].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
});
