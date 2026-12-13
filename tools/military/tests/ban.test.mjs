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
