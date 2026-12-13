// Classification markings: quarantine hints for VS and US markings, no false hits on ordinary text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMarkings } from "../js/model/markings.js";

const codes = (t) => [...new Set(detectMarkings(t).hits.map((h) => h.code))].sort();

test("German markings", () => {
  assert.deepEqual(codes("VS-NUR FÜR DEN DIENSTGEBRAUCH"), ["vs-nfd"]);
  assert.deepEqual(codes("Kennzeichnung: VS-NfD"), ["vs-nfd"]);
  assert.deepEqual(codes("VS – Vertraulich"), ["vs-vertraulich"]);
  assert.deepEqual(codes("STRENG GEHEIM"), ["geheim"]);
});

test("US markings and distribution statements", () => {
  assert.deepEqual(codes("CUI//SP-PRVCY"), ["cui"]);
  assert.deepEqual(codes("UNCLASSIFIED//FOR OFFICIAL USE ONLY"), ["fouo"]);
  assert.deepEqual(codes("SECRET//NOFORN"), ["noforn", "secret"]);
  assert.deepEqual(codes("CONFIDENTIAL"), ["confidential"]);
  assert.deepEqual(codes("NATO RESTRICTED"), ["restricted"]);
  assert.deepEqual(codes("DISTRIBUTION STATEMENT C: Distribution authorized to U.S. Government agencies and their contractors"), ["distribution"]);
  assert.equal(detectMarkings("DISTRIBUTION STATEMENT D").hits[0].label, "Distribution Statement D");
});

test("public documents and ordinary words pass", () => {
  const r = detectMarkings(["DISTRIBUTION STATEMENT A: Approved for public release; distribution is unlimited.", "UNCLASSIFIED", "Keep the plan secret and confidential, the area is restricted."]);
  assert.deepEqual(r.hits, []);
  assert.ok(r.publicRelease);
  assert.deepEqual(codes("Die geheime Zutat ist Salz. Vertraulichkeit ist wichtig."), []);
  assert.deepEqual(codes("Feldbluse, Feldhose, Kampfstiefel"), []);
});

test("page numbers and snippets, at most 3 per marking", () => {
  const r = detectMarkings(["nichts", "Seite mit VS-NfD Vermerk", "VS-NfD VS-NfD VS-NfD VS-NfD"]);
  assert.equal(r.hits[0].page, 2);
  assert.ok(r.hits[0].snippet.includes("VS-NfD"));
  assert.equal(r.hits.filter((h) => h.code === "vs-nfd").length, 3);
});
