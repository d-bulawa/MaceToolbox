// Transport to military-api (family-api/server.mjs with MACE_COLLECTION=military, gateway path /military-api).
// Same interface as the mock (mock.js), so the sync does not care which one it talks to:
//   health() → { auth }   whoami() → { name }   load() → { kit, version }
//   save(kit, version, changes) → version (TransportError "conflict" with .kit/.version on 409)
//   upload(blob, name) → { id }   fileUrl(id) → object URL   fileText(id) → string   fileBytes(id) → Uint8Array
import { serviceBase } from "../../../shared/net.js";
import { TransportError } from "./errors.js";

export function httpTransport({ base, token, user = "" }) {
  const svc = serviceBase(base);
  const urls = new Map();
  async function call(path, opts = {}) {
    if (!svc) throw new TransportError("unconfigured");
    if (svc.blocked) throw new TransportError("insecure");
    const headers = { ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (user) headers["X-Military-User"] = user;
    let res;
    try { res = await fetch(svc.http + path, { ...opts, headers, credentials: "omit", cache: "no-store" }); }
    catch { throw new TransportError("offline"); }
    if (res.status === 401 || res.status === 403) throw new TransportError("auth", (await res.json().catch(() => ({}))).error || "Not signed in");
    if (res.status === 502 || res.status === 503 || res.status === 504) throw new TransportError("offline");
    return res;
  }
  const fail = async (res) => new TransportError("error", (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return {
    kind: "http",
    async health() { const r = await call("/api/health"); if (!r.ok) throw await fail(r); return r.json(); },
    async whoami() { if (!token) throw new TransportError("auth", "No token"); const r = await call("/api/whoami"); if (!r.ok) throw await fail(r); return r.json(); },
    async load() {
      const r = await call("/api/kit");
      if (!r.ok) throw await fail(r);
      return { kit: await r.json(), version: (r.headers.get("ETag") || "0").replace(/"/g, "") };
    },
    async save(kit, version, changes = []) {
      const r = await call("/api/kit", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${version}"` }, body: JSON.stringify({ kit, changes }) });
      if (r.status === 409) { const b = await r.json(); throw new TransportError("conflict", "Changed elsewhere", { kit: b.kit, version: b.version }); }
      if (!r.ok) throw await fail(r);
      return (await r.json()).version;
    },
    async upload(blob, name = "photo") {
      const r = await call("/api/files", { method: "POST", headers: { "X-File-Name": encodeURIComponent(name) }, body: blob });
      if (!r.ok) throw await fail(r);
      return r.json();
    },
    /** The text of a file (the extracted text of a document, JSON). */
    async fileText(id) {
      const r = await call(`/api/files/${id}`);
      if (!r.ok) throw await fail(r);
      return r.text();
    },
    /** The bytes of a file (a document for the viewer). */
    async fileBytes(id) {
      const r = await call(`/api/files/${id}`);
      if (!r.ok) throw await fail(r);
      return new Uint8Array(await r.arrayBuffer());
    },
    async fileUrl(id) {
      if (urls.has(id)) return urls.get(id);
      const r = await call(`/api/files/${id}`);
      if (!r.ok) throw await fail(r);
      const u = URL.createObjectURL(await r.blob());
      urls.set(id, u);
      return u;
    },
  };
}
