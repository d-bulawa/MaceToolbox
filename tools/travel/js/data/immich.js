// Immich access through travel-api's read-only proxy (/api/immich/*; Immich sends no CORS headers). The Immich
// address and API key come from the profile form and stay in this browser (tv-immich-url, tv-immich-key); the
// server may also have TRAVEL_IMMICH_URL set, then only the key is needed.
//
// Endpoints (from the Immich OpenAPI spec, NOT yet checked against a running Immich; see CLAUDE.md):
//   GET  /api/server/version                         { major, minor, patch }
//   GET  /api/search/person?name=…&withHidden=false  [PersonResponseDto]
//   GET  /api/people/{id}/thumbnail                  image
//   POST /api/search/metadata                        { assets: { items, nextPage | nextCursor } }, items with exifInfo
//   GET  /api/assets/{id}/thumbnail?size=thumbnail   image
//   GET  /api/albums  and  /api/albums?assetId=…     [AlbumResponseDto] (albums holding that photo)
// API key permissions: person.read, asset.read, asset.view, album.read, server.about.

const PAGE = 1000;
const MAX_PAGES = 60;   // 60 000 photos per person at most

export class ImmichClient {
  constructor({ transport, url = "", key = "" }) {
    this.transport = transport;
    this.url = String(url || "").trim().replace(/\/+$/, "");
    this.key = key;
    this._version = null;
    this.cache = new Map();
  }
  get configured() { return !!this.key; }
  call(path, opts = {}) { return this.transport.immich(path, { ...opts, key: this.key, url: this.url }); }

  async version() { return (this._version ||= await this.call("/api/server/version")); }

  async searchPeople(name) {
    const list = await this.call(`/api/search/person?name=${encodeURIComponent(name)}&withHidden=false`);
    return (Array.isArray(list) ? list : []).map((p) => ({ id: p.id, name: p.name || "" }));
  }

  /** All photos of a person with their GPS position, oldest first: [{ id, date, lat, lon }]. onPage(count) reports progress. */
  async placesOf(personId, onPage) {
    const v = await this.version().catch(() => null);
    const modern = v && (v.major > 3 || (v.major === 3 && v.minor >= 2));
    const out = [];
    let next = null;
    for (let i = 0; i < MAX_PAGES; i++) {
      const body = modern
        ? { filter: { personIds: { any: [personId] } }, size: PAGE, order: "asc", withExif: true, ...(next ? { cursor: next } : {}) }
        : { personIds: [personId], size: PAGE, order: "asc", withExif: true, ...(next ? { page: Number(next) } : {}) };
      const res = await this.call("/api/search/metadata", { method: "POST", body });
      const a = res?.assets || {};
      for (const x of a.items || []) {
        const e = x.exifInfo || {};
        out.push({ id: x.id, date: x.localDateTime || e.dateTimeOriginal || x.fileCreatedAt || null, lat: e.latitude ?? null, lon: e.longitude ?? null, city: e.city || "", country: e.country || "" });
      }
      onPage?.(out.length);
      next = a.nextCursor ?? a.nextPage ?? null;
      if (!next || !(a.items || []).length) break;
    }
    return out;
  }

  async albums() {
    const list = await this.call("/api/albums");
    return (Array.isArray(list) ? list : []).map(normAlbum).sort((a, b) => (b.start || "").localeCompare(a.start || ""));
  }
  async albumsFor(assetId) {
    const list = await this.call(`/api/albums?assetId=${encodeURIComponent(assetId)}`);
    return (Array.isArray(list) ? list : []).map(normAlbum);
  }

  thumb(assetId) { return this.cached(`a:${assetId}`, () => this.call(`/api/assets/${encodeURIComponent(assetId)}/thumbnail?size=thumbnail`, { binary: true })); }
  personThumb(id) { return this.cached(`p:${id}`, () => this.call(`/api/people/${encodeURIComponent(id)}/thumbnail`, { binary: true })); }
  webAlbum(id) { return this.url ? `${this.url}/albums/${encodeURIComponent(id)}` : null; }
  webAsset(id) { return this.url ? `${this.url}/photos/${encodeURIComponent(id)}` : null; }

  cached(key, fn) {
    if (!this.cache.has(key)) {
      const p = fn().then((blob) => URL.createObjectURL(blob));
      this.cache.set(key, p);
      p.catch(() => this.cache.delete(key));
    }
    return this.cache.get(key);
  }
}

const normAlbum = (a) => ({ id: a.id, name: a.albumName || "", count: a.assetCount || 0, start: a.startDate || a.createdAt || "", end: a.endDate || "" });
