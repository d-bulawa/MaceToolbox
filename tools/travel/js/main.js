// Entry point: loads the map data, opens the device copy of the travel map (IndexedDB) and syncs it with
// travel-api (or the in-memory mock with ?mock=1 / config "demo"), then mounts the header, the toolbar and the
// current view (Map, Trips, Statistics). window.tvApp exposes the app for tests.

import { initLang, initTheme, applyTheme, t, tn } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { loadBase, makeProjection, loadRegions } from "./model/geo.js";
import { peopleOf, visibleVisits, metaOf, normVisit, newId, seedPeople } from "./model/travel.js";
import { scratchIndex } from "./model/scratch.js";
import { dismissEntry } from "./model/immich-import.js";
import { createRepo } from "./data/repo.js";
import { deviceLocal, memoryLocal } from "./data/local.js";
import { httpTransport } from "./data/http.js";
import { mockTransport, mockImmich } from "./data/mock.js";
import { ImmichClient } from "./data/immich.js";
import { syncImmich } from "./data/immich-sync.js";
import { h, clear } from "./ui/dom.js";
import { closePopover, toast } from "./ui/popover.js";
import { closeSheet } from "./ui/sheet.js";
import { mountHeader, viewTabs } from "./ui/header.js";
import { toolbar } from "./ui/toolbar.js";
import { mountMap } from "./ui/map.js";
import { renderPanel } from "./ui/panel.js";
import { renderTrips } from "./ui/trips.js";
import { renderStats } from "./ui/stats.js";
import { openVisitDialog } from "./ui/visit-dialog.js";
import { openSettings } from "./ui/profile.js";
import { pct, num } from "./i18n.js";
import { backHistory } from "../../shared/history.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
const MOCK_PARAM = params.get("mock") === "1";
const DAY = 864e5;

async function loadConfig() {
  if (MOCK_PARAM) return {};
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    return res.ok ? await res.json() : {};
  } catch { return {}; }
}

async function start() {
  initLang();
  initTheme();
  document.body.append(h("div", { class: "tv-verbadge", "aria-hidden": "true", title: `Mace Travel ${VERSION}` }, `v${VERSION}`));
  const root = document.getElementById("app");
  clear(root, h("div", { class: "tv-boot", role: "status" }, h("span", { class: "tv-spinner", "aria-hidden": "true" }), t("Loading the world…")));
  const config = await loadConfig();
  const mock = MOCK_PARAM || config.demo === true;
  const geo = await loadBase();
  const proj = makeProjection();

  const transportFor = () => mock ? mockTransport({ state: params.get("state") || "" })
    : httpTransport({ base: S.get("server") || config.serverUrl || "/travel-api", token: S.get("token") || "" });
  let transport = transportFor();
  const seedNames = Array.isArray(config.people) ? config.people.filter((x) => typeof x === "string" && x.trim()) : [];
  const makeRepo = () => createRepo({ local: mock ? memoryLocal() : deviceLocal(), transport, defaults: seedNames.length ? { seed: (m) => seedPeople(m, seedNames) } : {} });
  let repo = makeRepo();

  const hidden = new Set(S.getJson("hidden", []) || []);
  const level = ["city", "region", "country"].includes(S.get("level")) ? S.get("level") : "country";
  const state = createStore({ view: ["map", "trips", "stats"].includes(params.get("view")) ? params.get("view") : "map", level, visible: new Set(), selected: null });

  const app = {
    config, mock, geo, proj, state,
    get repo() { return repo; },
    immich: null, mapView: null, tripQuery: "",
    people: () => peopleOf(repo.map),
    visits: () => visibleVisits(repo.map, state.get().visible),
    home: () => metaOf(repo.map).home,
    select(sel) { state.set({ selected: sel }); },
    setLevel(l) { S.set("level", l); state.set({ level: l, selected: null }); if (l === "region") loadRegions().then((r) => { geo.regions = r; }); },
    toggleLayer(id) { if (hidden.has(id)) hidden.delete(id); else hidden.add(id); S.setJson("hidden", [...hidden]); syncVisible(); },
    showLayer(id) { hidden.delete(id); S.setJson("hidden", [...hidden]); syncVisible(); },
    editVisit(id, preset) { closePopover({ restoreFocus: false }); openVisitDialog(app, id, preset); },
    openSettings(focus) { closePopover({ restoreFocus: false }); openSettings(app, focus); },
    async saveVisit(draft, existing) {
      const before = units();
      const id = existing?.id || newId("v");
      await repo.change((m) => { m.visits[id] = normVisit({ ...draft, id, edited: existing?.source === "immich" ? true : draft.edited }); return m; }, existing ? "Visit changed" : "Visit added");
      revealNew(before);
      toast(existing ? t("Visit saved.") : t("Visit added."));
    },
    async removeVisit(id) {
      const v = repo.map.visits[id];
      if (!v) return;
      const removed = await repo.remove("visits", [id], "Visit removed");
      if (v.source === "immich") await repo.change((m) => { const d = dismissEntry(v); m.dismissed[d.id] = d; return m; }, "Immich visit dismissed");
      toast(t("Visit deleted."));
      if (!removed.length) return;
    },
    reconnect() { transport = transportFor(); repo = makeRepo(); openRepo(); },
    setupImmich,
    async runImmichSync(onProgress) {
      const before = units();
      const r = await syncImmich(app, { onProgress });
      revealNew(before);
      return r;
    },
    refresh: () => schedule(),
    remount: () => mount(),
  };
  window.tvApp = app;
  // Browser Back: "#/map" | "#/trips" | "#/stats".
  const nav = backHistory({ read: () => state.get().view, apply: (v) => state.set({ view: ["map", "trips", "stats"].includes(v) ? v : "map" }) });
  state.subscribe((changed) => { if (changed.has("view")) nav.sync(); });

  function setupImmich() {
    if (mock) { app.immich = params.get("immich") === "off" ? null : mockImmich(); return; }
    const key = S.get("immich-key");
    app.immich = key ? new ImmichClient({ transport: { immich: (p, o) => transport.immich(p, o) }, url: S.get("immich-url") || config.immichUrl || "", key }) : null;
  }
  setupImmich();

  function syncVisible() {
    const vis = new Set(app.people().map((p) => p.id).filter((id) => !hidden.has(id)));
    const cur = state.get().visible;
    if (vis.size !== cur.size || [...vis].some((x) => !cur.has(x))) state.set({ visible: vis });
  }

  // what is scratched at the current level, to animate the new ones
  function units() {
    const idx = scratchIndex(app.visits());
    return { countries: new Set(idx.countries.keys()), regions: new Set(idx.regions.keys()) };
  }
  function revealNew(before) {
    syncVisible();
    const after = units();
    const lv = state.get().level;
    const fresh = lv === "country" ? [...after.countries].filter((x) => !before.countries.has(x)).map((id) => ({ kind: "country", id }))
      : lv === "region" ? [...after.regions].filter((x) => !before.regions.has(x)).map((id) => ({ kind: "region", id })) : [];
    if (fresh.length && state.get().view === "map") requestAnimationFrame(() => app.mapView?.reveal(fresh));
  }

  // ── layout ──
  let headerRef = null, unsubs = [];
  const headerEl = h("header", { class: "m-header tv-header" });
  const phoneTabs = h("div", { class: "tv-phonetabs" });
  const toolbarEl = h("div", { class: "tv-toolbarhost" });
  const viewEl = h("main", { class: "tv-main", tabindex: "-1" });

  function mount() {
    closePopover({ restoreFocus: false });
    closeSheet();
    unsubs.forEach((u) => u()); unsubs = [];
    app.mapView?.destroy(); app.mapView = null;
    document.title = "Mace Travel";
    clear(root, headerEl, phoneTabs, toolbarEl, viewEl);
    headerRef = mountHeader(app, headerEl);
    const pt = viewTabs(app, "tv-phonetabsnav");
    clear(phoneTabs, pt.el);
    unsubs.push(state.subscribe((changed) => {
      if (changed.has("view")) { pt.draw(); headerRef.render(); renderView(); }
      else if (changed.has("visible") || changed.has("level")) renderView();
      else if (changed.has("selected")) { app.mapView?.update(); const p = viewEl.querySelector(".tv-panel"); if (p) renderPanel(app, p); }
    }));
    unsubs.push(repo.subscribe(() => { syncVisible(); headerRef.render(); schedule(); }));
    renderView();
  }

  let raf = 0;
  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const v = state.get().view;
      clear(toolbarEl, toolbar(app, { level: v === "map" }));
      if (v === "map" && app.mapView) { app.mapView.update(); renderPanel(app, viewEl.querySelector(".tv-panel")); drawSummary(); }
      else if (v === "trips") renderTrips(app, viewEl);
      else if (v === "stats") renderStats(app, viewEl);
      if (v !== "trips") app.search?.bind(null);
      headerRef?.render();
    });
  }

  let summaryEl = null;
  function drawSummary() {
    if (!summaryEl) return;
    const idx = scratchIndex(app.visits());
    const lv = state.get().level;
    const n = lv === "country" ? idx.countries.size : lv === "region" ? idx.regions.size : idx.cities.size;
    const label = lv === "country" ? tn(n, "{n} country", "{n} countries") : lv === "region" ? tn(n, "{n} region", "{n} regions") : tn(n, "{n} city", "{n} cities");
    const un = [...idx.countries.keys()].filter((iso) => geo.facts.countries[iso]?.un || iso === "VA" || iso === "PS").length;
    clear(summaryEl, h("span", { class: "m-chip tv-sumchip" }, h("b", {}, label), lv === "country" ? ` · ${t("{p} of the world", { p: pct(un / 195) })}` : ""));
  }

  // The map fills what is left of the viewport below it (iPad/iPhone: 100vh is taller than the visible area).
  function fitMap() {
    const host = viewEl.querySelector(".tv-maphost");
    if (!host) return;
    const vh = window.visualViewport?.height || window.innerHeight;
    const r = host.getBoundingClientRect();
    const top = r.top + window.scrollY;
    const below = document.documentElement.scrollHeight - (r.bottom + window.scrollY);   // padding under the map
    const phone = window.matchMedia("(max-width: 760px)").matches;
    document.documentElement.style.setProperty("--tv-map-h", Math.round(Math.max(phone ? 260 : 360, vh - top - Math.max(12, below))) + "px");
  }
  window.addEventListener("resize", () => requestAnimationFrame(fitMap));
  window.visualViewport?.addEventListener("resize", () => requestAnimationFrame(fitMap));

  function renderView() {
    const v = state.get().view;
    if (v !== "trips") app.search?.bind(null);   // only Trips has a search
    clear(toolbarEl, toolbar(app, { level: v === "map" }));
    app.mapView?.destroy(); app.mapView = null; summaryEl = null;
    viewEl.dataset.view = v;
    if (v === "map") {
      const host = h("div", { class: "tv-maphost" });
      const panel = h("aside", { class: "m-panel tv-panel", "aria-label": t("Place Details"), hidden: true });
      summaryEl = h("div", { class: "tv-summary" });
      const scrim = h("div", { class: "tv-panelscrim", hidden: true, onclick: () => app.select(null) });
      const card = h("section", { class: "m-card tv-mapcard", "aria-label": t("Scratch Map") }, host, summaryEl, scrim, panel);
      clear(viewEl, card);
      fitMap(); requestAnimationFrame(fitMap);
      app.mapView = mountMap(app, host);
      renderPanel(app, panel);
      drawSummary();
    } else if (v === "trips") renderTrips(app, viewEl);
    else renderStats(app, viewEl);
  }

  async function openRepo() {
    syncVisible();
    mount();
    await repo.open();
    syncVisible();
    schedule();
    maybeAutoImmich();
  }

  async function maybeAutoImmich() {
    if (!app.immich || S.get("immich-auto", "1") !== "1") return;
    if (!app.people().some((p) => p.immichId)) return;
    if (Date.now() - (metaOf(repo.map).lastImmichSync || 0) < DAY) return;
    if (!mock && repo.state.sync !== "idle") return;   // only with a working server (the proxy needs it)
    try {
      const r = await app.runImmichSync();
      if (r.added.length) toast(tn(r.added.length, "Immich: {n} new visit found", "Immich: {n} new visits found"));
    } catch (err) { console.warn("Immich sync failed:", err?.message || err); }
  }

  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  window.addEventListener("online", () => repo.sync());
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !mock && Date.now() - (repo.state.lastSync || 0) > 60_000) repo.sync(); });

  await openRepo();
}

start().catch((err) => {
  console.error(err);
  const root = document.getElementById("app");
  root.replaceChildren(h("div", { class: "m-empty tv-empty tv-fatal", role: "alert" }, h("b", {}, "Mace Travel"), h("span", {}, String(err?.message || err))));
});
