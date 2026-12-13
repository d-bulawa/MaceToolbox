// In-memory server for ?mock=1 and the Pages demo (config.json { "demo": true }): invented sample kit, nothing
// leaves the page. &state=empty (empty kit), loading (never answers), offline (server unreachable: the device
// copy keeps working and changes wait), auth (token rejected).
import { TransportError } from "./errors.js";
import { sampleKit, sampleTexts } from "./sample.js";
import { normalizeKit, emptyKit } from "../model/kit.js";

export function mockTransport({ state = "", delay = 120, now = Date.now(), defaults = {} } = {}) {
  let kit = state === "empty" ? emptyKit() : normalizeKit(sampleKit(now, defaults));
  let version = 1, n = 0;
  let offline = state === "offline";
  const blobs = new Map();
  // the texts of the sample documents (knowledge base)
  if (state !== "empty") for (const [id, text] of Object.entries(sampleTexts())) blobs.set(id, new Blob([JSON.stringify(text)], { type: "text/plain" }));
  const wait = () => new Promise((r) => setTimeout(r, delay));
  const gate = async () => {
    if (state === "loading") await new Promise(() => {});
    await wait();
    if (offline) throw new TransportError("offline");
    if (state === "auth") throw new TransportError("auth", "Home Assistant rejected the token");
  };
  return {
    kind: "mock",
    setOffline(v) { offline = !!v; },
    async health() { await gate(); return { ok: true, auth: "homeassistant" }; },
    async whoami() { await gate(); return { name: "Demo" }; },
    async load() { await gate(); return { kit: structuredClone(kit), version: String(version) }; },
    async save(next, v) {
      await gate();
      if (String(v) !== String(version)) throw new TransportError("conflict", "Changed elsewhere", { kit: structuredClone(kit), version: String(version) });
      kit = structuredClone(next); version++;
      return String(version);
    },
    async upload(blob) { await wait(); const id = `m${++n}`; blobs.set(id, blob); return { id }; },
    async fileText(id) { await wait(); const b = blobs.get(id); if (!b) throw new TransportError("error", "File not found"); return b.text(); },
    async fileBytes(id) { await wait(); const b = blobs.get(id); if (!b) throw new TransportError("error", "File not found"); return new Uint8Array(await b.arrayBuffer()); },
    async fileUrl(id) { const b = blobs.get(id); if (!b) throw new TransportError("error", "File not found"); return URL.createObjectURL(b); },
    /** tests: what the server holds */
    peek() { return { kit: structuredClone(kit), version: String(version) }; },
    /** tests: someone else changes the server */
    poke(fn) { kit = fn(structuredClone(kit)); version++; },
  };
}
