// node --test tools/lego/tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { normSet, normalizeMap, emptyMap, setsOf, enrich, bookList, reorder, oldKey } from "../js/model/book.js";
import { autoTags, tagId, usedTags, mainTag } from "../js/model/tags.js";
import { filterSets, sortSets, groupSets, matches, sizeOf } from "../js/model/view.js";
import { isSpread, leavesOf, progressOf } from "../js/model/pages.js";
import { STARTER, OWNED } from "../js/data/starter.js";
import { samplePdf } from "../js/data/sample-pdf.js";
import { createRepo } from "../js/data/repo.js";
import { mockTransport } from "../js/data/mock.js";

const starter = STARTER.map((s) => normSet(s));
const names = (list) => list.map((s) => s.id);

test("the first collection holds #60419, #60317 and similar police sets", () => {
  assert.ok(OWNED.includes("60419") && OWNED.includes("60317"));
  for (const id of OWNED) { const s = starter.find((x) => x.id === id); assert.equal(s.tags[0], "police", id); assert.ok(s.books.length && s.img, id); }
});
test("sets are cleaned: numbers only, pictures only from LEGO or Rebrickable", () => {
  assert.equal(normSet({ id: "../x" }), null);
  assert.equal(normSet({ id: "60419", img: "https://evil.example/a.png" }).img, "");
  assert.equal(normSet({ id: "60419", img: "https://notlego.com/a.png" }).img, "");
  assert.deepEqual(normSet({ id: "60419", books: ["6492957", "x", 6492958] }).books, ["6492957", "6492958"]);
  assert.deepEqual(setsOf(normalizeMap({ sets: { a: { id: "60419", deleted: true }, b: { id: "60312" } } })).map((s) => s.id), ["60312"]);
});
test("tags come from the words, as many as fit", () => {
  const tags = (name, theme = "City", nameDe = "") => autoTags({ name, theme, nameDe });
  assert.deepEqual(tags("Police Speedboat and Crooks' Hideout"), ["police", "crook", "ships"]); assert.deepEqual(tags("Express Passenger Train"), ["trains"]);
  assert.deepEqual(tags("Rocket Launch Center"), ["space"]); assert.deepEqual(tags("Millennium Falcon", "Star Wars"), ["space"]); assert.deepEqual(tags("Something", "Art"), []);
  assert.deepEqual(tags("", "", "Krankenhaus"), ["houses"], "no crane"); assert.deepEqual(tags("Diamond Terrace", ""), [], "no moon, no race"); assert.deepEqual(tags("", "", "Flugzeug"), ["planes"], "no train");
  assert.deepEqual(tags("Heartlake Horse", "Friends"), ["animals"]); assert.deepEqual(tags("Something", "Friends"), ["houses"]);
  assert.deepEqual(autoTags({ id: "60129", name: "Police Patrol Boat" }), ["police", "crook", "ships"]);
});
test("tags are stored by id, own ones as text; the former category moves over", () => {
  assert.equal(tagId(" polizei "), "police"); assert.equal(tagId("Boat"), "ships"); assert.equal(tagId("Opa  Heinz"), "Opa Heinz");
  assert.deepEqual(normSet({ id: "60419", tags: ["Polizei", "police", "Opa", "opa", 5, ""] }).tags, ["police", "Opa"]);
  assert.deepEqual(normSet({ id: "60419", tags: [] , name: "Police" }).tags, [], "all removed by a grown-up");
  assert.deepEqual(normSet({ id: "1234", name: "Police Car", cat: "animals" }).tags, ["animals", "police", "cars"]); assert.deepEqual(normSet({ id: "1234", name: "X", cat: "other" }).tags, []);
  assert.deepEqual(usedTags([{ tags: ["Opa", "ships"] }, { tags: [] }, { tags: ["police"] }]), ["police", "ships", "Opa", "other"]); assert.equal(mainTag({ tags: [] }).id, "other");
});
test("enrich fills gaps only and reports nothing new as null", () => {
  const typed = normSet({ id: "60320", name: "", fav: true });
  const full = enrich(typed, { name: "Fire Station", nameDe: "Feuerwache", pieces: 540, books: ["6400453"] });
  assert.equal(full.name, "Fire Station"); assert.deepEqual(full.tags, ["fire"]); assert.equal(full.fav, true); assert.equal(full.books.length, 1);
  assert.equal(enrich(full, { name: "Other", pieces: 1, books: ["6400453"] }), null);
});
test("booklets: own files next to LEGO's, any order, only where the file is", () => {
  const s = normSet({ id: "60419", books: ["6492957", "fabc1", "6492958", "fabc1", "../x"] });
  assert.deepEqual(s.books, ["6492957", "fabc1", "6492958"]);
  assert.deepEqual(bookList(s, []), ["6492957", "6492958"]); assert.deepEqual(bookList(s, ["fabc1", "fzzz9"]), ["6492957", "fabc1", "6492958", "fzzz9"]);
  assert.deepEqual(reorder(s, ["6492958", "6492957"]), ["6492958", "6492957", "fabc1"]);
  assert.equal(oldKey(s, 3), "6492958"); assert.equal(oldKey(s, 4), "fold4");
  assert.deepEqual(enrich(normSet({ id: "60320", books: ["fabc1"] }), { books: ["6400453"] }).books, ["6400453", "fabc1"]);
});
test("search by number from the start and by words of the German title", () => {
  const find = (q) => names(starter.filter((s) => matches(s, q)));
  assert.deepEqual(find("60419"), ["60419"]); assert.deepEqual(find("#60419"), ["60419"]); assert.ok(!find("0419").length);
  assert.ok(find("feuerwache").includes("60320")); assert.ok(find("banküberfall").includes("60317")); assert.ok(!find("prison").length);
});
test("filter, sort and group", () => {
  assert.ok(filterSets(starter, { size: "small" }).every((s) => s.pieces <= 250));
  assert.ok(filterSets(starter, { age: "5" }).every((s) => s.age <= 5));
  assert.equal(filterSets(starter, { view: "fav" }).length, 0);
  assert.equal(sortSets(starter, "big", "en")[0].id, "60351");
  const g = groupSets(starter, "tag"), of = (k) => names(g.find((x) => x.key === k).sets);
  assert.equal(g[0].key, "police"); assert.ok(of("police").includes("60417") && of("crook").includes("60417") && of("ships").includes("60417"), "in the group of each tag");
  assert.deepEqual(groupSets(starter, "tag", "ships").map((x) => x.key), ["ships"]); assert.ok(names(filterSets(starter, { tag: "crook" })).includes("60419"));
  assert.deepEqual(groupSets([], "none"), []); assert.equal(sizeOf({ pieces: 700 }), "big");
});
test("page by page: double pages are cut, single ones stay", () => {
  assert.equal(isSpread(1.4, 1.4), false); assert.equal(isSpread(0.7, 1.4), true);
  assert.equal(leavesOf(4, { cover: 1.4, inner: 1.4, last: 1.4 }).length, 4);
  const cut = leavesOf(4, { cover: 0.7, inner: 1.4, last: 0.7 });
  assert.deepEqual(cut.map((l) => l.page + l.half), ["1", "2L", "2R", "3L", "3R", "4"]);
  assert.equal(leavesOf(4, { cover: 0.7, inner: 1.4, last: 0.7 }, "0").length, 4);
  assert.equal(leavesOf(4, { cover: 2, inner: 2, last: 2 }, "1").length, 8);
  assert.equal(progressOf({ leaf: 9, of: 10 }), 1); assert.equal(progressOf(null), 0);
});
test("the sample booklet is a PDF", () => assert.equal(Buffer.from(samplePdf({ steps: 3 })).subarray(0, 5).toString(), "%PDF-"));

test("starting sets are added once; a removed set does not come back", async () => {
  const server = mockTransport({ state: "empty", delay: 0 });
  await server.save(emptyMap(), "1");                                     // a server without any set
  const memory = () => { let v = null; return { async load() { return structuredClone(v); }, async save(x) { v = structuredClone(x); } }; };
  const seed = (map) => { for (const s of STARTER.filter((x) => OWNED.includes(x.id))) map.sets[s.id] = { ...s, added: 1 }; return map; };
  const one = createRepo({ local: memory(), transport: server, defaults: { seed } });
  await one.open(); await one.sync();
  assert.equal(setsOf(one.map).length, OWNED.length);
  await one.remove("sets", OWNED, "all"); await one.sync();
  const two = createRepo({ local: memory(), transport: server, defaults: { seed } });
  await two.open(); await two.sync();
  assert.equal(setsOf(two.map).length, 0);
});
