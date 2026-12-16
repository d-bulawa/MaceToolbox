// Fun facts over the visible visits (pure, unit tested). Distances are great-circle; a journey is a run of
// visits that share a person and follow each other within two days. Its route is home → places in date order →
// home; each leg uses the arrival transport of the visit it leads to ("auto": flight from 700 km, else car),
// the way back that of the first visit.

import { kmBetween, continentOf, areaOf } from "./geo.js";
import { daysOf } from "./travel.js";

export const WORLD_COUNTRIES = 195;      // 193 UN members + 2 observer states
export const LAND_KM2 = 148_940_000;
export const EQUATOR_KM = 40_075;
export const MOON_KM = 384_400;
export const AUTO_FLIGHT_KM = 700;
export const KM_PER_MILE = 1.609344;

const dayMs = 864e5;
const endOf = (v) => v.to || v.from;
const hasPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/** Group visits into journeys (each: { visits, from, to, people:Set }). Undated visits are journeys of their own. */
export function journeys(visits) {
  const dated = visits.filter((v) => v.from).sort((a, b) => a.from.localeCompare(b.from) || endOf(a).localeCompare(endOf(b)));
  const out = [];
  let cur = null;
  for (const v of dated) {
    const gap = cur ? (Date.parse(v.from) - Date.parse(cur.to)) / dayMs : Infinity;
    if (cur && gap <= 2 && v.people.some((p) => cur.people.has(p))) {
      cur.visits.push(v);
      if (endOf(v) > cur.to) cur.to = endOf(v);
      v.people.forEach((p) => cur.people.add(p));
    } else {
      cur = { visits: [v], from: v.from, to: endOf(v), people: new Set(v.people) };
      out.push(cur);
    }
  }
  for (const v of visits.filter((x) => !x.from)) out.push({ visits: [v], from: "", to: "", people: new Set(v.people) });
  return out;
}

const modeOf = (mode, km) => (mode && mode !== "auto" ? mode : km >= AUTO_FLIGHT_KM ? "flight" : "car");

/** Legs of a journey: [{ from, to, km, mode }]. */
export function legsOf(j, home) {
  const pts = j.visits.filter((v) => hasPoint(v.place));
  if (!pts.length) return [];
  const legs = [];
  let prev = hasPoint(home) ? home : null;
  for (const v of pts) {
    if (prev) {
      const km = kmBetween(prev, v.place);
      if (km > 1) legs.push({ from: prev, to: v.place, km, mode: modeOf(v.transport, km) });
    }
    prev = v.place;
  }
  if (hasPoint(home)) {
    const km = kmBetween(prev, home);
    if (km > 1) legs.push({ from: prev, to: home, km, mode: modeOf(pts[0].transport, km) });
  }
  return legs;
}

function distance(visits, home) {
  const by = { flight: 0, car: 0, train: 0, ship: 0 };
  for (const j of journeys(visits)) for (const l of legsOf(j, home)) by[l.mode] = (by[l.mode] || 0) + l.km;
  return by;
}

/**
 * stats({ visits, people, home, countries, facts }) — visits already cut to the visible people.
 */
export function computeStats({ visits, people = [], home = null, countries, facts }) {
  const cset = new Set(), rset = new Set(), cityset = new Set();
  const perCountryTrips = new Map(), perContinent = new Map();
  const langs = new Set(), curr = new Set();
  const hemi = { N: false, S: false, E: false, W: false };
  let farthest = null, north = null, south = null, east = null, west = null;
  const js = journeys(visits);

  for (const v of visits) {
    const p = v.place;
    if (p.country) cset.add(p.country);
    if (p.region) rset.add(p.region);
    if (p.level === "city" && p.name) cityset.add(`${p.name}|${p.country}`);
    if (hasPoint(p)) {
      if (p.lat >= 0) hemi.N = true; else hemi.S = true;
      if (p.lon >= 0) hemi.E = true; else hemi.W = true;
      if (!north || p.lat > north.place.lat) north = v;
      if (!south || p.lat < south.place.lat) south = v;
      if (!east || p.lon > east.place.lon) east = v;
      if (!west || p.lon < west.place.lon) west = v;
      if (hasPoint(home)) { const km = kmBetween(home, p); if (!farthest || km > farthest.km) farthest = { visit: v, km }; }
    }
  }
  for (const iso of cset) {
    const f = facts?.countries?.[iso];
    (f?.l || []).forEach((l) => langs.add(l));
    (f?.cu || []).forEach((c) => curr.add(c));
  }
  // trips per country (a journey counts once per country), days per continent
  for (const j of js) {
    const seen = new Set();
    for (const v of j.visits) {
      const iso = v.place.country;
      if (!iso) continue;
      if (!seen.has(iso)) { seen.add(iso); perCountryTrips.set(iso, (perCountryTrips.get(iso) || 0) + 1); }
      const ct = continentOf(countries, iso);
      if (!ct) continue;
      const e = perContinent.get(ct) || { countries: new Set(), days: 0, visits: 0 };
      e.countries.add(iso); e.days += daysOf(v); e.visits++;
      perContinent.set(ct, e);
    }
  }
  const topCountry = [...perCountryTrips].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null;
  const topContinent = [...perContinent].sort((a, b) => b[1].countries.size - a[1].countries.size || b[1].days - a[1].days)[0] || null;

  const dist = distance(visits, home);
  const flightKm = dist.flight;
  let days = 0, longest = null;
  for (const j of js) {
    if (!j.from) continue;
    const d = Math.round((Date.parse(j.to) - Date.parse(j.from)) / dayMs) + 1;
    days += d;
    if (!longest || d > longest.days) longest = { days: d, journey: j };
  }
  const area = [...cset].reduce((s, iso) => s + (countries ? areaOf(countries, facts, iso) : 0), 0);
  const un = [...cset].filter((iso) => facts?.countries?.[iso]?.un || iso === "VA" || iso === "PS").length;

  // per year: journeys and countries seen for the first time
  const firstSeen = new Map();
  for (const j of js) if (j.from) for (const v of j.visits) if (v.place.country && !firstSeen.has(v.place.country)) firstSeen.set(v.place.country, j.from.slice(0, 4));
  const years = new Map();
  for (const j of js) if (j.from) { const y = j.from.slice(0, 4); const e = years.get(y) || { year: y, trips: 0, newCountries: 0 }; e.trips++; years.set(y, e); }
  for (const y of firstSeen.values()) { const e = years.get(y); if (e) e.newCountries++; }
  const perYear = [...years.values()].sort((a, b) => a.year.localeCompare(b.year));

  const perPerson = people.map((person) => {
    const mine = visits.filter((v) => v.people.includes(person.id));
    const d = distance(mine, home);
    return {
      person, countries: new Set(mine.map((v) => v.place.country).filter(Boolean)).size,
      regions: new Set(mine.map((v) => v.place.region).filter(Boolean)).size,
      cities: new Set(mine.filter((v) => v.place.level === "city").map((v) => `${v.place.name}|${v.place.country}`)).size,
      flightKm: d.flight, visits: mine.length,
    };
  });
  // countries where everyone shown was there together on one visit
  const together = people.length > 1 ? new Set(visits.filter((v) => people.every((p) => v.people.includes(p.id))).map((v) => v.place.country).filter(Boolean)).size : null;

  const dated = visits.filter((v) => v.from).sort((a, b) => a.from.localeCompare(b.from));
  return {
    countries: cset, countryCount: cset.size, unCount: un, worldPct: un / WORLD_COUNTRIES,
    areaKm2: area, areaPct: area / LAND_KM2,
    regions: rset, cities: cityset, continents: perContinent,
    topCountry: topCountry ? { iso: topCountry[0], trips: topCountry[1] } : null,
    topContinent: topContinent ? { name: topContinent[0], countries: topContinent[1].countries.size, days: topContinent[1].days } : null,
    flightKm, flightMiles: flightKm / KM_PER_MILE, byMode: dist, aroundEarth: flightKm / EQUATOR_KM, moonPct: flightKm / MOON_KM,
    languages: [...langs], currencies: [...curr].sort(),
    farthest, extremes: { north, south, east, west }, hemispheres: hemi,
    days, longest, journeys: js.length, first: dated[0] || null, last: dated[dated.length - 1] || null,
    perYear, perPerson, together,
  };
}
