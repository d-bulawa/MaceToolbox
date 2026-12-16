// node --test tools/travel/tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMap, visibleVisits, daysOf, emptyMap, seedPeople, freeColor } from "../js/model/travel.js";
import { scratchIndex } from "../js/model/scratch.js";
import { journeys, legsOf, computeStats } from "../js/model/stats.js";
import { staysOf, mergeStays, applyCandidates, dismissEntry } from "../js/model/immich-import.js";
import { mergeMap, changedIds } from "../js/data/sync.js";

const place = (name, lat, lon, country, region = "", level = "city") => ({ name, lat, lon, country, region, regionName: region, level });
const FRA = { lat: 50.11, lon: 8.68 };

test("normalize: swaps reversed dates, keeps tombstones, clamps colours", () => {
  const m = normalizeMap({ schema: 1, people: { a: { name: "A", color: 99 } }, visits: { v: { people: ["a"], place: place("X", 1, 2, "de"), from: "2024-05-10", to: "2024-05-01" }, d: { deleted: true } } });
  assert.equal(m.people.a.color, 7);
  assert.equal(m.visits.v.from, "2024-05-01");
  assert.equal(m.visits.v.to, "2024-05-10");
  assert.equal(m.visits.v.place.country, "DE");
  assert.deepEqual(m.visits.d, { id: "d", deleted: true });
  assert.equal(daysOf(m.visits.v), 10);
});

test("visible layers cut people and drop visits nobody shown made", () => {
  const m = normalizeMap({ people: { a: { name: "A" }, b: { name: "B" } }, visits: { v1: { people: ["a", "b"], place: place("P", 48.8, 2.3, "FR") }, v2: { people: ["b"], place: place("L", 51.5, -0.1, "GB") } } });
  const vis = visibleVisits(m, new Set(["a"]));
  assert.equal(vis.length, 1);
  assert.deepEqual(vis[0].people, ["a"]);
  const idx = scratchIndex(visibleVisits(m, ["a", "b"]));
  assert.deepEqual([...idx.countries.keys()].sort(), ["FR", "GB"]);
  assert.deepEqual([...idx.countries.get("FR").people].sort(), ["a", "b"]);
  assert.equal(idx.cities.size, 2);
});

test("journeys join visits within two days that share a person; legs and auto transport", () => {
  const vs = [
    { people: ["a"], place: place("Bangkok", 13.75, 100.5, "TH"), from: "2025-02-10", to: "2025-02-14", transport: "auto" },
    { people: ["a"], place: place("Chiang Mai", 18.79, 98.98, "TH"), from: "2025-02-14", to: "2025-02-19", transport: "train" },
    { people: ["a"], place: place("Paris", 48.85, 2.35, "FR"), from: "2025-06-01", to: "2025-06-03", transport: "auto" },
  ];
  const js = journeys(vs);
  assert.equal(js.length, 2);
  const legs = legsOf(js[0], FRA);
  assert.equal(legs.length, 3);
  assert.equal(legs[0].mode, "flight");
  assert.equal(legs[1].mode, "train");
  assert.equal(legs[2].mode, "flight");          // way back: first visit's mode (auto, long → flight)
  assert.equal(legsOf(js[1], FRA)[0].mode, "car"); // Frankfurt → Paris is under 700 km
  assert.ok(legs[0].km > 8500 && legs[0].km < 9500);
});

test("immich: stays per place, home skipped, merged across people, dismissed stay away", () => {
  const locate = (lon, lat) => (lat > 40 && lat < 45 ? place("Rome", 41.9, 12.5, "IT", "ITA-1") : place("Athens", 37.98, 23.73, "GR", "GRC-1"));
  const a = [["1", "2024-04-18T10:00:00"], ["2", "2024-04-19T10:00:00"], ["3", "2024-04-20T10:00:00"]].map(([id, date]) => ({ id, date, lat: 41.9, lon: 12.5 }));
  const homeShots = [{ id: "h1", date: "2024-05-01T10:00:00", lat: 50.111, lon: 8.681 }, { id: "h2", date: "2024-05-01T11:00:00", lat: 50.112, lon: 8.682 }];
  const one = [{ id: "x", date: "2024-07-01T10:00:00", lat: 37.98, lon: 23.73 }];   // a single photo: ignored
  const sa = staysOf("a", [...a, ...homeShots, ...one], { locate, home: FRA, homeRadiusKm: 30 });
  assert.equal(sa.length, 1);
  const sb = staysOf("b", [{ id: "4", date: "2024-04-20T12:00:00", lat: 41.9, lon: 12.5 }, { id: "5", date: "2024-04-21T12:00:00", lat: 41.9, lon: 12.5 }], { locate });
  const c = mergeStays([...sa, ...sb]);
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].people.sort(), ["a", "b"]);
  assert.equal(c[0].from, "2024-04-18"); assert.equal(c[0].to, "2024-04-21");
  const map = emptyMap();
  const r1 = applyCandidates(map, c);
  assert.equal(r1.added.length, 1);
  const r2 = applyCandidates(map, c);           // second sync: nothing new
  assert.equal(r2.added.length, 0);
  const v = map.visits[r1.added[0]];
  map.visits[v.id] = { id: v.id, deleted: true };
  const d = dismissEntry(v); map.dismissed[d.id] = d;
  assert.equal(applyCandidates(map, c).added.length, 0);   // deleted: does not come back
});

test("stats: countries, continents via lookup, per person, together", () => {
  const countries = { byId: new Map([["FR", [{ properties: { ct: "Europe" } }]], ["TH", [{ properties: { ct: "Asia" } }]]]) };
  const facts = { countries: { FR: { a: 551695, l: ["fra"], cu: ["EUR"], un: 1 }, TH: { a: 513120, l: ["tha"], cu: ["THB"], un: 1 } } };
  const vs = [
    { people: ["a", "b"], place: place("Paris", 48.85, 2.35, "FR"), from: "2024-01-01", to: "2024-01-03", transport: "auto" },
    { people: ["a"], place: place("Bangkok", 13.75, 100.5, "TH"), from: "2024-03-01", to: "2024-03-05", transport: "auto" },
  ];
  const s = computeStats({ visits: vs, people: [{ id: "a" }, { id: "b" }], home: FRA, countries, facts });
  assert.equal(s.countryCount, 2);
  assert.equal(s.continents.size, 2);
  assert.deepEqual(s.languages.sort(), ["fra", "tha"]);
  assert.equal(s.together, 1);
  assert.equal(s.perPerson[0].countries, 2);
  assert.equal(s.perPerson[1].countries, 1);
  assert.ok(s.flightKm > 17000);
  assert.equal(s.days, 8);
  assert.equal(s.farthest.visit.place.name, "Bangkok");
});

test("people seed and free colour; sync merge keeps device changes", () => {
  const m = seedPeople(emptyMap(), ["A", "B"]);
  assert.equal(Object.keys(m.people).length, 2);
  assert.equal(freeColor(m), 3);
  const server = normalizeMap({ visits: { v: { people: ["x"], place: place("S", 1, 1, "DE"), updatedAt: 5 } } });
  const device = normalizeMap({ visits: { v: { people: ["x"], place: place("S", 1, 1, "DE"), updatedAt: 5 }, w: { people: ["x"], place: place("W", 2, 2, "FR"), updatedAt: 9 } } });
  const r = mergeMap(device, server, { stamps: { visits: { v: 5 } } }, changedIds(server, device));
  assert.ok(r.map.visits.w);
  assert.equal(r.push, true);
});
