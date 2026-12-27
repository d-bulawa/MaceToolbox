// Transport to lego-api (family-api/server.mjs with MACE_COLLECTION=lego, gateway path /lego-api).
// Same interface as the mock (mock.js):
//   health()   whoami() → { name }   load() → { map, version }
//   save(map, version, changes) → version (TransportError "conflict" with .map/.version on 409)
//   search(q) → [set] by German title or number (server: LEGO's own search; without one: model/catalog.js)   lookup(num) → set with its booklets
//   image(num), cover(num, book) → object URL (needs the token, so no plain <img src>)
//   pdf(num, book) → what pdf.js needs to load the booklet page by page
import { serviceBase } from "../../../shared/net.js";
import { TransportError } from "./errors.js";
import { catalogSearch } from "../model/catalog.js";

/** The set list, loaded once with the first search; a failed load is tried again with the next one. */
function catalog(load) {
  let ready = null;
  return () => (ready ||= load().then(catalogSearch).catch((err) => { ready = null; throw err; }));
}

export function httpTransport({ base, token, user = "" }) {
  const svc = serviceBase(base);
  const auth = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(user ? { "X-Lego-User": user } : {}) };
  const pictures = new Map();
  async function call(path, opts = {}) {
    if (!svc) throw new TransportError("unconfigured");
    if (svc.blocked) throw new TransportError("insecure");
    let res;
    try { res = await fetch(svc.http + path, { cache: "no-store", ...opts, headers: { ...auth, ...(opts.headers || {}) }, credentials: "omit" }); }
    catch { throw new TransportError("offline"); }
    if (res.status === 401 || res.status === 403) throw new TransportError("auth", (await res.json().catch(() => ({}))).error || "Not signed in");
    if ((res.status === 502 || res.status === 503 || res.status === 504) && !path.startsWith("/api/lego/")) throw new TransportError("offline");
    return res;
  }
  const fail = async (res) => new TransportError("error", (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const json = async (path) => { const r = await call(path); if (!r.ok) throw await fail(r); return r.json(); };
  const picture = (path) => {
    if (!pictures.has(path)) {
      const p = call(path, { cache: "default" }).then(async (r) => { if (!r.ok) throw await fail(r); return URL.createObjectURL(await r.blob()); });
      pictures.set(path, p);
      p.catch(() => {});
    }
    return pictures.get(path);
  };
  return {
    kind: "http",
    health: () => json("/api/health"),
    async whoami() { if (!token) throw new TransportError("auth", "No token"); return json("/api/whoami"); },
    async load() {
      const r = await call("/api/lego");
      if (!r.ok) throw await fail(r);
      return { map: await r.json(), version: (r.headers.get("ETag") || "0").replace(/"/g, "") };
    },
    async save(map, version, changes = []) {
      const r = await call("/api/lego", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${version}"` }, body: JSON.stringify({ lego: map, changes }) });
      if (r.status === 409) { const b = await r.json(); throw new TransportError("conflict", "Changed elsewhere", { map: b.lego, version: b.version }); }
      if (!r.ok) throw await fail(r);
      return (await r.json()).version;
    },
    search: async (q) => (await json(`/api/lego/search?q=${encodeURIComponent(q)}`)).sets,
    lookup: (num) => json(`/api/lego/sets/${num}`),
    image: (num) => picture(`/api/lego/image/${num}`),
    cover: (num, book) => picture(`/api/lego/cover/${num}/${book}`),
    pdf: (num, book) => ({ url: `${svc.http}/api/lego/pdf/${num}/${book}`, httpHeaders: auth }),
  };
}

/** No server (GitHub Pages, or before the NAS): the collection stays on this device; pictures and booklets come from
 *  LEGO's own addresses. Pictures work; reading a PDF is refused by LEGO (no CORS, checked 2026-12-27), so booklets come
 *  from files a grown-up chose. */
export function directTransport() {
  const all = catalog(async () => { const r = await fetch("./catalog.json"); if (!r.ok) throw new TransportError("error", `HTTP ${r.status}`); return r.json(); });
  const none = async () => { throw new TransportError("unconfigured"); };
  return {
    kind: "direct", health: none, whoami: none, load: none, save: none,
    async lookup(num) { const s = (await all())(num)[0]; if (s?.id !== num) throw new TransportError("error", "Set not found"); return s; },
    search: async (q) => (await all())(q),
    image: async (num, set) => set?.img || Promise.reject(new TransportError("error", "No picture")),
    cover: async (num, book) => `https://imageresizer.prod.dbix.i.lego.com/products/pdf/${num}/${book}.png`,
    pdf: (num, book) => ({ url: `https://assets.prod.dbix.i.lego.com/pdf/${num}/${book}.pdf` }),
  };
}
