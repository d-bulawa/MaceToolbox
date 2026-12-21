// Log: sessions, service entries (cleaning / maintenance) and purchases in one list, filters and counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { logEntries, filterLog, logCounts, LOG_KINDS } from "../js/model/log.js";
import { lastService } from "../js/model/rounds.js";

const book = () => ({
  guns: {
    g_p: { id: "g_p", maker: "CZ", model: "Shadow 2", caliber: "9 mm Luger", acquired: "2025-03-01", services: [
      { id: "v1", kind: "maintenance", date: "2026-05-01", rounds: 3000, note: "spring" },
      { id: "v2", kind: "cleaning", date: "2026-06-01", rounds: 3400, note: "" },
      { id: "v3", date: "2024-01-01", rounds: 100, note: "old entry without kind" },
    ] },
    g_r: { id: "g_r", maker: "Schmeisser", model: "AR15", caliber: ".223 Remington", services: [] },
  },
  ammo: { m9: { id: "m9", caliber: "9mm Luger", maker: "S&B", bullet: "FMJ" }, m2: { id: "m2", caliber: ".223 Remington", maker: "W", bullet: "FMJ" } },
  bookings: {
    b1: { id: "b1", ammoId: "m9", date: "2026-04-01", kind: "purchase", qty: 1000, cents: 30000 },
    b2: { id: "b2", ammoId: "m9", date: "2026-04-02", kind: "use", qty: 50 },
    b3: { id: "b3", ammoId: "m2", date: "2026-04-03", kind: "purchase", qty: 200, cents: 9000 },
  },
  sessions: {
    s1: { id: "s1", date: "2026-07-01", kind: "training", gunId: "g_p", ammoId: "m9", discipline: "BDS 25 m", shots: 30, series: [] },
    s2: { id: "s2", date: "2026-07-02", kind: "competition", gunId: "g_r", ammoId: "m2", discipline: "BDS 100 m", shots: 20, series: [], place: 3 },
  },
});

test("every source becomes one entry, newest first", () => {
  const e = logEntries(book());
  assert.deepEqual(e.map((x) => x.key), ["s:s2", "s:s1", "v:g_p:v2", "v:g_p:v1", "b:b3", "b:b1", "g:g_p", "v:g_p:v3"]);
  assert.deepEqual(e.map((x) => x.kind), ["competition", "training", "cleaning", "maintenance", "purchase", "purchase", "purchase", "maintenance"]);
  assert.ok(!e.some((x) => x.key === "b:b2"), "use bookings are not log entries");
  assert.equal(e.find((x) => x.key === "s:s2").place, 3);
});

test("filter by kind and gun; ammunition purchases match by caliber", () => {
  const b = book(), e = logEntries(b);
  assert.deepEqual(filterLog(e, b, { kind: "cleaning" }).map((x) => x.key), ["v:g_p:v2"]);
  assert.deepEqual(filterLog(e, b, { gunId: "g_p" }).map((x) => x.key), ["s:s1", "v:g_p:v2", "v:g_p:v1", "b:b1", "g:g_p", "v:g_p:v3"]);
  assert.deepEqual(filterLog(e, b, { gunId: "g_r", kind: "purchase" }).map((x) => x.key), ["b:b3"]);
});

test("counts cover every kind", () => {
  const c = logCounts(logEntries(book()));
  assert.deepEqual(Object.keys(c), LOG_KINDS);
  assert.deepEqual(c, { training: 1, competition: 1, cleaning: 1, maintenance: 2, purchase: 3 });
});

test("cleaning does not reset the service interval", () => {
  assert.equal(lastService(book().guns.g_p).id, "v1");
});
