// Entry point: opens the collection on the device (IndexedDB), syncs it with lego-api when there is one, and shows the
// view the address names: "" | favorites | built | add | set/<number> | build/<number>/<booklet>.
// Without a server (config "storage": "local", GitHub Pages) the collection stays on the device. window.lgApp for tests.
import { initLang, initTheme, applyTheme, t } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { createRepo } from "./data/repo.js";
import { deviceLocal, memoryLocal } from "./data/local.js";
import { httpTransport, directTransport } from "./data/http.js";
import { mockTransport } from "./data/mock.js";
import { STARTER, OWNED } from "./data/starter.js";
import { setsOf, normSet, enrich, isLego, hasLego, bookList, reorder, oldKey } from "./model/book.js";
import { matches, nameIn } from "./model/view.js";
import { mainTag } from "./model/tags.js";
import { h, icon, clear } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { closeSheet } from "./ui/sheet.js";
import { mountHeader } from "./ui/header.js";
import { renderCollection } from "./ui/collection.js";
import { renderAdd, addKeys } from "./ui/add.js";
import { renderSet } from "./ui/set.js";
import { firstPage } from "./ui/pdf.js";
import { mountReader } from "./ui/reader.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";
import { foldState } from "../../shared/viewbar.js";

enhanceControls();   // Mace dropdowns for every <select>

const params = new URLSearchParams(location.search);
const MOCK = params.get("mock") === "1";
const LISTS = { all: "", fav: "favorites", built: "built" };

async function loadConfig() {
  if (MOCK) return {};
  try { const res = await fetch("./config.json", { cache: "no-store" }); return res.ok ? await res.json() : {}; } catch { return {}; }
}

function pathOf({ view, id, book }) { return view === "set" ? `set/${id}` : view === "build" ? `build/${id}/${book}` : view === "add" ? "add" : LISTS[view] || ""; }
function viewOf(path) {
  const [a, id, book] = String(path).split("/");
  if (a === "set" && /^\d{3,7}$/.test(id || "")) return { view: "set", id, book: 0 };
  if (a === "build" && /^\d{3,7}$/.test(id || "") && Number(book) > 0) return { view: "build", id, book: Number(book) };
  return { view: a === "add" ? "add" : Object.keys(LISTS).find((k) => LISTS[k] === a) || "all", id: "", book: 0 };
}

async function start() {
  initLang();
  initTheme();
  document.body.append(h("div", { class: "lg-verbadge", "aria-hidden": "true", title: `Mace Lego ${VERSION}` }, `v${VERSION}`));
  const root = document.getElementById("app");
  const config = await loadConfig();
  const server = !MOCK && config.storage !== "local";
  const makeTransport = () => MOCK ? mockTransport({ state: params.get("state") || "" })
    : server ? httpTransport({ base: S.get("server") || config.serverUrl || "/lego-api", token: S.get("token") }) : directTransport();
  const local = MOCK ? memoryLocal() : deviceLocal();
  const seed = (map) => { OWNED.forEach((id, i) => { map.sets[id] = normSet({ ...STARTER.find((s) => s.id === id), added: Date.now() - i }); }); return map; };
  let transport = makeTransport(), repo = null, unsubRepo = null;

  const state = createStore({ view: "all", id: "", book: 0 });
  const starter = new Map(STARTER.map((s) => [s.id, normSet(s)]));
  const found = new Map();        // sets the server found, by number
  const searches = new Map();     // query → { loading, failed, ids }
  const kept = new Set();         // booklets stored on this device ("60419/6492957", own ones "60419/f…")
  let progress = S.getJson("progress", {}), origin = { view: "all" };
  const thumbs = new Map();       // first pages of kept booklets, same key → address of the picture
  let busy = false;               // a booklet is being dragged: the page is not built anew
  const filesOf = (id) => [...kept].filter((k) => k.startsWith(`${id}/`)).map((k) => k.slice(id.length + 1));
  /** Files, progress and page cutting belong to a booklet, not to its number, so the order can change. */
  const keyOf = (id, no) => { const set = app.find(id), b = set && bookList(set, filesOf(id))[no - 1]; return `${id}/${b || `fold${no}`}`; };
  const common = (a, b) => a.tags.filter((x) => b.tags.includes(x)).length;
  const trail = [];               // the pages before this one, to go back instead of adding another entry

  const app = {
    state, config, server, mock: MOCK, demo: MOCK || config.demo === true, addQuery: "", addMax: 0, looking: new Set(),
    get repo() { return repo; }, get transport() { return transport; },
    filter: { tag: "", size: "", age: "", state: "", q: "" }, sort: S.get("sort", "added"), group: S.get("group", "tag").replace(/^cat$/, "tag"), fold: foldState(S, "closed"), grown: S.get("grown") === "1",

    // ── the collection ──
    sets: () => setsOf(repo.map),
    has: (id) => !!repo.map.sets[id] && !repo.map.sets[id].deleted,
    find: (id) => (app.has(id) ? repo.map.sets[id] : found.get(id) || starter.get(id) || null),
    async add(raw) {
      const set = normSet({ ...starter.get(raw.id), ...raw, fav: false, built: false, deleted: false, added: Date.now() });
      await repo.change((m) => { m.sets[set.id] = set; return m; }, `Set ${set.id} added`);
      toast(t("{name} is in your sets!", { name: nameIn(set) }));
      lookup(set.id);
    },
    change: (id, patch, summary) => repo.change((m) => { m.sets[id] = { ...m.sets[id], ...patch }; return m; }, summary),
    mark: (id, key, on) => app.change(id, { [key]: on }, key === "fav" ? "Favorite changed" : "Built changed"),
    toggle: (id, key) => app.mark(id, key, !repo.map.sets[id][key]),
    async remove(id) {
      const gone = await repo.remove("sets", [id], `Set ${id} removed`);
      app.up(origin.view in LISTS ? origin : { view: "all" });
      snack(t("{name} removed.", { name: nameIn(gone[0][1]) }), t("Undo"), () => repo.restore(gone, `Set ${id} restored`));
    },
    /** Sets that share tags, the most in common first, not in the collection yet. */
    similar: (set) => [...new Map([...starter, ...found]).values()].filter((s) => s.id !== set.id && !app.has(s.id) && common(s, set)).sort((a, b) => common(b, set) - common(a, set)).slice(0, 6),

    // ── search ──
    /** Sets for a query, own list first; asks the server in the background. Empty query: ideas to add. */
    results(q) {
      const known = [...new Map([...starter, ...found, ...app.sets().map((s) => [s.id, s])]).values()];
      if (!q) return { loading: false, sets: known.sort((a, b) => app.has(a.id) - app.has(b.id)).slice(0, 12) };
      const sets = known.filter((s) => matches(s, q));
      const remote = searches.get(q);
      if (!remote && q.length > 1) ask(q);
      const ids = new Set(sets.map((s) => s.id));
      for (const id of remote?.ids || []) if (!ids.has(id)) sets.push(app.find(id));
      const list = sets.filter(Boolean);
      return { loading: !!searches.get(q)?.loading, failed: !!remote?.failed, sets: list };
    },
    setAddQuery(q) { app.addQuery = q; app.addMax = 0; if (state.get().view === "add") draw(); else app.go({ view: "add" }); },

    // ── view ──
    go(next) { state.set({ id: "", book: 0, ...next }); },
    /** One level up; when that page is on the way here, it is the browser's Back, so the way back does not grow. */
    up(target) {
      const i = trail.lastIndexOf(pathOf(target)), n = trail.length - i;
      if (i < 0) { app.go(target); return; }
      trail.length = i + 1; history.go(-n);
    },
    back() { app.up(state.get().view === "set" ? origin : { view: "all" }); },
    setFilter(patch) { app.filter = { ...app.filter, ...patch }; draw(); },
    setView(key, value) { app[key] = value; S.set(key, value); draw(); },
    setGrown(on) { app.grown = on; S.set("grown", on ? "1" : ""); draw(); },
    redraw: () => draw(), remount: () => mount(),

    // ── instructions ──
    progress: (id, book) => progress[keyOf(id, book)] || null,
    setProgress(id, book, p) { progress = { ...progress, [keyOf(id, book)]: p }; if (!MOCK) S.setJson("progress", progress); },
    split: (id, book) => S.get(`split-${keyOf(id, book)}`, ""), setSplit: (id, book, v) => S.set(`split-${keyOf(id, book)}`, v),
    async booklet(id, book) {
      const kept = await local.getPdf(keyOf(id, book)).catch(() => null);
      return kept ? { data: new Uint8Array(await kept.arrayBuffer()) } : transport.pdf(id, app.legoBook(id, book));
    },
    /** A file for this booklet, instead of LEGO's. */
    async keepPdf(id, book, file) {
      const key = keyOf(id, book);
      if (!(await isPdf(file))) return;
      await local.putPdf(key, file); await local.dropPdf(`thumb:${key}`);
      thumbs.delete(key); kept.add(key); draw();
    },
    /** More booklets from files, after the others. */
    async addBooks(id, files) {
      for (const [i, file] of [...files].entries()) {
        if (!(await isPdf(file))) continue;
        const own = `f${Date.now().toString(36)}${i}`, shown = bookList(app.find(id), filesOf(id));
        try { await local.putPdf(`${id}/${own}`, file); } catch (err) { console.warn("Mace Lego:", err); toast(t("The booklet could not be saved on this device.")); return; }
        kept.add(`${id}/${own}`);
        await app.orderBooks(id, [...shown, own], "Booklet added");
      }
    },
    orderBooks: (id, shown, summary = "Booklets sorted") => app.change(id, { books: reorder(app.find(id), shown) }, summary),
    /** Takes a file of a grown-up off this device; LEGO's booklets stay. */
    async removeBook(id, own) {
      const key = `${id}/${own}`, file = await local.getPdf(key), before = app.find(id).books;
      await local.dropPdf(key); await local.dropPdf(`thumb:${key}`);
      thumbs.delete(key); kept.delete(key);
      await app.change(id, { books: before.filter((b) => b !== own) }, "Booklet removed"); draw();
      snack(t("Booklet removed."), t("Undo"), async () => { await local.putPdf(key, file); kept.add(key); await app.change(id, { books: before }, "Booklet restored"); draw(); });
    },
    books: (set) => bookList(set, filesOf(set.id)),
    /** LEGO's id of a booklet, "" for an own file. */
    legoBook(id, book) { const b = keyOf(id, book).split("/")[1]; return isLego(b) ? b : ""; },
    setBusy(on) { busy = on; if (!on) draw(); },
    /** Preview of a booklet chosen from a file: its first page, drawn once and kept on the device. */
    thumb(id, book) {
      const key = keyOf(id, book);
      if (!kept.has(key)) return Promise.reject(new Error("No file"));
      if (!thumbs.has(key)) {
        const p = (async () => {
          let pic = await local.getPdf(`thumb:${key}`).catch(() => null);
          if (!pic) { pic = await firstPage(await app.booklet(id, book)); local.putPdf(`thumb:${key}`, pic).catch(() => {}); }
          return URL.createObjectURL(pic);
        })();
        thumbs.set(key, p);
        p.catch((err) => { console.warn("Mace Lego: no preview:", err?.message || err); });
      }
      return thumbs.get(key);
    },
    /** Can this booklet be read page by page here? Without the server only when a grown-up chose the file. */
    opens: (id, book) => kept.has(keyOf(id, book)) || (transport.kind !== "direct" && !!app.legoBook(id, book)),
    /** Number of booklets, whether they open here or only show their cover. */
    booklets: (set) => app.books(set).length,

    reconnect() { transport = makeTransport(); searches.clear(); openRepo(); },
    async wipe() { await local.clear(); for (const k of ["progress", "sort", "group", "closed"]) S.set(k, null); location.hash = ""; location.reload(); },
  };
  window.lgApp = app;
  addKeys(app);

  async function isPdf(file) {
    const ok = (await file.slice(0, 1024).text()).includes("%PDF-");
    if (!ok) toast(t("This file is not a PDF."));
    return ok;
  }
  /** The booklets on this device, once the collection is loaded. Before 0.5.0 files, progress and page cutting were stored by the number of the booklet. */
  let filesLoaded = null;
  const filesReady = new Promise((resolve) => { filesLoaded = resolve; });
  let filesAsked = false;
  async function loadFiles() {
    if (filesAsked) return;
    filesAsked = true;
    const byNumber = /^(\d{3,7})\/(\d{1,2})$/, moved = (key) => { const [, id, no] = byNumber.exec(key), set = app.find(id); return `${id}/${set ? oldKey(set, Number(no)) : `fold${no}`}`; };
    try {
      progress = Object.fromEntries(Object.entries(progress).map(([k, v]) => [byNumber.test(k) ? moved(k) : k, v]));
      if (!MOCK) {
        S.setJson("progress", progress);
        for (const k of Object.keys(localStorage)) { const m = /^lg-split-(\d{3,7})-(\d{1,2})$/.exec(k); if (m) { S.set(`split-${moved(`${m[1]}/${m[2]}`)}`, localStorage.getItem(k)); localStorage.removeItem(k); } }
      }
      for (const k of await local.pdfKeys()) {
        if (/^thumb:.*\/\d{1,2}$/.test(k)) { await local.dropPdf(k); continue; }
        if (!byNumber.test(k)) { if (!k.startsWith("thumb:")) kept.add(k); continue; }
        const to = moved(k);
        await local.putPdf(to, await local.getPdf(k)); await local.dropPdf(k);
        kept.add(to);
      }
    } catch (err) { console.warn("Mace Lego: booklets on this device:", err); }
    filesLoaded(); draw();
  }

  let askTimer = 0;
  function ask(q) {
    searches.set(q, { loading: true, ids: [] });
    clearTimeout(askTimer);
    askTimer = setTimeout(async () => {
      let ids = [], failed = false;
      try { const list = await transport.search(q); for (const s of list) { const n = normSet(s); if (n) { found.set(n.id, { ...starter.get(n.id), ...n, img: n.img || starter.get(n.id)?.img || "", books: n.books.length ? n.books : starter.get(n.id)?.books || [], age: n.age || starter.get(n.id)?.age || 0, nameDe: n.nameDe || starter.get(n.id)?.nameDe || "" }); ids.push(n.id); } } }
      catch { failed = true; /* offline: the sets known here stay */ }
      searches.set(q, { loading: false, failed, ids });
      if (failed) setTimeout(() => searches.delete(q), 5000);   // then it may be asked again
      app.search?.refresh();
      if (state.get().view === "add" && app.addQuery === q) draw();
    }, 220);
    // a query typed over before it was sent is asked again when it comes back
    for (const [k, v] of searches) if (v.loading && k !== q) searches.delete(k);
  }
  /** Booklets and missing facts of a set from the server. */
  async function lookup(id) {
    await filesReady;
    if (MOCK || app.looking.has(id)) return;
    const set = app.find(id);
    if (set && hasLego(set) && (set.age || !server)) return;
    app.looking.add(id); draw();
    try {
      const info = await transport.lookup(id);
      if (app.has(id)) { const next = enrich(repo.map.sets[id], info); if (next) await repo.change((m) => { m.sets[id] = next; return m; }, `Set ${id} completed`); }
      else { const n = normSet(info); if (n) found.set(id, n); }
    } catch { /* the page offers LEGO's own page */ }
    app.looking.delete(id); draw();
  }
  /** Sets added before the German titles were known get theirs, and their booklets. */
  async function fillTitles() {
    await filesReady;
    for (const { id } of app.sets().filter((s) => !s.nameDe || !hasLego(s))) {
      const info = await transport.lookup(id).catch(() => null), next = info && app.has(id) && enrich(repo.map.sets[id], info);
      if (next) await repo.change((m) => { m.sets[id] = next; return m; }, `Set ${id} completed`);
    }
  }

  function snack(text, label, fn) {
    document.querySelector(".m-snack")?.remove();
    const el = h("div", { class: "m-snack", role: "status" }, h("span", {}, text), h("button", { type: "button", class: "m-snack-btn", onclick: () => { el.remove(); fn(); } }, label));
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add("is-on"));
    setTimeout(() => el.remove(), 7000);
  }

  // ── layout ──
  let fromHistory = false;
  const nav = backHistory({ read: () => pathOf(state.get()), apply: (p) => { trail.pop(); fromHistory = true; state.set(viewOf(p)); fromHistory = false; } });
  let headerRef = null, reader = null, raf = 0;
  const headerEl = h("header", { class: "m-header lg-header" });
  const hero = app.hero = heroImage({ src: "../../images/heroes/lego.webp", focus: "68%" });
  hero.attach(headerEl);
  const main = h("main", { class: "m-main lg-main", tabindex: "-1" });

  function mount() {
    closePopover({ restoreFocus: false }); closeSheet();
    document.title = "Mace Lego";
    clear(root, hero.el, headerEl, hero.space, main);
    headerRef = mountHeader(app, headerEl);
    show();
  }
  /** Header search and "Add Set" for the current page. */
  function bindHeader() {
    const { view } = state.get(), list = view in LISTS;
    const hit = (s) => ({ title: nameIn(s), sub: `#${s.id}`, icon: icon(app.has(s.id) ? mainTag(s).icon : "plus", ""), onSelect: () => app.go({ view: "set", id: s.id }) });
    app.search.bind({
      label: t("Search Sets"), placeholder: t("Name or Number"), value: view === "add" ? app.addQuery : list ? app.filter.q : "", emptyText: t("Nothing found."),
      onQuery: (q) => { if (view === "add") app.setAddQuery(q); else if (list) app.setFilter({ q }); },
      results: view === "add" ? null : (q) => { const all = app.results(q).sets; return [{ label: t("My Sets"), items: all.filter((s) => app.has(s.id)).map(hit) }, { label: t("More Sets"), items: all.filter((s) => !app.has(s.id)).map(hit) }]; },
    });
    app.headAdd.bind(view === "add" ? null : { label: t("Add Set"), onClick: () => { app.addQuery = ""; app.go({ view: "add" }); } });
  }
  function draw() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!headerRef || busy) return;
      const { view } = state.get();
      const fk = document.activeElement?.dataset?.fk;
      bindHeader(); headerRef.render();
      if (view === "add") renderAdd(app, main); else if (view === "set" || view === "build") renderSet(app, main); else renderCollection(app, main);
      if (fk && !document.activeElement?.dataset?.fk) main.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus({ preventScroll: true });
    });
  }
  function show() {
    const { view, id, book } = state.get();
    hero.set(["set", "build", "add"].includes(view) ? "slim" : "full");
    reader?.destroy(); reader = null;
    draw();
    if (view === "build") reader = mountReader(app, { id, book });
    if (view === "set") lookup(id);
  }
  let last = state.get();
  state.subscribe(() => {
    const cur = state.get();
    if (!fromHistory) { nav.leave(); trail.push(pathOf(last)); }
    last = cur;
    if (!["set", "build"].includes(cur.view)) origin = { view: cur.view };
    closeSheet(); closePopover({ restoreFocus: false });
    show(); nav.sync();
    if (!fromHistory) requestAnimationFrame(() => (["set", "build", "add"].includes(state.get().view) ? window.scrollTo(0, 0) : hero.toStart()));
  });

  async function openRepo() {
    unsubRepo?.();
    repo = createRepo({ local, transport, defaults: { seed } });
    unsubRepo = repo.subscribe(() => { loadFiles(); draw(); });   // first call: the copy on this device is loaded
    await repo.open();
  }
  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  window.addEventListener("online", () => repo.sync());
  document.addEventListener("visibilitychange", () => { if (!document.hidden && server && Date.now() - (repo.state.lastSync || 0) > 60_000) repo.sync(); });

  const ready = openRepo();   // the device copy is there after the first turn, the server answers later
  mount();
  await ready;
  fillTitles();
  if (state.get().view === "set") lookup(state.get().id);
}

start().catch((err) => {
  console.error(err);
  document.getElementById("app").replaceChildren(h("div", { class: "m-empty lg-empty", role: "alert" }, h("b", {}, "Mace Lego"), h("span", {}, String(err?.message || err))));
});
