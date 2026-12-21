// Accessory details (age, maintenance, kind fields) and ammunition ballistics.
import { test } from "node:test";
import assert from "node:assert/strict";
import { accAge, accMaintenance, addMonths, cleanSpecs, cleanMaint, ACC_SPECS } from "../js/model/accessory.js";
import { energyJ, cleanBallistics, bestV0 } from "../js/model/ballistics.js";

test("age from the purchase date", () => {
  assert.deepEqual(accAge("2024-03-15", "2026-12-21"), { years: 2, months: 9 });
  assert.deepEqual(accAge("2026-12-01", "2026-12-21"), { years: 0, months: 0 });
  assert.equal(accAge("", "2026-12-21"), null);
  assert.equal(accAge("2027-01-01", "2026-12-21"), null);
});

test("maintenance by date or cycle", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2025-11-15", 3), "2026-02-15");
  const today = "2026-12-21";
  assert.equal(accMaintenance({ maint: { on: false } }, today), null);
  assert.deepEqual(accMaintenance({ maint: { on: true, mode: "date", due: "2026-12-01" } }, today), { due: "2026-12-01", days: -20, state: "due" });
  assert.equal(accMaintenance({ maint: { on: true, mode: "date", due: "2027-01-10" } }, today).state, "soon");
  assert.equal(accMaintenance({ acquired: "2026-06-01", maint: { on: true, mode: "cycle", every: 12, last: "" } }, today).due, "2027-06-01");
  assert.equal(accMaintenance({ acquired: "2020-01-01", maint: { on: true, mode: "cycle", every: 6, last: "2026-05-01" } }, today).state, "due");
  assert.equal(accMaintenance({ maint: { on: true, mode: "cycle", every: 6, last: "" } }, today), null);   // nothing to count from
  assert.deepEqual(cleanMaint({ on: true, mode: "cycle", every: "0", last: "" }), { on: true, mode: "cycle", every: 12, last: "" });
  assert.deepEqual(cleanMaint({ on: false, mode: "date", due: "2027-01-01" }), { on: false });
});

test("kind fields: only the kind's keys, typed, empty dropped; no field names a place or code", () => {
  assert.deepEqual(cleanSpecs("suppressor", { shotCount: "1250", caliber: " .223 ", length: "", lockable: true }), { shotCount: 1250, caliber: ".223" });
  assert.deepEqual(cleanSpecs("safe", { securityClass: "EN 1143-1 Grade I", weight: 5001 }), { securityClass: "EN 1143-1 Grade I" });
  assert.deepEqual(cleanSpecs("safe", { securityClass: "Grade 99" }), {});
  assert.deepEqual(cleanSpecs("case", { lockable: true, slots: 2 }), { lockable: true, slots: 2 });
  for (const list of Object.values(ACC_SPECS)) for (const [key] of list)
    assert.ok(!/location|place|code|pin|key|combination|room|address/i.test(key), key);   // guns-api refuses these
});

test("ballistics: energy, best velocity, cleaning", () => {
  assert.equal(Math.round(energyJ(124, 360)), 521);           // 9 mm 124 gr at 360 m/s ≈ 521 J
  assert.equal(Math.round(energyJ(55, 990)), 1747);           // .223 55 gr at 990 m/s
  assert.equal(energyJ(0, 300), null);
  assert.equal(bestV0({ v0: 360, v0Measured: 352 }), 352);
  assert.deepEqual(cleanBallistics({ v0: "360", v0Measured: "352,5", sd: "", bcG1: "9", gunId: "g_x" }, { g_x: {} }), { v0: 360, v0Measured: 352.5, gunId: "g_x" });
  assert.deepEqual(cleanBallistics({ v0: 360, gunId: "g_x" }, { g_x: {} }), { v0: 360 });   // no measurement, no gun
});
