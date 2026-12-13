// BAN parser with synthetic pages (tests/ban-synth.mjs): rows only, personal data dropped, wrapped names,
// several pages, unknown layout, duplicates and re-import.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseBan, proposeImport, applyImport, banKey, guessCategory, BanError } from "../js/model/ban.js";
import { synthBan } from "./ban-synth.mjs";

const hints = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url))).categoryHints;
const ROWS = [
  { nsn: "8415-12-000-0001", name: "Feldbluse", size: "52", qty: 2 },
  { nsn: "8415-12-000-0002", name: "Feldhose", size: "52", qty: 2 },
  { nsn: "8430-12-000-0003", name: "Kampfstiefel", size: "44", qty: 1 },
  { nsn: "8470-12-000-0004", name: "Gefechtshelm", size: "M", qty: 1 },
  { nsn: "4240-12-000-0005", name: "ABC-Schutzmaske", size: "2", qty: 1, wrap: "mit Tragetasche" },
  { nsn: "8465-12-000-0006", name: "Feldflasche", size: "", qty: 1 },
];

test("reads the table rows and nothing from the person block", () => {
  const { rows } = parseBan(synthBan({ rows: ROWS }));
  assert.equal(rows.length, ROWS.length);
  assert.deepEqual(rows[0], { name: "Feldbluse", qty: 2, nsn: "8415-12-000-0001", size: "52" });
  assert.equal(rows[4].name, "ABC-Schutzmaske mit Tragetasche");
  const all = JSON.stringify(rows);
  for (const bad of ["Mustermann", "Obergefreiter", "010101", "Musterweg", "Unterschrift", "Seite"]) assert.ok(!all.includes(bad), bad);
});

test("several pages, with and without a repeated header", () => {
  assert.equal(parseBan(synthBan({ rows: ROWS, pages: 3 })).rows.length, ROWS.length);
  assert.equal(parseBan(synthBan({ rows: ROWS, pages: 2, repeatHeader: false })).rows.length, ROWS.length);
});

test("other header words and without supply number and size", () => {
  const { rows } = parseBan(synthBan({ header: ["Lfd. Nr.", "Benennung", "Menge"], rows: ROWS.map(({ name, qty }) => ({ name, qty })) }));
  assert.deepEqual(rows.map((r) => r.name).slice(0, 2), ["Feldbluse", "Feldhose"]);
  assert.equal(rows[0].nsn, "");
});

test("unknown layout gives a clear error instead of wrong data", () => {
  assert.throws(() => parseBan(synthBan({ header: ["Lfd. Nr.", "Gegenstand"], rows: ROWS })), (e) => e instanceof BanError && e.code === "unknown-layout");
  assert.throws(() => parseBan([{ items: [{ str: "Irgendein Brief", x: 40, y: 700 }] }]), (e) => e.code === "unknown-layout");
  assert.throws(() => parseBan(synthBan({ rows: [] })), (e) => e.code === "no-rows");
});

test("proposal: duplicates merged, re-import changes nothing, changed quantity, similar hand-made item", () => {
  const rows = parseBan(synthBan({ rows: [...ROWS, { nsn: "8465-12-000-0006", name: "Feldflasche", qty: 1 }] })).rows;
  const first = proposeImport([], rows);
  assert.equal(first.length, ROWS.length, "the second Feldflasche row is merged");
  assert.equal(first.find((p) => p.name === "Feldflasche").qty, 2);
  assert.ok(first.every((p) => p.status === "new" && p.action === "add"));
  let n = 0;
  const saved = applyImport(first, { makeId: () => `i${++n}`, hints });
  assert.equal(saved.length, ROWS.length);
  assert.equal(saved.find((x) => x.name.startsWith("Kampfstiefel")).category, "footwear");
  assert.ok(saved.every((x) => x.origin === "issued" && x.banKey));
  // same BAN again: nothing to do
  const again = proposeImport(saved, rows);
  assert.ok(again.every((p) => p.status === "same" && p.action === "skip"));
  assert.deepEqual(applyImport(again, { makeId: () => "x", hints }), []);
  // one quantity changed
  const changed = proposeImport(saved, rows.map((r) => (r.name === "Gefechtshelm" ? { ...r, qty: 2 } : r)));
  const helm = changed.find((p) => p.name === "Gefechtshelm");
  assert.equal(helm.status, "changed");
  assert.equal(applyImport(changed, { makeId: () => "x", hints })[0].qty, 2);
  // an item entered by hand with the same name is linked, not doubled
  const own = [{ id: "own", name: "feldflasche", qty: 1, banKey: "", origin: "private" }];
  const p = proposeImport(own, rows).find((x) => x.name === "Feldflasche");
  assert.equal(p.status, "similar"); assert.equal(p.action, "link");
  const linked = applyImport([p], { makeId: () => "x", hints })[0];
  assert.equal(linked.id, "own"); assert.equal(linked.origin, "issued"); assert.equal(linked.banKey, p.key);
});

test("key and category guess", () => {
  assert.equal(banKey({ nsn: "8415-12 000 0001", name: "X" }), "nsn:8415120000001");
  assert.equal(banKey({ name: "Feldmütze", size: "" }), "name:feldmutze|");
  assert.equal(guessCategory("Schlafsack Winter", hints), "sleep");
  assert.equal(guessCategory("Etwas Unbekanntes", hints), "other");
});

// ---- the real BAN layout (synthetic copy, invented person data) ----
import { synthRealBan, } from "./ban-synth.mjs";
import { splitSize, fixItemNo } from "../js/model/ban.js";
const REAL = [
  { no: "00060B080", name: "Feldmütze, 5fbTD, 57", size: "57", qty: 1 },
  { no: "03130A220", name: "Unterziehjacke, Kälteschutz, 7585-9500", size: "7585-9500", qty: 1 },
  { no: "04840B040", name: "Feldhose, 5fb-TD, 7075-8590", size: "7075-8590", qty: 5, loss: "3 M" },
  { no: "08070C210", name: "Feldbluse, 5fb-TD, 7585-9095", size: "7585-9095", qty: 3, loss: "1 Alex" },
  { no: "01010A090", name: "Barett Heer, korallenrot, 58", size: "58", qty: null },
  { no: "14080C200", name: "Kampfhandschuh, Paar, 9,5", size: "9,5", qty: 1 },
  { no: "10030E100", name: "Badehose, Gr. 6", size: "GR. 6", qty: 1 },
  { no: "16760E010", name: "Zeltbahn mit Zubehör,komplett, n.a.", size: "N.A.", qty: 1 },
  { no: "09510A000", name: "Unterhemd, weiss, ärmellos, ALL SIZE", size: "ALL SIZE", qty: 3 },
  { no: "48340E030", name: "Gefechtshelm SK, M (55-56)", size: "M (55-56)", qty: 1, barcode: "M-999999" },
  { no: "48377A030", name: "Helmbezug Gefechtshelm SK 5fbTD, M", size: "M", qty: 1 },
];

test("real layout: ASD-Nr., Ausgabe as quantity, losses ignored, sizes split off", () => {
  const { rows, label } = parseBan(synthRealBan({ rows: REAL, perPage: 6 }));
  assert.equal(label, "ASD-Nr.");
  assert.equal(rows.length, REAL.length);
  const by = Object.fromEntries(rows.map((r) => [r.nsn, r]));
  assert.deepEqual(by["04840B040"], { name: "Feldhose, 5fb-TD", size: "7075-8590", qty: 5, nsn: "04840B040" });
  assert.equal(by["08070C210"].qty, 3);
  assert.deepEqual(by["01010A090"], { name: "Barett Heer, korallenrot", size: "58", qty: 1, nsn: "01010A090", unsure: true });
  assert.equal(by["14080C200"].size, "9,5");
  assert.deepEqual([by["10030E100"].name, by["10030E100"].size], ["Badehose", "Gr. 6"]);
  assert.deepEqual([by["16760E010"].name, by["16760E010"].size], ["Zeltbahn mit Zubehör,komplett", ""]);
  assert.deepEqual([by["09510A000"].name, by["09510A000"].size], ["Unterhemd, weiss, ärmellos", ""]);
  assert.deepEqual([by["48340E030"].name, by["48340E030"].size], ["Gefechtshelm SK", "M (55-56)"]);
  const all = JSON.stringify(rows);
  for (const bad of ["MUSTERMANN", "010101X99999", "Musterkaserne", "M-999999", "III", "bestätige", "Servicestation", "Alex"]) assert.ok(!all.includes(bad), bad);
});

test("real layout: the proposal carries the unsure quantity, a re-import changes nothing", () => {
  const { rows, label } = parseBan(synthRealBan({ rows: REAL }));
  let n = 0;
  const prop = proposeImport([], rows);
  assert.ok(prop.find((p) => p.nsn === "01010A090").unsure);
  const items = applyImport(prop, { makeId: () => `i${++n}`, hints, label });
  assert.equal(items.find((i) => i.banKey === "nsn:01010a090").notes, "ASD-Nr. 01010A090");
  assert.ok(proposeImport(items, rows).every((p) => p.status === "same" && p.action === "skip"));
});

test("splitSize: doubled size cell, OCR dots, no-size words", () => {
  assert.deepEqual(splitSize("Unterhemd braun kzA 2-Schicht, 52/46 52/46", ""), { name: "Unterhemd braun kzA 2-Schicht", size: "52/46" });
  assert.deepEqual(splitSize("Jacke, Heer. 182-100", "182-100"), { name: "Jacke, Heer", size: "182-100" });
  assert.deepEqual(splitSize("Schlafanzug (Hose). ALL SIZE", ""), { name: "Schlafanzug (Hose)", size: "" });
  assert.deepEqual(splitSize("Feldflasche", "N.A."), { name: "Feldflasche", size: "" });
});

test("OCR item numbers: a digit in the letter place is read back as the letter", () => {
  assert.equal(fixItemNo("050308430"), "05030B430");
  assert.equal(fixItemNo("092600000"), "09260D000");
  assert.equal(fixItemNo("00060B080"), "00060B080");
  assert.equal(fixItemNo("8415-12-000-0001"), "8415-12-000-0001");
});

test("an unreadable quantity does not overwrite the stored one", () => {
  const rows = [{ name: "Taschentuch", qty: 1, nsn: "10260A000", size: "", unsure: true }];
  const items = [{ id: "i1", name: "Taschentuch", qty: 8, banKey: "nsn:10260a000" }];
  const [p] = proposeImport(items, rows);
  assert.equal(p.status, "changed"); assert.equal(p.action, "skip");
});
