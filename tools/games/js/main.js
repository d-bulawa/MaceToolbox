// Entry point: picks the transport (games-api, or the sample data with ?mock=1 / config "demo"), loads the
// library and the free games, mounts the header and redraws the current library when the state changes.

import { initLang, initTheme, applyTheme, t } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { httpTransport } from "./data/api.js";
import { mockTransport } from "./data/mock.js";
import { DEFAULT_SORT, SORTS, toggleFavorite, withRedeemed } from "./model/library.js";
import { h, clear } from "./ui/dom.js";
import { closePopover } from "./ui/popover.js";
import { mountHeader } from "./ui/header.js";
import { toast } from "./ui/popover.js";
import { openProfile, errorText } from "./ui/profile.js";
import { openDetail, closeDetail } from "./ui/detail.js";
import { filterPanel, gamesView, monitorView, assetsView, emptyState, loadingState } from "./ui/views.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
const MOCK_PARAM = params.get("mock") === "1";
const RELOAD_MS = 10 * 60 * 1000;

async function loadConfig() {
  if (MOCK_PARAM) return {};
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    return res.ok ? await res.json() : {};
  } catch { return {}; }
}

// "free" was the name of the monitor tab until 0.8.0 (stored setting, old links)
const libOf = (v) => (v === "free" ? "monitor" : pick(v, ["games", "monitor", "assets"], "games"));
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

async function start() {
  initLang();
  initTheme();
  document.body.append(h("div", { class: "gm-verbadge", "aria-hidden": "true", title: `Mace Games ${VERSION}` }, `v${VERSION}`));
  const config = await loadConfig();
  const mock = MOCK_PARAM || config.demo === true;
  const makeTransport = () => (mock ? mockTransport({ state: params.get("state") || "" })
    : httpTransport({ base: S.get("server") || config.serverUrl || "/games-api", token: S.get("token") || "" }));

  const store = createStore({
    lib: libOf(S.get("lib")),
    view: pick(S.get("view"), ["grid", "list"], "grid"),
    sort: pick(S.get("sort"), SORTS.map((x) => x[0]), DEFAULT_SORT),
    q: "", filters: new Set(), genres: new Set(), favOnly: false, filtersOpen: false,
    favs: new Set(S.getJson("favorites", []) || []),
    data: null, free: null, links: null, linksFailed: false, phase: "loading", error: null, visibleGames: null, visibleAssets: null,
  });
  const root = document.getElementById("app");
  let headerRef = null, unsubRender = null, etag = "";

  const app = {
    store, config, mock, transport: makeTransport(),
    remount: () => mount(),
    reconnect() { app.transport = makeTransport(); etag = ""; store.set({ data: null, free: null, links: null, linksFailed: false, phase: "loading", error: null }); app.reload(); },
    openDetail: (g) => openDetail(app, g),
    toggleFav(g) {
      const favs = toggleFavorite(store.get().favs, g);
      S.setJson("favorites", [...favs]);
      store.set({ favs });
    },
    async reload() {
      const tr = app.transport;
      const before = store.get().links;
      const [lib, free, links] = await Promise.allSettled([tr.library(etag), tr.free(), tr.links()]);
      if (tr !== app.transport) return;            // reconnected meanwhile
      const patch = {};
      if (lib.status === "fulfilled") {
        if (!lib.value.notModified) { patch.data = lib.value.data; etag = lib.value.etag; }
        patch.phase = "ready"; patch.error = null;
      } else if (!store.get().data) { patch.phase = "error"; patch.error = lib.reason; }
      if (free.status === "fulfilled") patch.free = free.value;
      patch.linksFailed = links.status === "rejected";
      if (!patch.linksFailed && store.get().links === before) patch.links = links.value;   // not over a link saved meanwhile
      store.set(patch);
    },
    /** Shown at once; taken back with a message when the server does not accept it. */
    async setRedeemed(id, on) {
      const show = (v) => store.set({ free: withRedeemed(store.get().free, id, v) });
      show(on);
      try { await app.transport.setRedeemed(id, on); show(on); }   // again: a reload may have come in between
      catch (e) { show(!on); toast(t("Could not be saved: {msg}", { msg: errorText(e) }), { error: true }); }
    },
    async saveLink(link) {
      const saved = await app.transport.saveLink(link);
      const all = store.get().links || [];
      store.set({ links: all.some((l) => l.id === saved.id) ? all.map((l) => (l.id === saved.id ? saved : l)) : [...all, saved] });
    },
    async deleteLink(id) {
      await app.transport.deleteLink(id);
      store.set({ links: (store.get().links || []).filter((l) => l.id !== id) });
    },
  };

  // Browser Back: "#/games" | "#/monitor" | "#/assets" (the game dialog is an overlay of its own).
  const nav = backHistory({ read: () => store.get().lib, apply: (lib) => { const id = libOf(lib); S.set("lib", id); store.set({ lib: id }); } });
  store.subscribe((changed) => { if (changed.has("lib")) nav.sync(); });

  const hero = app.hero = heroImage({ src: "../../images/heroes/games.webp", focus: "57%" });
  hero.set("full");
  store.subscribe((changed) => { if (changed.has("lib")) hero.toStart(); });
  function mount() {
    closePopover({ restoreFocus: false });
    closeDetail();
    headerRef?.destroy();
    unsubRender?.();
    document.title = "Mace Games";
    const header = h("header", { class: "m-header gm-header" });
    const filters = h("div", { class: "gm-filterhost" });
    const main = h("main", { class: "gm-main", tabindex: "-1" });
    clear(root, hero.el, header, hero.space, h("div", { class: "m-main gm-body" }, filters, main));
    headerRef = mountHeader(app, header);
    hero.attach(header);

    const VIEW_KEYS = ["lib", "view", "sort", "q", "filters", "genres", "favOnly", "favs", "data", "free", "phase", "error"];
    const FILTER_KEYS = ["lib", "filters", "genres", "favOnly", "filtersOpen", "data"];
    function renderFilters() {
      const s = store.get();
      if (s.lib !== "games" || !s.filtersOpen || !s.data) { clear(filters); return; }
      clear(filters, filterPanel(app));
    }
    function render() {
      const s = store.get();
      if (s.lib === "monitor") {
        if (s.free) return monitorView(app, main);
        return clear(main, s.phase === "error" ? errorScreen(app, s.error) : loadingState());
      }
      if (!s.data) return clear(main, s.phase === "error" ? errorScreen(app, s.error) : loadingState());
      return s.lib === "assets" ? assetsView(app, main) : gamesView(app, main);
    }
    unsubRender = store.subscribe((changed) => {
      if (FILTER_KEYS.some((k) => changed.has(k))) renderFilters();
      // a star toggled in the grid redraws only when the favorites filter depends on it
      if (changed.size === 1 && changed.has("favs") && !store.get().favOnly) return;
      if (VIEW_KEYS.some((k) => changed.has(k))) render();
    });
    renderFilters();
    render();
  }

  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  setInterval(() => { if (!document.hidden) app.reload(); }, RELOAD_MS);
  mount();
  app.reload();
}

function errorScreen(app, e) {
  const kind = e?.kind;
  if (kind === "empty") return emptyState("refresh", t("No Library Yet"), t("games-api has not finished its first sync. Steam, PlayStation and the Heroic export are read every two hours."));
  const settings = h("button", { type: "button", class: "m-btn", text: t("Open Settings"), onclick: (ev) => openProfile(app, document.querySelector(".m-avatar") || ev.currentTarget) });
  const title = kind === "auth" ? t("Not Signed In") : kind === "offline" ? t("Server Not Reachable") : kind === "unconfigured" ? t("Not Connected") : t("Could Not Load the Library");
  return emptyState("gamepad", title, errorText(e), settings);
}

start();
