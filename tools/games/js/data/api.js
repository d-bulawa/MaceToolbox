// Transport to games-api (games-api/server.py, gateway path /games-api). Same interface as the mock:
//   health() → {ok, auth, sources}      library(etag) → {data, etag} | {notModified}
//   links() → [{id, game, url, label}]   saveLink({game|id, url, label}) → link   deleteLink(id)
//   setRedeemed(id, on)
//   free() → {items, redeemed: [id], new_items, errors, updated}    status() → {sync, free, sources}    sync(job) → {started}
// Errors are ApiError with kind: unconfigured | insecure | offline | auth | empty | running | error.
import { serviceBase } from "../../../shared/net.js";

export class ApiError extends Error {
  constructor(kind, message = kind, code = "") { super(message); this.kind = kind; this.code = code; }
}

export function httpTransport({ base, token }) {
  const svc = serviceBase(base);
  async function call(path, opts = {}) {
    if (!svc) throw new ApiError("unconfigured");
    if (svc.blocked) throw new ApiError("insecure");
    const headers = { ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try { res = await fetch(svc.http + path, { ...opts, headers, credentials: "omit", cache: "no-store" }); }
    catch { throw new ApiError("offline"); }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(body.code === "ha-unreachable" ? "error" : "offline", body.error || `HTTP ${res.status}`, body.code || "");
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError("auth", body.error || "Not signed in", body.code || "");
    }
    return res;
  }
  const fail = async (res) => { const b = await res.json().catch(() => ({})); return new ApiError(b.code === "no-library" ? "empty" : b.code === "running" ? "running" : "error", b.error || `HTTP ${res.status}`, b.code || ""); };
  const json = async (path, opts) => { const r = await call(path, opts); if (!r.ok) throw await fail(r); return r.json(); };
  return {
    kind: "http",
    health: () => json("/api/health"),
    async library(etag = "") {
      const r = await call("/api/library", { headers: etag ? { "If-None-Match": etag } : {} });
      if (r.status === 304) return { notModified: true };
      if (!r.ok) throw await fail(r);
      return { data: await r.json(), etag: r.headers.get("ETag") || "" };
    },
    free: () => json("/api/free"),
    status: () => json("/api/status"),
    setRedeemed: (id, redeemed) => json("/api/redeemed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, redeemed }) }),
    links: async () => (await json("/api/links")).links || [],
    saveLink: (link) => json("/api/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(link) }),
    deleteLink: (id) => json(`/api/links/${encodeURIComponent(id)}`, { method: "DELETE" }),
    sync: (job = "sync") => json(`/api/sync${job === "free" ? "?job=free" : ""}`, { method: "POST" }),
  };
}
