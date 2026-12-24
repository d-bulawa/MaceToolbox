// Entry point: picks the data source (Audiobookshelf, or the fake one with ?mock=1 / config "demo"),
// loads the library once, and routes via the URL hash: #/ library, #/book/<id>, #/import, #/player
// (the full player overlays the page below, so the back button closes it).

import { initLang, initTheme, applyTheme, t, tn } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { AbsClient } from "./data/abs-client.js";
import { createMockAbs } from "./data/mock-server.js";
import { normalizeView, isKids } from "./logic/catalog.js";
import { KIDS_TAG, mergeRules, parseRules, planTagging } from "./logic/categorize.js";
import { createPlayer } from "./player.js";
import { h, clear } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { mountHeader } from "./ui/header.js";
import { mountLibrary } from "./ui/library.js";
import { mountBook } from "./ui/book.js";
import { mountImport } from "./ui/import.js";
import { mountMini, openFullPlayer } from "./ui/player-ui.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
const MOCK_PARAM = params.get("mock") === "1";

async function loadConfig() {
  if (MOCK_PARAM) return {};
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    return res.ok ? await res.json() : {};
  } catch { return {}; }
}

function deviceId() {
  let id = S.get("device");
  if (!id) { id = `mace-audiobooks-${Math.random().toString(36).slice(2, 10)}`; S.set("device", id); }
  return id;
}

async function start() {
  backHistory();      // Browser Back closes open sheets and dialogs (views already route by hash)
  initLang();
  initTheme();
  document.body.append(h("div", { class: "ab-verbadge", "aria-hidden": "true", title: `Mace Audiobooks ${VERSION}` }, `v${VERSION}`));
  const config = await loadConfig();
  const mock = MOCK_PARAM || config.demo === true;
  const conn = {
    url: S.get("url") || config.absUrl || "../../audiobookshelf",
    auth: S.get("auth") || "key",
    key: S.get("key") || "", user: S.get("user") || "", pass: S.get("pass") || "",
  };
  const store = createStore({
    conn: { status: "connecting" }, loading: false, user: null,
    libraries: [], libraryId: S.get("library") || "", books: [], progress: new Map(),
    view: normalizeView(S.getJson("view")), kids: S.get("kids") === "1",
    route: { name: "library" }, player: null,
  });

  let client = null, fake = null;
  const app = {
    store, config, conn, mock,
    get client() { return client; },
    whenOnline() {
      return new Promise((resolve, reject) => {
        let unsub = () => {};
        const check = () => {
          const st = store.get().conn.status;
          if (st === "online" && client) { unsub(); resolve(client); }
          else if (st !== "connecting") { unsub(); reject(new Error(t("No connection to Audiobookshelf."))); }
        };
        unsub = store.subscribe(check);
        check();
      });
    },
    // ── catalog ──
    library: () => store.get().libraries.find((l) => l.id === store.get().libraryId) || null,
    kidsTag: () => config.kidsTag || KIDS_TAG,
    /** Books of the current library; in kids mode only kids' books unless all = true. */
    visibleBooks(all = false) {
      const s = store.get();
      return all || !s.kids ? s.books : s.books.filter((b) => isKids(b, app.kidsTag()));
    },
    kidsOpts: () => ({}),
    bookById: (id) => store.get().books.find((b) => b.id === id),
    updateBook(b) {
      const books = store.get().books.slice();
      const i = books.findIndex((x) => x.id === b.id);
      if (i >= 0) books[i] = { ...books[i], ...b, chapters: b.chapters?.length ? b.chapters : books[i].chapters }; else if (b.libraryId === store.get().libraryId) books.push(b);
      store.set({ books });
    },
    progressOf: (id) => store.get().progress.get(id),
    noteProgress(id, currentTime, duration, finished = false) {
      const m = new Map(store.get().progress);
      const old = m.get(id) || {};
      m.set(id, { ...old, currentTime, duration, progress: duration ? currentTime / duration : 0, isFinished: finished || !!old.isFinished && currentTime >= duration - 1, lastUpdate: Date.now() });
      store.set({ progress: m });
    },
    coverUrl: (b) => (fake ? fake.coverUrl(b) : client?.coverUrl(b) || ""),
    view: () => store.get().view,
    setView(patch) { const v = normalizeView({ ...store.get().view, ...patch }); S.setJson("view", v); store.set({ view: v }); },
    setKids(on) { S.set("kids", on ? "1" : ""); store.set({ kids: on }); app.setView({ tag: "", genre: "" }); },
    setLibrary(id) { S.set("library", id); store.set({ libraryId: id }); loadBooks(); },
    // ── permissions ──
    canEdit: () => !!store.get().user?.canUpdate,
    canImport: () => !!(store.get().user?.canUpload || store.get().user?.isAdmin) && !store.get().kids,
    rules: () => mergeRules(parseRules(S.get("rules") || "").rules),
    // ── actions ──
    async act(fn, okText) {
      try { const r = await fn(); if (okText) toast(okText); return r; }
      catch (err) { toast(t("Something went wrong: {msg}", { msg: err?.message || String(err) }), { error: true }); return undefined; }
    },
    playBook(b, at = null) { app.player.open(b, { at }); },
    async setFinished(b, on) {
      const d = b.duration;
      await app.act(() => client.setProgress(b.id, on ? { isFinished: true, currentTime: d, duration: d } : { isFinished: false, currentTime: 0, progress: 0, duration: d }));
      app.noteProgress(b.id, on ? d : 0, d, on);
    },
    async setTags(b, tags) {
      const fresh = await app.act(() => client.setTags(b.id, tags));
      if (fresh) app.updateBook({ ...fresh, chapters: b.chapters }); else if (fresh === null) app.updateBook({ ...b, tags });
    },
    /** Writes a tagging plan ([{ id, add }]) into Audiobookshelf; returns how many books changed. */
    async applyTags(plan) {
      let n = 0;
      for (const p of plan) {
        const b = app.bookById(p.id);
        if (!b) continue;
        const tags = [...new Set([...b.tags, ...p.add])];
        try { const fresh = await client.setTags(b.id, tags); app.updateBook(fresh || { ...b, tags }); n++; } catch { /* keep going */ }
      }
      return n;
    },
    go, back() { if (navDepth > 0) history.back(); else go("#/", true); },
    closePlayer() { if (navDepth > 0) history.back(); else go("#/", true); },
    reload: (opts) => loadBooks(opts),
    saveConnection(next) {
      Object.assign(conn, next);
      S.set("url", conn.url); S.set("auth", conn.auth);
      S.set("key", conn.auth === "key" ? conn.key : ""); S.set("user", conn.auth === "password" ? conn.user : ""); S.set("pass", conn.auth === "password" ? conn.pass : "");
      connect();
    },
    retry: () => connect(),
    remount: () => mount(),
  };
  app.player = createPlayer(app);

  // ── layout ──
  const headerEl = h("header", { class: "m-header ab-header" });
  const bannerEl = h("div", { class: "m-main ab-bannerhost" });
  const mainEl = h("main", { class: "m-main ab-main", id: "ab-main", tabindex: "-1" });
  const miniEl = h("div", { class: "ab-minihost", hidden: true });
  const overlayEl = h("div", { class: "ab-overlayhost" });
  // hero image: open on Library and Import, on a book (with its own cover) only the header backdrop
  const hero = heroImage({ src: "../../images/heroes/audiobooks.webp", focus: "48%" });
  hero.attach(headerEl);
  clear(document.getElementById("app"), hero.el, headerEl, hero.space, bannerEl, mainEl, miniEl, overlayEl);
  let header = null, view = null, full = null, navDepth = 0;
  mountMini(app, miniEl);

  function mount() {
    closePopover({ restoreFocus: false });
    header?.destroy?.();
    document.title = "Mace Audiobooks";   // tool titles are never translated
    header = mountHeader(app, headerEl);
    app.openProfile = header.openProfile;
    renderBanner();
    renderRoute(true);
  }

  // ── routing ──
  function parseHash() {
    const m = location.hash.match(/^#\/(book)\/([^/?#]+)/);
    if (m) return { name: "book", id: decodeURIComponent(m[2]) };
    if (location.hash.startsWith("#/import")) return { name: "import" };
    if (location.hash.startsWith("#/player")) return { name: "player" };
    return { name: "library" };
  }
  function go(hash, replace = false) {
    if (location.hash === hash) return;
    if (replace) { history.replaceState(null, "", hash); renderRoute(); }
    else { navDepth++; location.hash = hash; }
  }
  window.addEventListener("hashchange", () => renderRoute());
  window.addEventListener("popstate", () => { navDepth = Math.max(0, navDepth - 1); });

  function renderRoute(force = false) {
    const r = parseHash();
    store.set({ route: r });
    if (r.name === "player") {
      if (!store.get().player?.book) { go("#/", true); return; }
      if (!full) full = openFullPlayer(app, overlayEl);
      if (!view) showPage({ name: "library" }, force);
      return;
    }
    if (full) { full.close(); full = null; }
    showPage(r, force);
  }
  function showPage(r, force) {
    const key = r.name === "book" ? `book:${r.id}` : r.name;
    if (view?.key === key && !force) return;
    view?.destroy?.();
    view = r.name === "book" ? mountBook(app, mainEl, r.id) : r.name === "import" ? mountImport(app, mainEl) : mountLibrary(app, mainEl);
    view.key = key;
    hero.set(r.name === "book" ? "slim" : "full");
    if (!force) hero.toStart();
  }

  // ── connection banner ──
  function renderBanner() {
    const c = store.get().conn;
    const banner = (level, title, text, action) => clear(bannerEl, h("div", { class: "ab-banner", role: level === "error" ? "alert" : "status" },
      h("span", { class: level === "error" ? "ab-alertdot" : "ab-warndot", "aria-hidden": "true" }),
      h("b", { text: title }), h("span", { class: "ab-bannertext", text }), h("span", { class: "ab-flex" }), action));
    const setup = () => h("button", { type: "button", class: "m-pill", "data-active": true, text: t("Set Up Connection"), onclick: () => app.openProfile?.() });
    const retry = () => h("button", { type: "button", class: "m-pill", text: t("Retry"), onclick: () => connect() });
    if (c.status === "offline") banner("error", t("Audiobookshelf Unreachable"), t("Check the address and that the container is running (compose profile audiobooks)."), retry());
    else if (c.status === "auth") banner("error", t("Sign-in Failed"), t("Audiobookshelf rejected the API key or the user name and password."), setup());
    else if (c.status === "insecure") banner("error", t("Connection Blocked"), t("This page uses HTTPS, so the browser blocks an http address. Use the gateway address ../../audiobookshelf."), setup());
    else if (c.status === "error") banner("error", t("Something Went Wrong"), c.message || "", retry());
    else if (c.status === "unconfigured") banner("warn", t("Audiobookshelf Is Not Set Up"), t("Enter an API key under Profile › Connection."), setup());
    else if (c.status === "online" && !store.get().libraries.length) banner("warn", t("No Audiobook Library"), t("Create a library of type Books in Audiobookshelf first."), retry());
    else clear(bannerEl);
  }

  // ── data ──
  async function loadBooks({ autotag = true } = {}) {
    const lib = app.library();
    if (!lib) { store.set({ books: [], loading: false }); return; }
    if (!store.get().books.length) store.set({ loading: true });
    try {
      const [books, progress] = await Promise.all([client.books(lib.id), client.progress()]);
      store.set({ books, progress, loading: false });
      if (autotag) autoTag(books);
      restoreLast();
    } catch (err) {
      store.set({ loading: false });
      toast(t("Something went wrong: {msg}", { msg: err?.message || String(err) }), { error: true });
    }
  }
  /** "Tag new audiobooks automatically": books added since the switch was turned on, without tags. */
  async function autoTag(books) {
    if (S.get("autotag") !== "1" || !app.canEdit()) return;
    const since = Number(S.get("autotag-since")) || Date.now();
    const plan = planTagging(books, app.rules(), { onlyUntagged: true, since });
    S.set("autotag-since", String(Math.max(since, ...books.map((b) => b.addedAt || 0))));
    if (!plan.length) return;
    const n = await app.applyTags(plan);
    if (n) toast(tn(n, "Tagged {n} new audiobook.", "Tagged {n} new audiobooks."));
  }
  async function restoreLast() {
    const id = S.get("last");
    if (!id || app.player.book) return;
    const b = app.bookById(id);
    if (!b) return;
    try { app.player.restore({ ...b, ...(await client.item(id)) }); } catch { app.player.restore(b); }
  }

  async function connect() {
    client?.dispose();
    fake = null;
    if (mock) {
      fake = createMockAbs({ state: params.get("state") || "" });
      client = new AbsClient({ base: fake.base, auth: { type: "key", key: "mock" }, transport: fake.transport, device: { id: deviceId(), name: "Mace Audiobooks" } });
    } else {
      client = new AbsClient({ base: conn.url, auth: conn.auth === "password" ? { type: "password", user: conn.user, pass: conn.pass } : { type: "key", key: conn.key }, device: { id: deviceId(), name: "Mace Audiobooks" } });
    }
    store.set({ conn: { status: "connecting" }, books: [], libraries: [] });
    try {
      const user = await client.connect();
      const libraries = await client.libraries();
      const libraryId = libraries.some((l) => l.id === store.get().libraryId) ? store.get().libraryId : libraries[0]?.id || "";
      store.set({ user, libraries, libraryId, conn: { status: "online" } });
      await loadBooks();
    } catch (err) {
      store.set({ loading: false, conn: { status: ["unconfigured", "insecure", "offline", "auth"].includes(err.kind) ? err.kind : "error", message: err.message } });
    }
  }

  store.subscribe((changed) => { if (changed.has("conn") || changed.has("libraries")) renderBanner(); });
  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });

  mount();
  connect();
}

start();
