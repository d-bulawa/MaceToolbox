// In-memory server for ?mock=1 and the Pages demo (config.json { "demo": true }): invented sample travels, nothing
// leaves the page. &state=empty (no visits), loading (never answers), offline (server unreachable: the device
// copy keeps working and changes wait), auth (token rejected). Also answers the Immich proxy with sample photos.
import { TransportError } from "./errors.js";
import { SAMPLE_PEOPLE, SAMPLE_HOME, SAMPLE_VISITS, SAMPLE_PHOTOS, SAMPLE_ALBUMS } from "./sample.js";
import { emptyMap, normalizeMap, normPerson, normVisit } from "../model/travel.js";
import { placeAt } from "../model/geo.js";

export async function sampleMap() {
  const map = emptyMap();
  SAMPLE_PEOPLE.forEach(([id, name, color], i) => { map.people[id] = normPerson({ id, name, color, order: i, immichId: `im-${id.slice(1)}`, immichName: name, updatedAt: 1 }); });
  let n = 0;
  for (const [name, lat, lon, from, to, people, transport, note] of SAMPLE_VISITS) {
    const id = `s${++n}`;
    const place = await placeAt(lon, lat, { name });
    map.visits[id] = normVisit({ id, people: people.split(" "), place, from, to, transport, note: note || "", updatedAt: 1, photos: 0 });
  }
  map.visits.s9.albums = [{ id: "al2", name: "Portugal Easter" }];
  map.meta.main = { id: "main", home: await placeAt(SAMPLE_HOME.lon, SAMPLE_HOME.lat, { name: SAMPLE_HOME.name }), homeRadiusKm: 30, updatedAt: 1 };
  return map;
}

export function mockTransport({ state = "", delay = 120 } = {}) {
  let map = null, version = 1;
  const ready = (async () => {
    map = state === "empty" ? emptyMap() : normalizeMap(await sampleMap());
    if (state === "empty") SAMPLE_PEOPLE.forEach(([id, name, color], i) => { map.people[id] = normPerson({ id, name, color, order: i, updatedAt: 1 }); });
  })();
  let offline = state === "offline";
  const wait = () => new Promise((r) => setTimeout(r, delay));
  const gate = async () => {
    if (state === "loading") await new Promise(() => {});
    await ready;
    await wait();
    if (offline) throw new TransportError("offline");
    if (state === "auth") throw new TransportError("auth", "Home Assistant rejected the token");
  };
  return {
    kind: "mock",
    setOffline(v) { offline = !!v; },
    async health() { await gate(); return { ok: true, auth: "homeassistant", immich: true }; },
    async whoami() { await gate(); return { name: "Demo" }; },
    async load() { await gate(); return { map: structuredClone(map), version: String(version) }; },
    async save(next, v) {
      await gate();
      if (String(v) !== String(version)) throw new TransportError("conflict", "Changed elsewhere", { map: structuredClone(map), version: String(version) });
      map = structuredClone(next); version++;
      return String(version);
    },
  };
}

/** Sample Immich with the same interface as data/immich.js. */
export function mockImmich() {
  const people = { pa: "im-a", pb: "im-b", pc: "im-c" };
  const shade = (seed) => {
    const hue = (seed * 47) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 70%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 45% 38%)"/></linearGradient></defs><rect width="60" height="60" fill="url(#g)"/><circle cx="44" cy="16" r="7" fill="hsl(45 90% 85%)"/><path d="M0 46 L18 30 L30 40 L42 28 L60 44 V60 H0Z" fill="hsl(${(hue + 80) % 360} 30% 25%)"/></svg>`;
    return new Blob([svg], { type: "image/svg+xml" });
  };
  const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  return {
    configured: true, mock: true, url: "",
    async version() { return { major: 2, minor: 4, patch: 0 }; },
    async searchPeople(name) { await wait(); return [["im-a", "Alex"], ["im-b", "Sam"], ["im-c", "Mia"]].filter(([, n]) => n.toLowerCase().includes(String(name).toLowerCase())).map(([id, n]) => ({ id, name: n })); },
    async placesOf(personId, onPage) {
      await wait(400);
      const pid = Object.keys(people).find((k) => people[k] === personId);
      const out = [];
      SAMPLE_PHOTOS.forEach(([lat, lon, date, who, count], t) => {
        if (!who.split(" ").includes(pid)) return;
        for (let i = 0; i < count; i++) {
          const d = new Date(Date.parse(date) + Math.floor(i / 12) * 864e5 + i * 3600e3).toISOString();
          out.push({ id: `as-${t}-${i}`, date: d, lat: lat + ((i % 7) - 3) * 0.004, lon: lon + ((i % 5) - 2) * 0.004 });
        }
      });
      onPage?.(out.length);
      return out;
    },
    async albums() { await wait(); return SAMPLE_ALBUMS.map(([id, name, start]) => ({ id, name, count: 40, start, end: "" })); },
    async albumsFor(assetId) { await wait(60); const t = Number(String(assetId).split("-")[1]); return t <= 1 ? [{ id: "al1", name: "Greece 2026", count: 77 }] : t === 2 ? [{ id: "al2", name: "Portugal Easter", count: 64 }] : []; },
    async thumb(assetId) { await wait(80); return URL.createObjectURL(shade([...String(assetId)].reduce((s, c) => s + c.charCodeAt(0), 0))); },
    async personThumb(id) { return URL.createObjectURL(shade(id.length * 13)); },
    webAlbum() { return null; },
    webAsset() { return null; },
    linkFor(personId) { return people[personId] || ""; },
  };
}
