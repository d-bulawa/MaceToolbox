// All HTTP to Audiobookshelf. Endpoints and shapes checked against Audiobookshelf 2.39.0
// (CLAUDE.md, "Audiobookshelf API"). Auth: an API key (Settings › API Keys, sent as Bearer) or
// user/password via POST /login with x-return-tokens (access token in memory only; on 401 we log in
// again). <audio> and <img> cannot send headers, so their URLs carry ?token= (accepted by ABS for GET).
// Takes a fetch-compatible transport, so the mock runs the same code.

import * as N from "./normalize.js";
import { serviceBase } from "../../../shared/net.js";

export class AbsError extends Error {
  constructor(kind, message, status = 0) { super(message || kind); this.kind = kind; this.status = status; }
}

export const SUPPORTED_MIME = ["audio/mpeg", "audio/mp4", "audio/aac", "audio/x-m4a", "audio/x-m4b", "audio/flac", "audio/ogg", "audio/webm", "audio/wav"];

export class AbsClient {
  constructor({ base, auth, transport, device }) {
    const b = serviceBase(base);
    this.base = b?.http || "";
    this.blocked = !!b?.blocked;
    this.auth = auth || { type: "key", key: "" };
    this.fetch = transport || ((u, o) => fetch(u, o));
    this.device = device || { id: "mace-audiobooks", name: "Mace Audiobooks" };
    this.token = this.auth.type === "key" ? this.auth.key : "";
  }
  dispose() { this.disposed = true; }

  async login() {
    const res = await this.raw("/login", { method: "POST", json: { username: this.auth.user, password: this.auth.pass }, headers: { "x-return-tokens": "true" }, noAuth: true });
    const data = await res.json();
    this.token = data?.user?.accessToken || data?.user?.token || "";
    if (!this.token) throw new AbsError("auth", "No token in login answer");
  }

  async raw(path, { method = "GET", json, body, headers = {}, noAuth = false, keepalive = false, retried = false } = {}) {
    if (!this.base) throw new AbsError("unconfigured");
    if (this.blocked) throw new AbsError("insecure");
    const h = { ...headers };
    if (!noAuth && this.token) h.authorization = `Bearer ${this.token}`;
    if (json !== undefined) { h["content-type"] = "application/json"; body = JSON.stringify(json); }
    let res;
    try { res = await this.fetch(this.base + path, { method, headers: h, body, credentials: "omit", keepalive }); }
    catch (e) { throw new AbsError("offline", e?.message || "offline"); }
    if (res.status === 401 && !noAuth && this.auth.type === "password" && !retried) {
      await this.login();
      return this.raw(path, { method, json, body: json === undefined ? body : undefined, headers, keepalive, retried: true });
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const kind = res.status === 401 ? "auth" : res.status === 403 ? "forbidden" : res.status === 404 ? "notfound" : "server";
      throw new AbsError(kind, text.slice(0, 200) || `HTTP ${res.status}`, res.status);
    }
    return res;
  }
  async get(path) { return (await this.raw(path)).json(); }
  async send(method, path, json) {
    const res = await this.raw(path, { method, json });
    const text = await res.text();
    try { return text ? JSON.parse(text) : null; } catch { return text; }
  }

  // ── session ──
  async connect() {
    if (this.auth.type === "password") {
      if (!this.auth.user) throw new AbsError("unconfigured");
      await this.login();
    } else if (!this.token) throw new AbsError("unconfigured");
    const me = await this.get("/api/me");
    this.user = N.user(me);
    return this.user;
  }
  /** URL with the token in the query, for <audio> and <img>. */
  signed(path) {
    const sep = path.includes("?") ? "&" : "?";
    return `${this.base}${path}${sep}token=${encodeURIComponent(this.token)}`;
  }
  coverUrl(b) { return b.hasCover ? this.signed(`/api/items/${b.id}/cover?width=400&ts=${b.updatedAt}`) : ""; }

  // ── catalog ──
  async libraries() {
    const d = await this.get("/api/libraries");
    return (d.libraries || []).map(N.library).filter((l) => l.mediaType === "book");
  }
  async books(libraryId) {
    const d = await this.get(`/api/libraries/${libraryId}/items?limit=0&minified=1&sort=media.metadata.title`);
    return (d.results || []).map(N.book);
  }
  async item(id) { return N.book(await this.get(`/api/items/${id}?expanded=1`)); }
  /** Map(itemId → progress) for the signed-in user. */
  async progress() {
    const me = await this.get("/api/me");
    return new Map(N.user(me).progress.map((p) => [p.libraryItemId, N.progress(p)]));
  }

  // ── playback ──
  async play(id) {
    const s = await this.send("POST", `/api/items/${id}/play`, {
      deviceInfo: { clientName: this.device.name, deviceId: this.device.id },
      mediaPlayer: "html5", forceDirectPlay: true, supportedMimeTypes: SUPPORTED_MIME,
    });
    return N.session(s, (u) => this.signed(u));
  }
  /** timeListened = seconds actually listened since the last sync (ABS adds it to the stats). */
  sync(sessionId, { currentTime, timeListened, duration }) {
    return this.send("POST", `/api/session/${sessionId}/sync`, { currentTime, timeListened: Math.max(0, Math.round(timeListened)), duration });
  }
  /** Close on pause/leave; keepalive lets it finish while the page unloads. */
  close(sessionId, { currentTime, timeListened, duration }) {
    return this.raw(`/api/session/${sessionId}/close`, { method: "POST", keepalive: true, json: { currentTime, timeListened: Math.max(0, Math.round(timeListened)), duration } }).catch(() => null);
  }
  setProgress(id, patch) { return this.send("PATCH", `/api/me/progress/${id}`, patch); }

  // ── editing (needs the update permission) ──
  async setTags(id, tags) {
    const d = await this.send("PATCH", `/api/items/${id}/media`, { tags });
    return d?.libraryItem ? N.book(d.libraryItem) : null;
  }
  /** Metadata match (audible.de, google, …). Result { updated, book } or { warning }. Unverified with a real hit. */
  async match(id, provider) {
    const d = await this.send("POST", `/api/items/${id}/match`, { provider, overrideDetails: false });
    return d?.warning ? { warning: d.warning } : { updated: !!d?.updated, book: d?.libraryItem ? N.book(d.libraryItem) : null };
  }

  // ── import (upload permission; scan and m4b merge need an admin) ──
  scan(libraryId) { return this.send("POST", `/api/libraries/${libraryId}/scan`); }
  async upload({ libraryId, folderId, title, author, series, files }) {
    const fd = new FormData();
    fd.append("library", libraryId); fd.append("folder", folderId); fd.append("title", title);
    if (author) fd.append("author", author);
    if (series) fd.append("series", series);
    files.forEach((f, i) => fd.append(String(i), f.file || f, f.name));
    await this.raw("/api/upload", { method: "POST", body: fd });
  }
  mergeM4b(id) { return this.send("POST", `/api/tools/item/${id}/encode-m4b`); }
  async tasks() { return ((await this.get("/api/tasks")).tasks || []).map((x) => ({ id: x.id, action: x.action, itemId: x.data?.libraryItemId || "", title: x.title || "", finished: !!x.isFinished, failed: !!x.isFailed, error: x.error || "" })); }
}
