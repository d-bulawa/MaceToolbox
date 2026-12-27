// In-memory server for ?mock=1 (tests, screenshots): the starter sets with drawn pictures and self-drawn booklets,
// nothing is fetched from LEGO. &state=empty (no sets), loading (never answers), offline, auth, nopdf (booklets fail).
import { TransportError } from "./errors.js";
import { STARTER, OWNED } from "./starter.js";
import { samplePdf } from "./sample-pdf.js";
import { emptyMap, normalizeMap } from "../model/book.js";
import { matches } from "../model/view.js";

export function mockTransport({ state = "", delay = 60 } = {}) {
  let map = emptyMap(), version = 1;
  if (state !== "empty") {
    STARTER.filter((s) => OWNED.includes(s.id) || ["60320", "60373", "60367"].includes(s.id)).forEach((s, i) => { map.sets[s.id] = { ...s, fav: ["60419", "60317", "60367"].includes(s.id), built: ["60312", "60415"].includes(s.id), added: 100 - i, updatedAt: 1 }; });
    map = normalizeMap(map);
  } else map.sets["99999"] = { id: "99999", deleted: true, updatedAt: 1 };   // a tombstone: nothing is added at the start
  const gate = async () => {
    if (state === "loading") await new Promise(() => {});
    await new Promise((r) => setTimeout(r, delay));
    if (state === "offline") throw new TransportError("offline");
    if (state === "auth") throw new TransportError("auth", "Home Assistant rejected the token");
  };
  return {
    kind: "mock",
    async health() { await gate(); return { ok: true, auth: "homeassistant" }; },
    async whoami() { await gate(); return { name: "Demo" }; },
    async load() { await gate(); return { map: structuredClone(map), version: String(version) }; },
    async save(next, v) {
      await gate();
      if (String(v) !== String(version)) throw new TransportError("conflict", "Changed elsewhere", { map: structuredClone(map), version: String(version) });
      map = structuredClone(next); version++;
      return String(version);
    },
    async search(q) { await gate(); return STARTER.filter((s) => matches(s, q)); },
    async lookup(num) { await gate(); const s = STARTER.find((x) => x.id === num); if (!s) throw new TransportError("error", "Set not found"); return s; },
    image: async () => { throw new TransportError("error", "drawn"); },
    cover: async () => { throw new TransportError("error", "drawn"); },
    pdf: (num, book) => { if (state === "nopdf") throw new TransportError("error", "No booklet"); const n = Number(book) % 5; return { data: samplePdf({ steps: 8 + n, spread: n % 2 === 0 }) }; },
  };
}
