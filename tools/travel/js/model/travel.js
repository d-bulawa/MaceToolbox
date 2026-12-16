// The travel map document (pure, unit tested). Stored as one JSON document in travel-api
// (family-api/server.mjs with MACE_COLLECTION=travel) and on the device (IndexedDB). Every section is a map
// id → entry with its own updatedAt, so devices merge entry by entry (data/sync.js). Deleted entries stay as
// tombstones ({ id, deleted: true }) so other devices learn of the delete.
//
//   people:    { id, name, color (1..7 = --chart-N), immichId, immichName, order }
//   visits:    { id, people: [personId], place, from, to, transport, note, albums: [{ id, name }],
//                assets: [immich asset ids, a few for thumbnails], photos (count), source: manual|immich, key, edited }
//   place:     { name, lat, lon, country (ISO 3166-1 alpha-2), region (Natural Earth adm1 code), regionName,
//                level: city|region|country }
//   meta.main: { id: "main", home: place | null, homeRadiusKm, lastImmichSync }
//   dismissed: { id: key, at }   Immich suggestions the user deleted (never added again)

export const SECTIONS = ["people", "visits", "meta", "dismissed"];
export const TRANSPORTS = ["auto", "flight", "car", "train", "ship"];
export const LEVELS = ["city", "region", "country"];
export const COLORS = 7;

export const emptyMap = () => ({ schema: 1, people: {}, visits: {}, meta: {}, dismissed: {} });

const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
const str = (x, n = 200) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x) => (Number.isFinite(Number(x)) && x !== null && x !== "" ? Number(x) : null);
const day = (x) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");

export function newId(prefix = "v") {
  const r = typeof crypto !== "undefined" && crypto.getRandomValues ? [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("") : Math.random().toString(16).slice(2, 14);
  return `${prefix}${Date.now().toString(36)}${r}`;
}

export function normPlace(p) {
  if (!obj(p)) return null;
  const lat = num(p.lat), lon = num(p.lon);
  const level = ["city", "region", "country"].includes(p.level) ? p.level : "city";
  return {
    name: str(p.name, 120), lat, lon, country: str(p.country, 8).toUpperCase(), region: str(p.region, 24),
    regionName: str(p.regionName, 120), level,
  };
}

export function normVisit(v) {
  if (v.deleted) return { id: v.id, deleted: true, ...(v.updatedAt ? { updatedAt: v.updatedAt } : {}) };
  let from = day(v.from), to = day(v.to);
  if (from && to && to < from) [from, to] = [to, from];
  return {
    id: v.id, people: Array.isArray(v.people) ? [...new Set(v.people.filter((x) => typeof x === "string"))] : [],
    place: normPlace(v.place) || { name: "", lat: null, lon: null, country: "", region: "", regionName: "", level: "country" },
    from, to: to || "", transport: TRANSPORTS.includes(v.transport) ? v.transport : "auto", note: str(v.note, 2000),
    albums: Array.isArray(v.albums) ? v.albums.filter((a) => obj(a) && typeof a.id === "string").slice(0, 20).map((a) => ({ id: a.id, name: str(a.name, 120) })) : [],
    assets: Array.isArray(v.assets) ? v.assets.filter((a) => typeof a === "string").slice(0, 8) : [],
    photos: Math.max(0, Math.round(num(v.photos) || 0)), source: v.source === "immich" ? "immich" : "manual",
    key: str(v.key, 200), edited: !!v.edited, ...(v.updatedAt ? { updatedAt: v.updatedAt } : {}),
  };
}

export function normPerson(p) {
  if (p.deleted) return { id: p.id, deleted: true, ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}) };
  const c = Math.round(num(p.color) || 1);
  return {
    id: p.id, name: str(p.name, 60) || "?", color: Math.min(COLORS, Math.max(1, c)), immichId: str(p.immichId, 64), immichName: str(p.immichName, 120),
    order: num(p.order) ?? 0, ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}),
  };
}

export function normalizeMap(m) {
  const out = emptyMap();
  if (!obj(m)) return out;
  for (const sec of SECTIONS) {
    for (const [id, x] of Object.entries(obj(m[sec]) ? m[sec] : {})) {
      if (!obj(x)) continue;
      const e = { ...x, id };
      out[sec][id] = sec === "visits" ? normVisit(e) : sec === "people" ? normPerson(e) : e;
    }
  }
  return out;
}

export const live = (section) => Object.values(section || {}).filter((x) => x && !x.deleted);
export const peopleOf = (map) => live(map.people).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
export const visitsOf = (map) => live(map.visits);
export const metaOf = (map) => ({ home: null, homeRadiusKm: 30, lastImmichSync: 0, ...(map.meta?.main && !map.meta.main.deleted ? map.meta.main : {}), id: "main" });

/** Visits seen through the visible layers: only those with at least one visible person; people cut to the visible ones. */
export function visibleVisits(map, visible) {
  const on = visible instanceof Set ? visible : new Set(visible);
  const out = [];
  for (const v of visitsOf(map)) {
    const people = v.people.filter((p) => on.has(p) && map.people[p] && !map.people[p].deleted);
    if (people.length) out.push({ ...v, people });
  }
  return out;
}

/** Seed people from a list of names (first start). */
export function seedPeople(map, names = []) {
  names.forEach((name, i) => {
    const id = newId("p");
    map.people[id] = normPerson({ id, name, color: (i % COLORS) + 1, order: i });
  });
  return map;
}

/** The next colour no live person uses yet. */
export function freeColor(map) {
  const used = new Set(live(map.people).map((p) => p.color));
  for (let c = 1; c <= COLORS; c++) if (!used.has(c)) return c;
  return (live(map.people).length % COLORS) + 1;
}

/** Days of a visit (inclusive), 1 when only one date is known, 0 without dates. */
export function daysOf(v) {
  if (!v.from) return 0;
  if (!v.to) return 1;
  return Math.max(1, Math.round((Date.parse(v.to) - Date.parse(v.from)) / 864e5) + 1);
}
