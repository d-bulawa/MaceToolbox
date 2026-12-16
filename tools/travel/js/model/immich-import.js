// Visits from Immich photos (pure, unit tested). For every person linked to an Immich person, the photos with
// GPS where that person is recognised become stays: photos in time order at the same place (nearest city, else
// region, else country) with at most 3 days between them. Stays of several people at the same place that overlap
// become one visit with all of them. Photos near home (homeRadiusKm) are skipped, as are stays with fewer than
// MIN_PHOTOS photos (stray GPS tags).
//
//   stays = staysOf(personId, assets, { locate, home, homeRadiusKm })   assets: [{ id, date, lat, lon }]
//   candidates = mergeStays([...stays of all people])
//   result = applyCandidates(map, candidates, now) → { added: [ids], updated: [ids] } (mutates map)

import { kmBetween } from "./geo.js";
import { newId, normVisit } from "./travel.js";

export const MIN_PHOTOS = 2;
export const GAP_DAYS = 3;
const dayMs = 864e5;
const dayOf = (iso) => String(iso || "").slice(0, 10);
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / dayMs;

/** locate(lon, lat) → place { name, lat, lon, country, region, regionName, level } (cached per ~5 km cell). */
export function cachedLocate(locate) {
  const cache = new Map();
  return (lon, lat) => {
    const key = `${Math.round(lon * 20)}:${Math.round(lat * 20)}`;
    if (!cache.has(key)) cache.set(key, locate(lon, lat));
    return cache.get(key);
  };
}
export const placeKeyOf = (p) => `${p.country}|${p.level === "city" ? p.name.toLowerCase() : p.region || ""}`;

export function staysOf(personId, assets, { locate, home = null, homeRadiusKm = 30 }) {
  const pts = assets.filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon) && (a.lat || a.lon) && a.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const stays = [];
  let cur = null;
  for (const a of pts) {
    if (home && Number.isFinite(home.lat) && kmBetween(home, a) <= homeRadiusKm) continue;
    const place = locate(a.lon, a.lat);
    if (!place || !place.country) continue;
    const key = placeKeyOf(place);
    const d = dayOf(a.date);
    if (cur && cur.placeKey === key && daysBetween(cur.to, d) <= GAP_DAYS) { cur.to = d; cur.assets.push(a.id); continue; }
    cur = { placeKey: key, place, from: d, to: d, assets: [a.id], people: [personId] };
    stays.push(cur);
  }
  return stays.filter((s) => s.assets.length >= MIN_PHOTOS);
}

const overlaps = (a, b, slack = 1) => daysBetween(a.to || a.from, b.from) <= slack && daysBetween(b.to || b.from, a.from) <= slack;

/** Merge stays of several people (same place, overlapping days) into candidates. */
export function mergeStays(stays) {
  const out = [];
  for (const s of [...stays].sort((a, b) => a.from.localeCompare(b.from))) {
    const hit = out.find((c) => c.placeKey === s.placeKey && overlaps(c, s));
    if (hit) {
      if (s.from < hit.from) hit.from = s.from;
      if (s.to > hit.to) hit.to = s.to;
      hit.people = [...new Set([...hit.people, ...s.people])];
      hit.assets = [...new Set([...hit.assets, ...s.assets])];
    } else out.push({ ...s, people: [...s.people], assets: [...s.assets] });
  }
  for (const c of out) c.key = `im:${c.placeKey}:${c.from}`;
  return out;
}

/** Add new candidates, update the ones found earlier; deleted (dismissed) ones never come back. Mutates map. */
export function applyCandidates(map, candidates, now = Date.now()) {
  const added = [], updated = [];
  const visits = Object.values(map.visits).filter((v) => !v.deleted);
  const dismissed = Object.values(map.dismissed || {});
  for (const c of candidates) {
    if (dismissed.some((d) => d.placeKey === c.placeKey && overlaps(d, c))) continue;
    const same = visits.find((v) => v.place && placeKeyOf(v.place) === c.placeKey && (v.from ? overlaps(v, c) : v.key === c.key));
    if (same) {
      const next = { ...same, people: [...new Set([...same.people, ...c.people])], photos: Math.max(same.photos || 0, c.assets.length) };
      if (!next.assets?.length) next.assets = c.assets.slice(0, 8);
      if (same.source === "immich" && !same.edited) { next.from = c.from < same.from ? c.from : same.from; next.to = c.to > (same.to || "") ? c.to : same.to; next.assets = c.assets.slice(0, 8); }
      if (JSON.stringify(next) !== JSON.stringify(same)) { map.visits[same.id] = normVisit({ ...next, updatedAt: same.updatedAt }); updated.push(same.id); }
      continue;
    }
    const id = newId("v");
    map.visits[id] = normVisit({ id, people: c.people, place: { ...c.place }, from: c.from, to: c.to, transport: "auto", assets: c.assets.slice(0, 8), photos: c.assets.length, source: "immich", key: c.key, albums: [], note: "" });
    visits.push(map.visits[id]);
    added.push(id);
  }
  return { added, updated, at: now };
}

/** Remember a deleted Immich visit so the next sync does not add it again. */
export function dismissEntry(v) {
  const id = v.key || `im:${placeKeyOf(v.place)}:${v.from}`;
  return { id, placeKey: placeKeyOf(v.place), from: v.from, to: v.to || v.from, at: Date.now() };
}
