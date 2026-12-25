// Entry point of Mace Military: the frame. Loads the starting data (data/defaults.json), opens the repository
// (device copy first, then sync with military-api, or the mock with ?mock=1 / config.json { "demo": true }),
// and shows the module of the current route (#/<module>/<rest>; ?tab=<module> works too).
import { initLang, initTheme, applyTheme, t } from "./i18n.js";
import * as S from "./settings.js";
import { VERSION } from "./version.js";
import { MODULES, moduleById } from "./registry.js";
import { createRepo } from "./data/repo.js";
import { deviceLocal, memoryLocal, deviceTexts, memoryTexts } from "./data/local.js";
import { httpTransport } from "./data/http.js";
import { mockTransport } from "./data/mock.js";
import { TransportError } from "./data/errors.js";
import { sampleKit } from "./data/sample.js";
import { stampsOf } from "./data/sync.js";
import { httpHomeLink, mockHomeLink } from "./home/link.js";
import { h, clear } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { closeSheet } from "./ui/sheet.js";
import { snack } from "./ui/snack.js";
import { mountHeader } from "./ui/header.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
let MOCK = params.get("mock") === "1";
const MOCK_STATE = params.get("state") || "";

async function loadJson(url) { try { const r = await fetch(url, { cache: "no-store" }); return r.ok ? await r.json() : {}; } catch { return {}; } }
/** Without a setting: over HTTPS (Tailscale Serve on the gateway) the gateway path, else the container port. */
const https = location.protocol === "https:";
const defaultApi = () => (https ? "/military-api" : `http://${location.hostname}:8793`);
const defaultHome = () => (https ? "/home-api" : `http://${location.hostname}:8792`);

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [mod, ...rest] = raw.split("/");
  const fallback = moduleById(params.get("tab"))?.id || MODULES[0].id;
  return { module: moduleById(mod)?.id || fallback, rest: moduleById(mod) ? rest.map(decodeURIComponent).join("/") : "" };
}

async function start() {
  backHistory();      // Browser Back closes open sheets and dialogs (views already route by hash)
  initLang();
  initTheme();
  document.body.append(h("div", { class: "mi-verbadge", "aria-hidden": "true", title: `Mace Military ${VERSION}` }, `v${VERSION}`));
  const config = MOCK ? { dashboardUrl: "../../" } : await loadJson("./config.json");
  if (config.demo === true) MOCK = true;
  const defaults = await loadJson("./data/defaults.json");
  const categories = new Map((defaults.categories || []).map(([id, name]) => [id, name]));
  const root = document.getElementById("app");
  const routeSubs = new Set();

  let repo = null, homeLink = null, transport = null, texts = null;
  function build() {
    if (MOCK) {
      transport = mockTransport({ state: MOCK_STATE, defaults });
      // offline demo: a device that synced earlier and lost the connection
      const seed = MOCK_STATE === "offline" ? (() => { const kit = sampleKit(Date.now(), defaults); return { kit, base: { version: "1", stamps: stampsOf(kit) }, pending: {}, conflicts: [], lastSync: Date.now() - 3 * 3600e3 }; })() : null;
      repo = createRepo({ local: memoryLocal(seed), transport, defaults });
      homeLink = mockHomeLink({ state: MOCK_STATE });
      texts = memoryTexts();
    } else {
      const token = S.get("ha-token", "");
      const base = S.get("api-url") || config.apiUrl || defaultApi();
      transport = token ? httpTransport({ base, token }) : { load: async () => { throw new TransportError("unconfigured", "Not connected"); } };
      repo = createRepo({ local: deviceLocal(), transport, defaults });
      homeLink = httpHomeLink({ base: S.get("home-url") || config.homeApiUrl || defaultHome(), token });
      texts = deviceTexts();
    }
  }
  build();

  const app = {
    config, defaults, mock: MOCK, secure: window.isSecureContext && https, user: MOCK ? "Demo" : "",
    get repo() { return repo; },
    get kit() { return repo.kit; },
    get homeLink() { return homeLink; },
    get transport() { return transport; },
    /** device cache of the document texts (knowledge base) */
    get texts() { return texts; },
    route: parseRoute(),
    onRoute(fn) { routeSubs.add(fn); return () => routeSubs.delete(fn); },
    /** Go to a route inside the tool, e.g. app.go("equipment/item/i_1"). */
    go(path) { const next = `#/${path}`; if (location.hash === next) return; location.hash = next; },
    catName: (id) => t(categories.get(id) || "Other"),
    categories: () => [...categories.keys()],
    toast, snack,
    remount: () => mount(),
    async reconnect() { build(); app.kb = null; mount(); await open(); },
    kb: null, // knowledge index (modules/knowledge/kb.js), built when first needed
    async wipeDevice() { await deviceLocal().clear?.(); await deviceTexts().clear?.(); toast(t("The copy on this device was removed.")); await app.reconnect(); },
    /** Runs fn; failures become a toast. Returns fn's result, or undefined after a failure. */
    async act(fn) {
      try { return await fn(); } catch (err) { console.warn(err?.name || "error"); toast(t("Something went wrong: {msg}", { msg: t(err?.message || String(err)) }), { error: true }); return undefined; }
    },
    /** Delete entries with Undo (snackbar). */
    async remove(section, ids, label, summary) {
      const removed = await repo.remove(section, ids, summary);
      snack(label, { action: t("Undo"), onAction: () => repo.restore(removed, `${summary} undone`) });
    },
  };

  const hero = app.hero = heroImage({ src: "../../images/heroes/military.webp", focus: "74%" });
  hero.set("full");
  let header = null, view = null, viewId = "";
  function showModule() {
    const main = document.getElementById("mi-main");
    const r = app.route;
    if (view && viewId === r.module && view.route) { view.route(r.rest); return; }
    view?.destroy?.();
    app.headAdd?.bind(null);
    app.search?.bind(null);   // a page with a search binds the header search again
    clear(main);
    viewId = r.module;
    main.dataset.module = r.module;
    view = moduleById(r.module).mount(app, main, r.rest);
  }

  function mount() {
    closePopover({ restoreFocus: false });
    closeSheet();
    header?.destroy?.(); view?.destroy?.(); view = null; viewId = "";
    document.title = "Mace Military";
    const head = h("header", { class: "m-header mi-header" });
    const main = h("main", { class: "m-main mi-main", id: "mi-main", tabindex: "-1" });
    const tabbar = h("div", { class: "mi-tabbarwrap" });
    clear(root, hero.el, head, hero.space, main, tabbar);
    hero.attach(head);
    header = mountHeader(app, head, tabbar);
    showModule();
  }

  window.addEventListener("hashchange", () => {
    const prev = app.route.module;
    app.route = parseRoute();
    closePopover({ restoreFocus: false });
    closeSheet();
    showModule();
    routeSubs.forEach((fn) => fn(app.route));
    if (prev !== app.route.module) hero.toStart();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  // sync again when the connection comes back or the page is shown again
  window.addEventListener("online", () => repo.sync());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") repo.sync(); });

  async function open() {
    try { await repo.open(); } catch (err) { console.warn(err?.name || "error"); toast(t("The copy on this device could not be read."), { error: true }); }
  }
  mount();
  await open();
  window.__mi = app; // tests
}

start();
