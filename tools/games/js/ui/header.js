// Page header in the Mace layout: brand (logo opens the tool overview, "Mace Games", count line) on the
// left, the library tabs (Games, Monitor, Assets) centered, then search, filter, sort and view as round icon
// buttons and the avatar. On phones the tabs move to their own centered row and the tools below them.

import { h, clear, icon, iconButton } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { openPopover, closePopover, menuKeys } from "./popover.js";
import { openProfile } from "./profile.js";
import { headerSearch } from "../../../shared/search.js";
import { SORTS, newFree } from "../model/library.js";
import * as S from "../settings.js";
import { t, num, tn, ago } from "../i18n.js";

const LIBS = [["games", "Games", "gamepad"], ["monitor", "Monitor", "monitor"], ["assets", "Assets", "cube"]];

export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle gm-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "gm-logofallback m-grad", "aria-hidden": "true" })));

  const tabs = LIBS.map(([id, label, ic]) => h("button", { type: "button", class: "m-tab gm-tab", dataset: { lib: id },
    onclick: () => { closePopover({ restoreFocus: false }); S.set("lib", id); store.set({ lib: id }); } },
  icon(ic, { cls: "gm-tabico" }), h("span", { class: "gm-tablabel", text: t(label) }), h("span", { class: "gm-tabcount" })));
  const tabbar = h("nav", { class: "m-tabs gm-tabs", "aria-label": t("Library") }, tabs);

  // search: the shared header search (round button expanding into a pill, like the dashboard); filters live
  const search = headerSearch({ label: t("Search Games"), clearLabel: t("Clear Search"), onQuery: (q) => store.set({ q }) });

  const badge = h("span", { class: "m-badge", hidden: true });
  const filterBtn = iconButton("filter", t("Filters"), () => {
    closePopover({ restoreFocus: false });
    store.set({ filtersOpen: !store.get().filtersOpen });
  }, { cls: "gm-filterbtn", attrs: { "aria-expanded": "false", "aria-controls": "gm-filters" } });
  filterBtn.append(badge);
  const sortBtn = iconButton("sort", t("Sort"), () => openSort(app, sortBtn), { attrs: { "aria-haspopup": "menu", "aria-expanded": "false" } });
  const viewBtn = iconButton("list", t("List View"), () => {
    const v = store.get().view === "list" ? "grid" : "list";
    S.set("view", v);
    store.set({ view: v });
  });
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile: Settings and Connection"), title: t("Profile: Settings and Connection"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  const tools = h("div", { class: "gm-tools" }, filterBtn, sortBtn, viewBtn);

  clear(root,
    h("div", { class: "m-brand gm-brand" },
      launcherLogo(logo, { current: "Games", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "gm-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Games"), subtitle)),
    h("div", { class: "m-center gm-center" }, tabbar),
    h("div", { class: "m-actions gm-actions" }, search.el, tools, avatar));

  function render() {
    const s = store.get();
    for (const b of tabs) b.setAttribute("aria-current", String(b.dataset.lib === s.lib));
    const counts = { games: s.data?.all_games?.length, monitor: s.free?.items?.length, assets: s.data?.fab_assets?.length };
    for (const b of tabs) {
      const n = counts[b.dataset.lib];
      b.querySelector(".gm-tabcount").textContent = n ? num(n) : "";
      b.toggleAttribute("data-new", b.dataset.lib === "monitor" && newFree(s.free).length > 0);
    }
    const games = s.lib === "games";
    filterBtn.hidden = !games;
    sortBtn.hidden = !games;
    viewBtn.hidden = !games;
    search.hidden = s.lib === "monitor";
    search.setLabel(s.lib === "assets" ? t("Search Assets") : t("Search Games"));
    search.setValue(s.q);
    const n = s.filters.size + s.genres.size + (s.favOnly ? 1 : 0);
    badge.hidden = !n;
    badge.textContent = n ? String(n) : "";
    filterBtn.setAttribute("aria-expanded", String(!!s.filtersOpen));
    filterBtn.toggleAttribute("data-on", !!s.filtersOpen || n > 0);
    const list = s.view === "list";
    clear(viewBtn, icon(list ? "grid" : "list", { cls: "" }));
    viewBtn.setAttribute("aria-label", t(list ? "Grid View" : "List View"));
    viewBtn.title = t(list ? "Grid View" : "List View");
    subtitle.textContent = subtitleText(app, s);
  }
  const unsub = store.subscribe(render);
  render();
  return { destroy: unsub };
}

function subtitleText(app, s) {
  if (s.phase === "loading" && !s.data) return t("Loading…");
  if (!s.data && s.lib !== "monitor") return app.mock ? t("Sample data (demo)") : "";
  const demo = app.mock ? ` · ${t("Sample data")}` : "";
  if (s.lib === "monitor") {
    const f = s.free;
    if (!f) return "";
    const parts = [tn(f.items?.length || 0, "{n} free now", "{n} free now")];
    const fresh = newFree(f).length;
    if (fresh) parts.push(tn(fresh, "{n} new", "{n} new"));
    if (f.redeemed?.length) parts.push(tn(f.redeemed.length, "{n} redeemed", "{n} redeemed"));
    if (f.updated) parts.push(t("checked {time}", { time: ago(f.updated) }));
    return parts.join(" · ") + demo;
  }
  if (s.lib === "assets") {
    const all = s.data.fab_assets?.length || 0;
    const shown = s.visibleAssets ?? all;
    return (shown === all ? tn(all, "{n} FAB asset", "{n} FAB assets") : t("{shown} of {n} FAB assets", { shown: num(shown), n: num(all) })) + demo;
  }
  const all = s.data.all_games?.length || 0;
  const shown = s.visibleGames ?? all;
  const parts = [shown === all ? tn(all, "{n} game", "{n} games") : t("{shown} of {n} games", { shown: num(shown), n: num(all) }),
    t("{h} h played", { h: num(Math.round(s.data.total_hours || 0)) })];
  if (s.data.updated) parts.push(t("updated {time}", { time: ago(s.data.updated) }));
  return parts.join(" · ") + demo;
}

function openSort(app, anchor) {
  const { store } = app;
  openPopover({
    id: "sort", anchor, label: t("Sort"), role: "menu", width: 240,
    content: (close) => {
      const cur = store.get().sort;
      const menu = h("div", { class: "gm-menu" },
        h("div", { class: "m-pop-title", text: t("Sort By") }),
        SORTS.map(([v, label]) => h("button", { type: "button", class: "m-item gm-menuitem", role: "menuitem", "aria-current": String(v === cur),
          onclick: () => { S.set("sort", v); store.set({ sort: v }); close(); } },
        h("span", { class: "m-item-name", text: t(label) }), v === cur ? icon("check", { cls: "gm-menucheck" }) : null)));
      menuKeys(menu);
      return menu;
    },
  });
}
