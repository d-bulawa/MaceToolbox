// Transport to travel-api (family-api/server.mjs with MACE_COLLECTION=travel, gateway path /travel-api).
// Same interface as the mock (mock.js), so the sync does not care which one it talks to:
//   health() → { auth, immich }   whoami() → { name }   load() → { map, version }
//   save(map, version, changes) → version (TransportError "conflict" with .map/.version on 409)
//   immich(path, { method, body, binary, key, url }) → JSON or Blob, through the server's read-only Immich proxy
//   (Immich sends no CORS headers, so the browser cannot call it directly)
import { serviceBase } from "../../../shared/net.js";
import { TransportError } from "./errors.js";

export function httpTransport({ base, token, user = "" }) {
  const svc = serviceBase(base);
  async function call(path, opts = {}) {
    if (!svc) throw new TransportError("unconfigured");
    if (svc.blocked) throw new TransportError("insecure");
    const headers = { ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (user) headers["X-Travel-User"] = user;
    let res;
    try { res = await fetch(svc.http + path, { ...opts, headers, credentials: "omit", cache: "no-store" }); }
    catch { throw new TransportError("offline"); }
    if (res.status === 401 || res.status === 403) {
      const msg = (await res.json().catch(() => ({}))).error || "Not signed in";
      throw new TransportError(path.startsWith("/api/immich/") ? "error" : "auth", msg);
    }
    if ((res.status === 502 || res.status === 503 || res.status === 504) && !path.startsWith("/api/immich/")) throw new TransportError("offline");
    return res;
  }
  const fail = async (res) => new TransportError("error", (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return {
    kind: "http",
    async health() { const r = await call("/api/health"); if (!r.ok) throw await fail(r); return r.json(); },
    async whoami() { if (!token) throw new TransportError("auth", "No token"); const r = await call("/api/whoami"); if (!r.ok) throw await fail(r); return r.json(); },
    async load() {
      const r = await call("/api/travel");
      if (!r.ok) throw await fail(r);
      return { map: await r.json(), version: (r.headers.get("ETag") || "0").replace(/"/g, "") };
    },
    async save(map, version, changes = []) {
      const r = await call("/api/travel", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${version}"` }, body: JSON.stringify({ travel: map, changes }) });
      if (r.status === 409) { const b = await r.json(); throw new TransportError("conflict", "Changed elsewhere", { map: b.travel, version: b.version }); }
      if (!r.ok) throw await fail(r);
      return (await r.json()).version;
    },
    async immich(path, { method = "GET", body, binary = false, key = "", url = "" } = {}) {
      const headers = { "X-Immich-Key": key };
      if (url) headers["X-Immich-Url"] = url;
      if (body) headers["Content-Type"] = "application/json";
      const r = await call(`/api/immich${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
      if (!r.ok) throw await fail(r);
      return binary ? r.blob() : r.json();
    },
  };
}
