// Entry point: picks the transport (the real services, or the fake home server with ?mock=1 / config
// "demo"), loads all four sources in parallel, redraws the cards and refreshes every minute.

import { initLang, initTheme, applyTheme, t, fmtStamp } from "./i18n.js";
import * as S from "./settings.js";
import { createStore } from "./store.js";
import { VERSION } from "./version.js";
import { loadAll } from "./data/sources.js";
import { createMockTransport, MOCK_CONFIG } from "./data/mock.js";
import { chartTip } from "../../shared/chart.js";
import { filterChips } from "../../shared/viewbar.js";
import { h, clear } from "./ui/dom.js";
import { closePopover } from "./ui/popover.js";
import { mountHeader } from "./ui/header.js";
import { openProfile } from "./ui/profile.js";
import { renderBanner, servicesCard, speedCard, updatesCard, dnsCard } from "./ui/cards.js";
import { backHistory } from "../../shared/history.js";
import { heroImage } from "../../shared/hero.js";
import { enhanceControls } from "../../shared/controls.js";

enhanceControls();   // Mace dropdowns and date pickers for every <select> and <input type=date>

const params = new URLSearchParams(location.search);
const MOCK_PARAM = params.get("mock") === "1";
const REFRESH_MS = 60_000;
const LOADING = () => ({ kuma: { state: "loading" }, speed: { state: "loading" }, wud: { state: "loading" }, dns: { state: "loading" } });

async function loadConfig() {
  if (MOCK_PARAM) return {};
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    return res.ok ? await res.json() : {};
  } catch { return {}; }
}

async function start() {
  backHistory();      // Browser Back closes open sheets and dialogs (views already route by hash)
  initLang();
  initTheme();
  document.body.append(h("div", { class: "st-verbadge", "aria-hidden": "true", title: `Mace Status ${VERSION}` }, `v${VERSION}`));
  const config = await loadConfig();
  const mock = MOCK_PARAM || config.demo === true;
  const fake = mock ? createMockTransport({ state: params.get("state") || "" }) : null;
  const store = createStore({ results: LOADING(), loading: true, updatedAt: null, at: null });
  const root = document.getElementById("app");
  let headerRef = null, unsubRender = null;

  const sourceConfig = () => (mock ? MOCK_CONFIG : S.sourceConfig(config));
  let run = 0;
  const app = {
    store, config, mock,
    sources: sourceConfig,
    remount: () => mount(),
    async refresh() {
      const mine = ++run;
      store.set({ loading: true });
      const results = await loadAll(sourceConfig(), mock ? { transport: fake.transport, timeoutMs: Infinity } : {});
      if (mine !== run) return;          // a newer refresh is running
      store.set({ results, loading: false, updatedAt: new Date() });
    },
  };

  function ctx() {
    const cfg = sourceConfig();
    return {
      mock,
      urls: { kuma: cfg.kuma.url, speed: cfg.speed.url, wud: cfg.wud.url, dns: cfg.dns.url },
      at: store.get().at, pickAt: (at) => { chartTip.hide(); store.set({ at }); },   // the time picked in a chart (ms)
      openSetup: () => openProfile(app, document.querySelector(".m-avatar")),
    };
  }

  const hero = app.hero = heroImage({ src: "../../images/heroes/status.webp", focus: "70%" });
  hero.set("full");
  function mount() {
    closePopover({ restoreFocus: false });
    headerRef?.destroy();
    unsubRender?.();
    document.title = "Mace Status";
    const header = h("header", { class: "m-header st-header" });
    const banner = h("div", { class: "m-main st-bannerhost" });
    const grid = h("main", { class: "m-main st-main", tabindex: "-1" });
    clear(root, hero.el, header, hero.space, banner, grid);
    hero.attach(header);
    headerRef = mountHeader(app, header);

    function render() {
      const { results, loading } = store.get();
      const c = ctx();
      clear(banner, renderBanner(results, { loading }));
      clear(grid, c.at != null ? h("div", { class: "m-xf st-xf", role: "status" }, filterChips([[t("As of {when}", { when: fmtStamp(c.at) }), () => c.pickAt(null)]])) : null, servicesCard(results.kuma, c), speedCard(results.speed, c), updatesCard(results.wud, c), dnsCard(results.dns, c));
    }
    unsubRender = store.subscribe((changed) => { if (changed.has("results") || changed.has("loading") || changed.has("at")) render(); });
    render();
  }

  window.addEventListener("storage", (e) => {
    if (e.key === "theme-mode") applyTheme(e.newValue === "dark" ? "dark" : "light");
    if (e.key === "np-lang") { initLang(); mount(); }
  });
  setInterval(() => { if (!document.hidden) app.refresh(); }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    const at = store.get().updatedAt;
    if (!document.hidden && (!at || Date.now() - at.getTime() > REFRESH_MS)) app.refresh();
  });

  mount();
  app.refresh();
}

start();
