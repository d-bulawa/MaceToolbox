// Entry point: app state (the book: guns, accessories, ammunition, bookings, sessions, targets), the backend
// (guns-api, or MockBackend with ?mock=1) and the sections. Data lives only on the server in the home network.
import { initLang, initTheme, applyTheme, t } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { MockBackend } from "./data/mock-backend.js";
import { HttpBackend } from "./data/http-backend.js";
import { ConflictError, AuthError, NetworkError } from "./data/errors.js";
import { canWrite } from "./model/access.js";
import { h, clear } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { closeSheet } from "./ui/sheet.js";
import { snack } from "./ui/snack.js";
import { mountHeader, SECTIONS, subNav } from "./ui/header.js";
import { mountStatus } from "./ui/status.js";
import { mountGuns } from "./ui/guns.js";
import { mountAmmo } from "./ui/ammo.js";
import { mountLog } from "./ui/log.js";
import { mountHome } from "./ui/home.js";
import { mountAccessories } from "./ui/accessories.js";
import { mountStats } from "./ui/stats.js";
import { mountTargets, mountLibrary } from "./ui/targets.js";
import { mountDisciplines } from "./ui/disciplines.js";
import { mountDrills } from "./ui/drills.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
let MOCK = params.get("mock") === "1";     // also true with config.json { "demo": true } (Pages demo)
const MOCK_STATE = params.get("state") || "";
const BOOK_SECTIONS = ["guns", "accessories", "ammo", "bookings", "sessions", "targets"];

async function loadConfig() {
  if (MOCK) return { dashboardUrl: "../../" };
  try { const res = await fetch("./config.json", { cache: "no-store" }); return res.ok ? await res.json() : {}; } catch { return {}; }
}
/** Without a setting: over HTTPS (Tailscale Serve on the gateway) the gateway path, else the container port. */
const defaultApi = () => (location.protocol === "https:" ? "/guns-api" : `http://${location.hostname}:8791`);
const pick = (b) => Object.fromEntries(BOOK_SECTIONS.map((k) => [k, b?.[k] || {}]));

async function start() {
  initLang();
  initTheme();
  document.body.append(h("div", { class: "gn-verbadge", "aria-hidden": "true", title: `Mace Guns ${VERSION}` }, `v${VERSION}`));
  const config = await loadConfig();
  if (config.demo === true) MOCK = true;
  const root = document.getElementById("app");
  const startTab = SECTIONS.includes(params.get("tab")) ? params.get("tab") : "home";
  const store = createStore({ tab: startTab, view: {}, status: "loading", error: "", user: null, role: "read", book: null, version: "0" });
  let backend = MOCK ? new MockBackend({ state: MOCK_STATE, role: params.get("role") || "write" }) : null;
  let views = [];
  // Browser Back: "#/<tab>" or "#/<tab>/<view>" (detail id, "library", "type:<id>", "new", "edit:<id>" …).
  const nav = backHistory({
    read: () => { const s = store.get(); return s.view[s.tab] ? `${s.tab}/${s.view[s.tab]}` : s.tab; },
    apply: (path) => {
      const [tab, ...rest] = path.split("/");
      const id = SECTIONS.includes(tab) ? tab : "home";
      store.set({ tab: id, view: { ...store.get().view, [id]: rest.join("/") || null } });
    },
  });
  store.subscribe((changed) => { if (changed.has("tab") || changed.has("view")) nav.sync(); });

  const app = {
    store, config, mock: MOCK,
    get backend() { return backend; },
    get user() { return store.get().user; },
    get book() { return store.get().book; },
    get writable() { return canWrite(store.get().role); },
    setTab(tab) { if (store.get().tab === tab) { app.open(tab, null); return; } closePopover({ restoreFocus: false }); store.set({ tab }); hero.toStart(); },
    /** Show one entry of a section (detail view) or the list (id null). */
    open(section, id) { store.set({ view: { ...store.get().view, [section]: id } }); hero.toStart(); },
    /** Another section with one of its views (id null = its list). */
    go(section, id = null) { closePopover({ restoreFocus: false }); store.set({ tab: section, view: { ...store.get().view, [section]: id } }); hero.toStart(); },
    remount: () => mount(),
    toast,

    async connect() {
      store.set({ status: "loading", error: "" });
      if (!MOCK) backend = new HttpBackend({ url: S.get("api-url") || config.apiUrl || defaultApi(), token: S.get("ha-token", ""), devUser: S.get("user", "") });
      try {
        const health = await backend.health();
        if (!MOCK && health.auth === "homeassistant" && !S.get("ha-token")) return store.set({ status: "unconfigured" });
        const user = await backend.whoami();
        const book = await backend.loadBook();
        store.set({ status: "ready", user, role: user.role, book: pick(book), version: book.version });
      } catch (err) {
        if (err instanceof AuthError) store.set({ status: "unconfigured", error: err.reason === "not-listed" ? "This Home Assistant user is not on the list of Mace Guns users." : err.message });
        else if (err instanceof NetworkError) store.set({ status: "offline", error: err.message });
        else store.set({ status: "error", error: err?.message || String(err) });
      }
    },

    /**
     * Change the book: fn(draft) edits a deep copy. Saved with the version it started from; when someone else
     * saved in between, fn runs again on their state. summary goes to the server's change log (no contents).
     */
    async update(fn, summary) {
      if (!app.writable) throw new Error(t("You can only read Mace Guns"));
      for (let attempt = 0; attempt < 3; attempt++) {
        const s = store.get();
        const draft = structuredClone(s.book);
        const result = fn(draft);
        try {
          const r = await backend.saveBook(s.version, draft, summary ? [{ summary }] : []);
          store.set({ book: draft, version: r.version });
          return result;
        } catch (err) {
          if (err instanceof ConflictError && err.doc) { store.set({ book: pick(err.doc), version: err.doc.version }); continue; }
          throw err;
        }
      }
      throw new Error(t("The data was changed elsewhere several times. Reload and try again."));
    },

    /**
     * Delete entries with Undo: items [[section, id], …]. The removed entries are kept and put back by Undo
     * (as long as what they point to still exists).
     */
    async remove(items, label, summary) {
      const before = store.get().book;
      const kept = items.map(([sec, id]) => [sec, structuredClone(before[sec][id])]).filter(([, v]) => v);
      await app.update((d) => { for (const [sec, v] of kept) delete d[sec][v.id]; }, summary);
      snack(label, { action: t("Undo"), onAction: () => app.act(() => app.update((d) => { for (const [sec, v] of kept) d[sec][v.id] = v; }, `${summary} undone`)) });
    },

    /** Runs fn; failures become a toast. Returns fn's result, or undefined after a failure. */
    async act(fn) {
      try { return await fn(); } catch (err) { console.warn(err?.name); toast(t("Something went wrong: {msg}", { msg: t(err?.message || String(err)) }), { error: true }); return undefined; }
    },
  };

  const MOUNTS = { home: mountHome, sessions: mountLog, guns: mountGuns, ammo: mountAmmo, accessories: mountAccessories, library: mountLibrary, disciplines: mountDisciplines, drills: mountDrills, stats: mountStats, targets: mountTargets };

  // hero image: open on the lists and the overview; one entry (with its own photo) and forms show only the header backdrop
  const hero = app.hero = heroImage({ src: "../../images/heroes/guns.webp", focus: "72%" });
  const heroMode = () => { const s = store.get(), v = s.view[s.tab]; hero.set(v && !/^(library|type:)/.test(v) ? "slim" : "full"); };
  store.subscribe((changed) => { if (changed.has("tab") || changed.has("view")) heroMode(); });
  heroMode();

  function mount() {
    closePopover({ restoreFocus: false });
    closeSheet();
    views.forEach((v) => v?.destroy?.());
    views = [];
    document.title = "Mace Guns";
    const header = h("header", { class: "m-header gn-header" });
    const main = h("main", { class: "m-main gn-main", id: "gn-main", tabindex: "-1" });
    const tabbar = h("div", { class: "gn-tabbarwrap" });
    clear(root, hero.el, header, hero.space, main, tabbar);
    hero.attach(header);
    views.push(mountHeader(app, header, tabbar));
    let tabView = null, shown = "";
    const show = () => {
      const s = store.get();
      const key = s.status === "ready" ? `tab:${s.tab}` : s.status;
      if (key === shown) return;
      shown = key;
      tabView?.destroy?.();
      clear(main);
      app.headAdd?.bind(null);
      app.search?.bind(null);   // a page with a search binds the header search again
      main.dataset.tab = s.status === "ready" ? s.tab : "status";
      if (s.status === "ready") {
        const nav = subNav(app, s.tab);
        const body = h("div", { class: "gn-section" });
        main.append(h("div", { class: nav ? "gn-sectionwrap m-subnavwrap" : "gn-sectionwrap" }, nav, body));
        tabView = MOUNTS[s.tab](app, body);
      } else tabView = mountStatus(app, main);
    };
    views.push({ destroy: store.subscribe((changed) => { if (changed.has("tab") || changed.has("status")) show(); }) });
    views.push({ destroy: () => tabView?.destroy?.() });
    show();
  }

  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });

  mount();
  app.connect();
}

start();
