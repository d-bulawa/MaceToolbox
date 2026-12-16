// What is scratched free at each level (pure, unit tested): for every country, region and city the people who
// were there and the visits behind it. Input: visits already cut to the visible people (travel.visibleVisits).

import { fold } from "./geo.js";

export const cityKey = (p) => `${p.country}|${fold(p.name)}`;

export function scratchIndex(visits) {
  const countries = new Map(), regions = new Map(), cities = new Map();
  const add = (m, k, v, extra) => {
    if (!k) return;
    let e = m.get(k);
    if (!e) { e = { people: new Set(), visits: [], ...extra }; m.set(k, e); }
    v.people.forEach((p) => e.people.add(p));
    e.visits.push(v);
  };
  for (const v of visits) {
    const p = v.place;
    add(countries, p.country, v);
    add(regions, p.region, v);
    if (p.level === "city" && Number.isFinite(p.lat) && Number.isFinite(p.lon)) add(cities, cityKey(p), v, { place: p });
  }
  return { countries, regions, cities };
}

/** Stable key of a set of people (sorted ids), for the stripe patterns. */
export const peopleKey = (set, order) => [...set].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0) || a.localeCompare(b)).join("+");
