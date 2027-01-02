// Entry point: app state (working document with undo/redo, files and sources), the backend
// (Stirling-PDF, mock with ?mock=1, off in the online demo) and the four sections.
//
// The working document (one history step = one snapshot):
//   { files: [file ids], pages: [{ key, src, index, rot }], fields: [...], items: [...], values: {}, title }

import { undoKeys } from "../../shared/undo-keys.js";
import { initLang, initTheme, applyTheme, t, tn, fmtSize } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { createHistory } from "./model/history.js";
import { pagesFromSources } from "./model/pages.js";
import { createBackend } from "./data/backend.js";
import { createRegistry, ingest, sourceFor, addPdfSource, bytesOf } from "./data/sources.js";
import { readDrop, expandDrop } from "./data/drop.js";
import { loadPdfLib } from "./pdf/lib.js";
import { exportPdf } from "./pdf/export.js";
import { makeSample } from "./pdf/sample.js";
import { h, clear, isPhone, saveBytes } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { snack } from "./ui/snack.js";
import { mountHeader, TABS } from "./ui/header.js";
import { mountFiles } from "./ui/files.js";
import { mountPages } from "./ui/pages.js";
import { mountEditor } from "./ui/editor.js";
import { mountConvert } from "./ui/convert.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
const MOCK = params.get("mock") === "1";
const MOCK_STATE = params.get("state") || "";
const PHONE_WARN_BYTES = 50 * 1024 * 1024;

const EMPTY_DOC = () => ({ files: [], pages: [], fields: [], items: [], values: {}, title: "" });

async function loadConfig() {
  if (MOCK) return {};
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    return res.ok ? await res.json() : {};
  } catch { return {}; }
}

async function start() {
  initLang();
  initTheme();
  document.body.append(h("div", { class: "pe-verbadge", "aria-hidden": "true", title: `Mace PDF ${VERSION}` }, `v${VERSION}`));
  const config = await loadConfig();
  const demo = config.demo === true;
  const reg = createRegistry();
  const history = createHistory(EMPTY_DOC());
  const store = createStore({ tab: "files", doc: history.state, busy: null, backend: { state: "loading" }, sel: [], editPage: null });
  const root = document.getElementById("app");
  let views = [];
  let backend = null;
  let header = null;
  let heroLift = 0;
  let statusCheck = Promise.resolve();
  let lastMerge = { key: null, at: 0 };

  const app = {
    store, history, reg, config, mock: MOCK, demo,
    get backend() { return backend; },
    doc: () => history.state,
    backendOnline: () => store.get().backend.state === "online",

    /** New document state as one undo step. merge: same key within 1.5 s replaces the last step (typing, arrow keys). */
    commit(next, label, { merge } = {}) {
      const now = Date.now();
      if (merge && lastMerge.key === merge && now - lastMerge.at < 1500 && history.canUndo) history.replace(next);
      else history.push(next, label);
      lastMerge = { key: merge || null, at: now };
      store.set({ doc: history.state });
    },
    undo() { const s = history.undo(); if (s) { lastMerge.key = null; store.set({ doc: s }); toast(t("Undone")); } },
    redo() { const s = history.redo(); if (s) { lastMerge.key = null; store.set({ doc: s }); toast(t("Redone")); } },
    /** Delete/overwrite message with Undo (instead of asking first). */
    undoable(text) { snack(text, () => app.undo()); },

    setTab(tab) { if (store.get().tab !== tab) { closePopover({ restoreFocus: false }); store.set({ tab }); } },
    remount: () => mount(),

    /** Shortens the room of the hero image so that content of this height (px) ends inside the window; 0 = full room. */
    fitHero(content) {
      const head = header.offsetHeight, open = hero.space.offsetHeight + heroLift;
      const over = content ? Math.ceil(head + open + content - window.innerHeight) : 0;
      const lift = Math.max(0, Math.min(over, open - 14));   // 14px: the gap below the header, as in Edit
      if (lift === heroLift) return;
      heroLift = lift;
      hero.space.style.setProperty("--pe-lift", `${lift}px`);
      hero.attach(header);   // measures the room again
    },

    fileName() {
      const d = history.state;
      const base = (d.title || reg.files.get(d.files[0])?.name || "document").replace(/\.[a-z0-9]+$/i, "");
      return `${base}.pdf`;
    },

    /** Page geometry for the editor: { w, h, x0, y0, rot } of a page entry, rotation included. */
    geoOf(p) {
      const info = reg.sources.get(p.src)?.info.pages[p.index];
      if (!info) return { w: 595, h: 842, x0: 0, y0: 0, rot: p.rot };
      return { ...info, rot: (info.rot + p.rot) % 360 };
    },

    /** Runs fn with the busy overlay; errors become a toast. */
    async busy(text, fn) {
      store.set({ busy: text });
      try { return await fn(); }
      catch (e) { console.warn(e); toast(t("Something went wrong: {msg}", { msg: e?.message || String(e) }), { error: true }); return undefined; }
      finally { store.set({ busy: null }); }
    },

    /** A pending backend check decides about Office files; wait for it, but not forever. */
    async backendSettled() {
      if (store.get().backend.state === "loading") await Promise.race([statusCheck, new Promise((r) => setTimeout(r, 7000))]);
    },

    /** Adds what was dropped; a folder is replaced by the suitable files in it. Call it inside the drop event. */
    async addDrop(dataTransfer, opts = {}) {
      const dropped = readDrop(dataTransfer);
      if (!dropped.some((d) => d.dir)) return app.addFiles(dropped.map((d) => d.file), opts);
      const found = await app.busy(t("Reading folder…"), async () => {
        await app.backendSettled();
        return expandDrop(dropped, { office: app.backendOnline() });
      });
      if (!found) return;
      if (!found.files.length) { toast(t("No suitable files in this folder."), { error: true }); return; }
      if (found.skipped) toast(tn(found.skipped, "{n} unsuitable file was skipped.", "{n} unsuitable files were skipped."));
      await app.addFiles(found.files, { ...opts, listOnly: true });
    },

    /**
     * Adds files (input or drop). append: also add their pages to the end of the document.
     * listOnly: a single PDF is listed like the others instead of being opened (from a folder).
     */
    async addFiles(list, { append = false, listOnly = false } = {}) {
      const files = [...list];
      if (!files.length) return;
      if (isPhone() || matchMedia("(pointer: coarse)").matches) {
        const big = files.filter((f) => f.size > PHONE_WARN_BYTES);
        if (big.length) toast(t("Large file ({size}): on a phone this can be slow or run out of memory.", { size: fmtSize(Math.max(...big.map((f) => f.size))) }));
      }
      const entries = await app.busy(tn(files.length, "Reading {n} file…", "Reading {n} files…"), async () => {
        await app.backendSettled();
        const out = [];
        for (const f of files) out.push(await ingest(reg, f, { backendOnline: app.backendOnline(), backend }));
        return out;
      });
      if (!entries) return;
      for (const e of entries.filter((x) => x.status === "error")) toast(fileError(e), { error: true });
      const ok = entries.filter((e) => e.status === "ready");
      const d = history.state;
      let next = { ...d, files: [...d.files, ...entries.map((e) => e.id)] };
      const wasEmpty = !d.pages.length;
      if (ok.length && (append || (!listOnly && wasEmpty && entries.length === 1 && ok[0].kind === "pdf"))) {
        const srcs = await app.busy(t("Preparing pages…"), () => app.sourcesOf(ok));
        if (srcs) next = { ...next, pages: [...d.pages, ...pagesFromSources(srcs)] };
        app.commit(next, append ? "Add Files" : "Open File");
        if (!append) app.setTab("pages");
      } else app.commit(next, "Add Files");
    },

    /** Ready file entries → [{ id, pageCount }] of their sources with the current combine settings. */
    async sourcesOf(entries) {
      const settings = S.combineSettings();
      const out = [];
      let replaced = 0;
      for (const e of entries) {
        const id = await sourceFor(reg, e, settings);
        const src = reg.sources.get(id);
        replaced += src.replaced || 0;
        out.push({ id, pageCount: src.pageCount });
      }
      if (replaced) toast(t("Some characters are not available in the standard font and were replaced by \"?\"."));
      return out;
    },

    /** Files tab: build the pages from the file list (replaces the current pages; undo brings them back). */
    async combine() {
      const d = history.state;
      const entries = d.files.map((id) => reg.files.get(id)).filter((e) => e?.status === "ready");
      if (!entries.length) return;
      const srcs = await app.busy(t("Combining…"), () => app.sourcesOf(entries));
      if (!srcs) return;
      const had = d.pages.length;
      app.commit({ ...d, pages: pagesFromSources(srcs), fields: [], items: [] }, "Combine");
      if (had) app.undoable(t("The pages were replaced."));
      app.setTab("pages");
    },

    async loadSample() {
      await app.busy(t("Preparing pages…"), async () => {
        const lib = await loadPdfLib();
        const bytes = await makeSample(lib);
        const file = new File([bytes], "sample.pdf", { type: "application/pdf" });
        const entry = await ingest(reg, file, { backendOnline: false, backend });
        const d = history.state;
        app.commit({ ...d, files: [...d.files, entry.id], pages: [...d.pages, ...pagesFromSources([{ id: entry.srcId, pageCount: entry.pageCount }])] }, "Open File");
      });
      app.setTab("pages");
    },

    /** The document (or a part of it) as PDF bytes; warnings go to a toast. */
    async exportBytes(state = history.state) {
      const lib = await loadPdfLib();
      const ids = [...new Set(state.pages.map((p) => p.src))];
      const sources = new Map();
      for (const id of ids) sources.set(id, { bytes: await bytesOf(reg.sources.get(id).blob) });
      const { bytes, warnings } = await exportPdf(lib, { sources, state, images: reg.images, title: app.fileName().replace(/\.pdf$/, "") });
      if (warnings.length) toast(warnings.map((w) => t(w)).join(" "));
      return bytes;
    },

    async download(state = history.state, name = app.fileName()) {
      if (!state.pages.length) return;
      const bytes = await app.busy(t("Creating PDF…"), () => app.exportBytes(state));
      if (bytes) { saveBytes(bytes, name); toast(t("Saved as {name}", { name })); }
    },

    /** Adds a finished PDF (e.g. from the backend) as a new file and appends its pages. */
    async addPdfBytes(bytes, name) {
      const src = await addPdfSource(reg, new Blob([bytes], { type: "application/pdf" }), name);
      const entry = { id: `u${src.id}`, name, size: bytes.length, blob: src.blob, status: "ready", kind: "pdf", srcId: src.id, pageCount: src.pageCount };
      reg.files.set(entry.id, entry);
      const d = history.state;
      app.commit({ ...d, files: [...d.files, entry.id], pages: [...d.pages, ...pagesFromSources([{ id: src.id, pageCount: src.pageCount }])] }, "Add Files");
    },

    connectBackend() {
      backend = createBackend({ mock: MOCK, demo, state: MOCK_STATE, url: S.get("backend-url", ""), key: S.get("backend-key", "") });
      store.set({ backend: { state: "loading" } });
      const mine = backend;
      statusCheck = backend.status().then((st) => { if (mine === backend) store.set({ backend: st }); });
    },
  };

  function fileError(e) {
    if (e.error === "encrypted") return t("{name} is password protected or encrypted and cannot be edited here.", { name: e.name });
    if (e.error === "backend") return t("{name}: Office files need the PDF backend (see Convert & Sign).", { name: e.name });
    if (e.error === "unsupported") return t("{name}: this file type is not supported.", { name: e.name });
    return t("{name} could not be read.", { name: e.name });
  }
  app.fileError = fileError;

  // Browser Back: "#/<tab>".
  const nav = backHistory({ read: () => store.get().tab, apply: (tab) => app.setTab(TABS.some(([x]) => x === tab) ? tab : "files") });
  store.subscribe((changed) => { if (changed.has("tab")) nav.sync(); });

  const MOUNTS = { files: mountFiles, pages: mountPages, edit: mountEditor, backend: mountConvert };

  // hero image: open on every tab but Edit, which fills the window with the page
  const hero = app.hero = heroImage({ src: "../../images/heroes/pdf-editor.webp", focus: "53%" });

  function mount() {
    closePopover({ restoreFocus: false });
    views.forEach((v) => v?.destroy?.());
    views = [];
    document.title = "Mace PDF";
    header = h("header", { class: "m-header pe-header" });
    const main = h("main", { class: "m-main pe-main", id: "pe-main", tabindex: "-1" });
    const busy = h("div", { class: "pe-busy", role: "status", "aria-live": "polite", hidden: true }, h("div", { class: "pe-busycard" }, h("span", { class: "pe-spinner", "aria-hidden": "true" }), h("span", { class: "pe-busytext" })));
    clear(root, hero.el, header, hero.space, main, busy);
    hero.attach(header);
    views.push(mountHeader(app, header));
    let tabView = null;
    const showTab = () => {
      tabView?.destroy?.();
      clear(main);
      main.dataset.tab = store.get().tab;
      document.body.dataset.tab = store.get().tab;   // Edit fills the window (pe.css)
      hero.set(store.get().tab === "edit" ? "slim" : "full");
      hero.toStart();
      tabView = MOUNTS[store.get().tab](app, main);
    };
    const drawBusy = () => {
      const b = store.get().busy;
      busy.hidden = !b;
      busy.querySelector(".pe-busytext").textContent = b || "";
    };
    views.push({ destroy: store.subscribe((changed) => { if (changed.has("tab")) showTab(); if (changed.has("busy")) drawBusy(); }) });
    views.push({ destroy: () => tabView?.destroy?.() });
    showTab();
    drawBusy();
  }

  undoKeys({ undo: () => app.undo(), redo: () => app.redo() });
  // Dropping files anywhere adds them (to the end of the document when it already has pages).
  document.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("pe-dragging"); } });
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("pe-dragging"); });
  document.addEventListener("drop", (e) => {
    document.body.classList.remove("pe-dragging");
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    if (e.target.closest?.(".pe-drop")) return;       // the drop zone handles its own drops
    app.addDrop(e.dataTransfer, { append: history.state.pages.length > 0 });
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  // Leaving with unsaved changes: the browser asks (its own dialog; the document exists only in this tab).
  window.addEventListener("beforeunload", (e) => { if (history.canUndo && !MOCK) { e.preventDefault(); e.returnValue = ""; } });

  app.connectBackend();
  mount();
  if (MOCK && MOCK_STATE !== "empty") app.loadSample();
}

start();
