// Map data and place lookups. Data under ../../data (built by scripts/build-travel-geo.mjs from Natural Earth,
// public domain, and mledoze/countries, ODbL): countries (50m), regions (admin-1, 10m simplified, loaded only
// when needed), cities (populated places, ~7300), facts per country (area, languages, currencies, UN member).
// d3-geo and topojson-client are vendored in ../../vendor/geo.min.js (ISC).

import { geoPath, geoNaturalEarth1, geoContains, geoDistance, geoCentroid, geoBounds, geoArea, geoCircle, geoGraticule10, feature, mesh } from "../../vendor/geo.min.js";

export { geoPath, geoCircle, geoDistance, geoCentroid };
export const EARTH_KM = 6371.0088;
export const kmBetween = (a, b) => geoDistance([a.lon, a.lat], [b.lon, b.lat]) * EARTH_KM;

const url = (f) => new URL(`../../data/${f}`, import.meta.url).href;
const getJson = async (f) => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json(); };
const once = (fn) => { let p = null; return () => (p ||= fn().catch((e) => { p = null; throw e; })); };

/** Lower case without accents, for search. */
export const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ß/g, "ss").trim();

// A ring wound the wrong way makes d3 read the polygon as "the whole globe minus it" (one Maldives region in the
// Natural Earth data): turn such features around before use.
function rewind(f) {
  if (geoArea(f) <= 2 * Math.PI) return f;
  const g = f.geometry;
  if (g.type === "Polygon") g.coordinates = g.coordinates.map((r) => r.slice().reverse());
  else if (g.type === "MultiPolygon") g.coordinates = g.coordinates.map((p) => p.map((r) => r.slice().reverse()));
  return f;
}

function withBox(f) {
  rewind(f);
  const [[w, s], [e, n]] = geoBounds(f);
  f.box = { w, s, e, n, wraps: w > e };
  return f;
}
const inBox = (b, lon, lat) => lat >= b.s - 0.01 && lat <= b.n + 0.01 && (b.wraps ? lon >= b.w || lon <= b.e : lon >= b.w - 0.01 && lon <= b.e + 0.01);

export const loadCountries = once(async () => {
  const topo = await getJson("countries.topo.json");
  const obj = topo.objects[Object.keys(topo.objects)[0]];
  const fc = feature(topo, obj);
  const features = fc.features.map((f) => withBox({ type: "Feature", id: f.id, properties: f.properties, geometry: f.geometry }));
  const byId = new Map();
  for (const f of features) { if (!byId.has(f.id)) byId.set(f.id, []); byId.get(f.id).push(f); }
  const borders = mesh(topo, obj, (a, b) => a !== b);
  return { features, byId, borders };
});

export const loadRegions = once(async () => {
  const topo = await getJson("regions.topo.json");
  const obj = topo.objects[Object.keys(topo.objects)[0]];
  const fc = feature(topo, obj);
  const features = fc.features.map((f) => withBox({ type: "Feature", id: f.id, properties: f.properties, geometry: f.geometry }));
  const byId = new Map(features.map((f) => [f.id, f]));
  const byCountry = new Map();
  for (const f of features) { const c = f.properties.c; if (!byCountry.has(c)) byCountry.set(c, []); byCountry.get(c).push(f); }
  const borders = mesh(topo, obj, (a, b) => a !== b);
  return { features, byId, byCountry, borders };
});

export const loadCities = once(async () => {
  const rows = await getJson("cities.json");
  return rows.map(([name, country, region, lat, lon, pop]) => ({ name, country, region, lat, lon, pop, key: fold(name) }));
});

export const loadFacts = once(() => getJson("facts.json"));

/** Everything the map needs at start (regions come later). */
export async function loadBase() {
  const [countries, facts] = await Promise.all([loadCountries(), loadFacts()]);
  return { countries, facts };
}

// ── projection ──

export const MAP_W = 1000;
export function makeProjection() {
  const projection = geoNaturalEarth1().fitExtent([[6, 6], [MAP_W - 6, 520 - 6]], { type: "Sphere" });
  const path = geoPath(projection);
  const [[, y0], [, y1]] = path.bounds({ type: "Sphere" });
  return { projection, path, width: MAP_W, height: Math.ceil(y1 + y0), sphere: path({ type: "Sphere" }), graticule: path(geoGraticule10()) };
}

// ── names ──

let regionNames = {};
try { regionNames = { en: new Intl.DisplayNames(["en"], { type: "region" }), de: new Intl.DisplayNames(["de"], { type: "region" }) }; } catch { /* old browser */ }

/** Name of a country by ISO code in the interface language. */
export function countryName(countries, iso, lang = "en") {
  const f = countries?.byId.get(iso)?.[0];
  if (lang === "de" && f?.properties.de) return f.properties.de;
  if (f?.properties.n) return f.properties.n;
  try { return regionNames[lang]?.of(iso) || iso; } catch { return iso; }
}
export const regionLabel = (f, lang = "en") => (lang === "de" && f?.properties.de) || f?.properties.n || "";

export function languageName(facts, code, lang = "en") {
  try {
    const n = new Intl.DisplayNames([lang], { type: "language" }).of(code);
    if (n && n !== code && !/^[a-z]{2,3}$/.test(n)) return n;
  } catch { /* unknown code */ }
  return facts?.languages?.[code] || code;
}

export const continentOf = (countries, iso) => countries?.byId.get(iso)?.[0]?.properties.ct || "";

// ── lookups ──

export function countryAt(countries, lon, lat) {
  for (const f of countries.features) if (inBox(f.box, lon, lat) && geoContains(f, [lon, lat])) return f.id;
  return "";
}
export function regionAt(regions, lon, lat, country = "") {
  const list = country && regions.byCountry.get(country) ? regions.byCountry.get(country) : regions.features;
  for (const f of list) if (inBox(f.box, lon, lat) && geoContains(f, [lon, lat])) return f;
  if (list !== regions.features) for (const f of regions.features) if (inBox(f.box, lon, lat) && geoContains(f, [lon, lat])) return f;
  return null;
}
// centroid per feature, for the nearest-region fallback (coastal points can fall just outside the simplified shapes)
const centroids = new WeakMap();
const centroidOf = (f) => { if (!centroids.has(f)) centroids.set(f, geoCentroid(f)); return centroids.get(f); };
export function nearestRegion(regions, lon, lat, country = "", maxKm = 400) {
  const list = (country && regions.byCountry.get(country)) || regions.features;
  let best = null, bd = Infinity;
  for (const f of list) {
    const b = f.box;
    if (!b.wraps && (lat < b.s - 3 || lat > b.n + 3 || lon < b.w - 4 || lon > b.e + 4)) continue;
    const c = centroidOf(f);
    const d = geoDistance(c, [lon, lat]) * EARTH_KM;
    if (d < bd) { bd = d; best = f; }
  }
  return best && bd <= maxKm ? best : null;
}

/** Nearest city within maxKm (default 40), or null. */
export function nearestCity(cities, lon, lat, maxKm = 40) {
  let best = null, bd = Infinity;
  for (const c of cities) {
    if (Math.abs(c.lat - lat) > 1.2) continue;
    const d = kmBetween({ lon, lat }, c);
    if (d < bd) { bd = d; best = c; }
  }
  return best && bd <= maxKm ? { ...best, km: bd } : null;
}

/** A full place for a point: country, region and the nearest city (data = { countries, regions, cities }). */
export function locatePlace({ countries, regions, cities }, lon, lat, name = "") {
  const city = nearestCity(cities, lon, lat);
  let country = countryAt(countries, lon, lat) || city?.country || "";
  let reg = regionAt(regions, lon, lat, country);
  if (!reg || (country && reg.properties.c !== country)) reg = nearestRegion(regions, lon, lat, country) || reg;
  if (!country) country = reg?.properties.c || "";
  const iso = country;
  return {
    name: name || city?.name || reg?.properties.n || countryName(countries, iso) || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    lat: +lat.toFixed(4), lon: +lon.toFixed(4), country: iso, region: reg?.id || "", regionName: reg?.properties.n || "",
    level: name || city ? "city" : reg ? "region" : "country",
  };
}
export const loadLookup = async () => { const [countries, regions, cities] = await Promise.all([loadCountries(), loadRegions(), loadCities()]); return { countries, regions, cities }; };
export async function placeAt(lon, lat, { name = "" } = {}) { return locatePlace(await loadLookup(), lon, lat, name); }

/** Place search over countries, regions and cities. → [{ kind, label, sub, place, score }] */
export async function searchPlaces(q, lang = "en", limit = 12) {
  const k = fold(q);
  if (k.length < 2) return [];
  const [countries, regions, cities] = await Promise.all([loadCountries(), loadRegions(), loadCities()]);
  const hits = [];
  const score = (name) => { const n = fold(name); return n === k ? 0 : n.startsWith(k) ? 1 : n.includes(` ${k}`) || n.includes(`-${k}`) ? 2 : n.includes(k) ? 3 : 9; };
  const seen = new Set();
  for (const [iso, fs] of countries.byId) {
    const f = fs[0];
    const s = Math.min(score(f.properties.n), score(f.properties.de || ""), score(countryName(countries, iso, lang)));
    if (s > 3) continue;
    const c = geoCentroid(fs.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a)));
    hits.push({ kind: "country", label: countryName(countries, iso, lang), sub: continentOf(countries, iso), score: s - 0.5,
      place: { name: countryName(countries, iso, "en"), lat: +c[1].toFixed(4), lon: +c[0].toFixed(4), country: iso, region: "", regionName: "", level: "country" } });
  }
  for (const f of regions.features) {
    const s = Math.min(score(f.properties.n), score(f.properties.de || ""));
    if (s > 2) continue;
    const c = geoCentroid(f);
    hits.push({ kind: "region", label: regionLabel(f, lang), sub: countryName(countries, f.properties.c, lang), score: s + 0.2,
      place: { name: f.properties.n, lat: +c[1].toFixed(4), lon: +c[0].toFixed(4), country: f.properties.c, region: f.id, regionName: f.properties.n, level: "region" } });
  }
  for (const c of cities) {
    const s = c.key === k ? 0 : c.key.startsWith(k) ? 1 : c.key.includes(k) ? 3 : 9;
    if (s > 3) continue;
    const id = `${c.key}|${c.country}|${c.region}`;
    if (seen.has(id)) continue;
    seen.add(id);
    hits.push({ kind: "city", label: c.name, sub: [c.region, countryName(countries, c.country, lang)].filter(Boolean).join(" · "), score: s - Math.min(0.9, Math.log10(c.pop + 1) / 10), city: c });
  }
  hits.sort((a, b) => a.score - b.score);
  const out = hits.slice(0, limit);
  for (const h of out) if (h.kind === "city") {
    let reg = regionAt(regions, h.city.lon, h.city.lat, h.city.country);
    if (!reg || reg.properties.c !== h.city.country) reg = nearestRegion(regions, h.city.lon, h.city.lat, h.city.country) || reg;
    h.place = { name: h.city.name, lat: h.city.lat, lon: h.city.lon, country: h.city.country, region: reg?.id || "", regionName: reg?.properties.n || h.city.region || "", level: "city" };
  }
  return out;
}

/** Area of a country in km² (facts first, else from the shape). */
export function areaOf(countries, facts, iso) {
  const a = facts?.countries?.[iso]?.a;
  if (a) return a;
  return (countries.byId.get(iso) || []).reduce((s, f) => s + geoArea(f) * EARTH_KM * EARTH_KM, 0);
}
