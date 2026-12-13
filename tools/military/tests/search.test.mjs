// Knowledge search (search/*.js): stems in German and English, plural, typos with a swapped pair counted as one
// edit, abbreviations both ways, compounds, filters, sections with pages, language guess, snippets.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createIndex, snippet, marks } from "../js/search/engine.js";
import { osa, allowedTypos } from "../js/search/fuzzy.js";
import { fold, stemDe, stemEn, guessLang, sections, textPages } from "../js/search/text.js";
import { SAMPLE_DOCS } from "../js/data/sample-docs.js";

const abbr = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url))).abbreviations;
const ix = createIndex();
for (const d of SAMPLE_DOCS) ix.add(d.id, sections(d.pages), { lang: d.lang, tags: d.tags });
ix.add("d_x", [{ page: 7, text: "Die ABC-Schutzmaske wird vor dem Einsatz geprüft. Atomar, biologisch, chemisch: der Maskenfilter hat ein Ablaufdatum." }], { lang: "de", tags: ["abc"] });
ix.add("d_y", [{ page: 2, text: "Apply the tourniquet from the IFAK high and tight. Tactical Combat Casualty Care starts with massive bleeding." }], { lang: "en", tags: ["sanität"] });
const where = (q, o = {}) => ix.search(q, { abbr, ...o }).hits.map((h) => `${h.docId}:${h.page}`);

test("transpositions are one edit (optimal string alignment), bounded", () => {
  assert.equal(osa("biwak", "biawk"), 1);
  assert.equal(osa("kompass", "kopmass"), 1);
  assert.equal(osa("navigation", "navigaiton"), 1);
  assert.equal(osa("abc", "xyz", 1), 2, "gives up past max");
  assert.deepEqual([allowedTypos(3), allowedTypos(5), allowedTypos(9)], [0, 1, 2]);
});

test("folding and light stemming", () => {
  assert.equal(fold("Schütze Straße"), "schutze strasse");
  assert.equal(stemDe("schlafsacke"), stemDe("schlafsack"));
  assert.equal(stemDe("zeltbahnen"), "zeltbahn");
  assert.equal(stemEn("compasses"), stemEn("compass"));
  assert.equal(stemEn("navigating"), "navigat");
  assert.equal(stemEn("soldiers"), "soldier");
});

test("plural, umlauts and stems find the page", () => {
  assert.ok(where("Schlafsäcke").includes("d_demo1:2"));
  assert.ok(where("Schlafsack").includes("d_demo1:2"));
  assert.ok(where("compasses").includes("d_demo2:1"));
  assert.ok(where("navigating").includes("d_demo2:3"));
});

test("typos and swapped letters", () => {
  assert.ok(where("Biawk").includes("d_demo1:2"), "swapped letters");
  assert.ok(where("Schlafsak").includes("d_demo1:2"), "missing letter");
  assert.ok(where("Unterkühlng").includes("d_demo3:2"));
  assert.ok(where("navigaiton").includes("d_demo2:1"));
});

test("abbreviations both ways (German and US)", () => {
  assert.ok(where("ABC").includes("d_x:7"));
  assert.ok(where("Atomar").includes("d_x:7"));
  assert.deepEqual(where("TCCC"), ["d_y:2"]);
  assert.ok(where("Individual First Aid Kit").includes("d_y:2") || where("IFAK").includes("d_y:2"));
});

test("compounds and word starts", () => {
  assert.ok(where("Zelt").includes("d_demo1:2"), "Zeltbahn");
  assert.ok(where("Maske").includes("d_x:7"), "Schutzmaske, Maskenfilter");
});

test("all words must match; else a partial result is marked", () => {
  assert.deepEqual(where("Zeltbahn Schlafsack"), ["d_demo1:2"], "both words on one page");
  const p = ix.search("Zeltbahn Rotlicht", { abbr });
  assert.equal(p.partial, true, "on different pages");
  assert.deepEqual(p.hits.map((h) => h.page).sort(), [2, 4]);
});

test("filters: document, tag, language; removing a document", () => {
  assert.ok(where("Schlafsack", { docs: new Set(["d_demo3"]) }).every((x) => x.startsWith("d_demo3")));
  assert.deepEqual(where("Schlafsack", { tags: new Set(["navigation"]) }), []);
  assert.ok(where("night", { lang: "en" }).length);
  assert.deepEqual(where("night", { lang: "de" }), [], "no typo hit on the German function word nicht");
  const j = createIndex();
  j.add("a", [{ page: 1, text: "Feldflasche füllen" }]);
  assert.equal(j.search("Feldflasche").hits.length, 1);
  j.remove("a");
  assert.equal(j.search("Feldflasche").hits.length, 0);
  assert.equal(j.size(), 0);
});

test("sections keep their page and are cut at sentence ends", () => {
  const long = Array.from({ length: 40 }, (_, i) => `Satz Nummer ${i} über die Ausrüstung.`).join(" ");
  const s = sections(["Kurz.", "", long], { max: 400 });
  assert.equal(s[0].page, 1);
  assert.ok(s.slice(1).every((x) => x.page === 3 && x.text.length <= 400 && /\.$/.test(x.text)));
  assert.equal(s.slice(1).map((x) => x.text).join(" "), long);
});

test("language guess and text pages", () => {
  assert.equal(guessLang(SAMPLE_DOCS[0].pages.join(" ")), "de");
  assert.equal(guessLang(SAMPLE_DOCS[1].pages.join(" ")), "en");
  assert.equal(guessLang("ABC"), "");
  const pages = textPages(Array.from({ length: 10 }, (_, i) => `Absatz ${i} ${"x".repeat(900)}`).join("\n\n"), 3000);
  assert.ok(pages.length >= 3 && pages.every((p) => p.length <= 3000));
});

test("snippets and page marks show the hit words", () => {
  const r = ix.search("Schlafsack", { abbr }).hits[0];
  const s = snippet(r.text, r.keys, r.lang);
  assert.ok(s.some((x) => x.mark && /Schlafsack/i.test(x.text)));
  assert.ok(s.map((x) => x.text).join("").length <= 320);
  const m = marks("Der Schlafsack und die Schlafsäcke.", r.keys, "de");
  assert.equal(m.filter((x) => x.mark).length, 2);
  assert.equal(m.map((x) => x.text).join(""), "Der Schlafsack und die Schlafsäcke.");
});
