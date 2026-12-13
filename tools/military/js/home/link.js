// Link to Mace Home Storage (Dennis, 2026-12-13): a storage place of Mace Military may point to a storage pin of
// Mace Home (place.storageRef = { kind: "home-pin", id, name }). The user either picks an existing pin or creates
// a new one; a new pin goes into the house's list "storagePending" (no floor, no position yet) and Mace Home shows
// it in Place Pins → Storage as a pin still to place. Military never stores the house plan, only the pin id and name.
//
// Interface (http and mock): list() → [{ id, name, kind, placed }]   create({ name, kind }) → { id, name }
// The house lives in home-api (gateway path /home-api, the same Home Assistant token as Military).
import { serviceBase } from "../../../shared/net.js";
import { TransportError } from "../data/errors.js";
import { newId } from "../model/ids.js";

const HOME_KINDS = { cabinet: "cabinet", shelf: "shelf", box: "box", backpack: "other", bag: "other", room: "other", vehicle: "other", other: "other" };
export const homeKind = (k) => HOME_KINDS[k] || "other";

const pinsOf = (house) => [
  ...(Array.isArray(house?.storage) ? house.storage : []).map((p) => ({ id: String(p.id), name: String(p.name || ""), kind: p.kind || "other", placed: true })),
  ...(Array.isArray(house?.storagePending) ? house.storagePending : []).map((p) => ({ id: String(p.id), name: String(p.name || ""), kind: p.kind || "other", placed: false })),
].filter((p) => p.id);

export function httpHomeLink({ base, token }) {
  const svc = serviceBase(base);
  async function call(path, opts = {}) {
    if (!svc) throw new TransportError("unconfigured");
    if (svc.blocked) throw new TransportError("insecure");
    let res;
    try { res = await fetch(svc.http + path, { ...opts, headers: { ...(opts.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, credentials: "omit", cache: "no-store" }); }
    catch { throw new TransportError("offline"); }
    if (res.status === 401 || res.status === 403) throw new TransportError("auth");
    if (res.status >= 502 && res.status <= 504) throw new TransportError("offline");
    return res;
  }
  async function load() {
    const r = await call("/api/house");
    if (!r.ok) throw new TransportError("error", `HTTP ${r.status}`);
    return { house: await r.json(), version: (r.headers.get("ETag") || "0").replace(/"/g, "") };
  }
  return {
    kind: "http",
    async list() { return pinsOf((await load()).house); },
    async create({ name, kind }) {
      const pin = { id: newId("st"), name: String(name).slice(0, 120), kind: homeKind(kind), items: [], from: "military" };
      for (let i = 0; i < 3; i++) {
        const { house, version } = await load();
        house.storagePending = [...(Array.isArray(house.storagePending) ? house.storagePending : []), pin];
        const r = await call("/api/house", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${version}"`, "X-Home-User": "Mace Military" },
          body: JSON.stringify({ house, changes: [{ summary: "Storage pin added from Mace Military (to place)" }] }) });
        if (r.status === 409) continue;
        if (!r.ok) throw new TransportError("error", `HTTP ${r.status}`);
        return { id: pin.id, name: pin.name };
      }
      throw new TransportError("error", "The house was changed elsewhere several times");
    },
  };
}

/** Sample pins for ?mock=1 and the demo (matches the storageRefs in data/sample.js). */
export function mockHomeLink({ delay = 80, state = "" } = {}) {
  const pins = [
    { id: "st-demo-1", name: "Kellerregal", kind: "shelf", placed: true },
    { id: "st-demo-2", name: "Kleiderschrank", kind: "cabinet", placed: true },
    { id: "st-demo-3", name: "Garagenschrank", kind: "cabinet", placed: true },
    { id: "st-demo-4", name: "Dachboden-Kisten", kind: "box", placed: false },
  ];
  const wait = () => new Promise((r) => setTimeout(r, delay));
  return {
    kind: "mock",
    async list() { await wait(); if (state === "offline") throw new TransportError("offline"); return pins.map((p) => ({ ...p })); },
    async create({ name, kind }) { await wait(); if (state === "offline") throw new TransportError("offline"); const p = { id: newId("st"), name, kind: homeKind(kind), placed: false }; pins.push(p); return { id: p.id, name: p.name }; },
  };
}
