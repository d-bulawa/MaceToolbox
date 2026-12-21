// Page header: brand (logo opens the tool overview, "Mace Travel", subtitle with the sync state), the view tabs
// (Map, Trips, Statistics) and the actions: add a visit, avatar with the profile popover.

import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { openProfile } from "./profile.js";
import { t, tn, ago } from "../i18n.js";

export const VIEWS = [["map", "Map", "map"], ["trips", "Trips", "list"], ["stats", "Statistics", "chart"]];

export function viewTabs(app, cls = "") {
  const nav = h("nav", { class: `m-tabs tv-tabs ${cls}`.trim(), "aria-label": t("Views") });
  const draw = () => nav.querySelectorAll(".m-tab").forEach((b) => b.setAttribute("aria-current", String(b.dataset.v === app.state.get().view)));
  for (const [v, label, ico] of VIEWS) nav.append(h("button", { type: "button", class: "m-tab", dataset: { v }, onclick: () => app.state.set({ view: v }) }, icon(ico), h("span", {}, t(label))));
  draw();
  return { el: nav, draw };
}

export function mountHeader(app, root) {
  const subtitle = h("div", { class: "m-subtitle tv-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "tv-logofallback m-grad", "aria-hidden": "true" })));
  // header search (shared): hidden until a view binds it (Trips)
  const search = headerSearch({ label: t("Search Places") });
  search.hidden = true;
  app.search = search;
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile: Settings and Connections"), title: t("Profile: Settings and Connections"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  const add = h("button", { type: "button", class: "m-btn tv-addbtn", onclick: () => app.editVisit(null) }, icon("plus", { cls: "" }), h("span", {}, t("Add Visit")));
  const tabs = viewTabs(app, "tv-headtabs");

  clear(root,
    h("div", { class: "m-brand tv-brand" },
      launcherLogo(logo, { current: "Travel", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "tv-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Travel"), subtitle)),
    h("div", { class: "m-center tv-center" }, tabs.el),
    h("div", { class: "m-actions" }, add, search.el, avatar));

  function render() {
    const s = app.repo.state;
    const n = app.visits().length;
    let sync = "";
    if (app.mock) sync = t("Sample data (demo)");
    else if (s.sync === "syncing") sync = t("Syncing…");
    else if (s.sync === "offline" || s.sync === "unconfigured") sync = s.pending ? t("On this device, {n} waiting", { n: s.pending }) : t("On this device");
    else if (s.sync === "auth") sync = t("Not signed in");
    else if (s.sync === "error") sync = t("Sync failed");
    else if (s.lastSync) sync = t("Synced {when}", { when: ago(s.lastSync) });
    subtitle.textContent = [tn(n, "{n} visit", "{n} visits"), sync].filter(Boolean).join(" · ");
    subtitle.dataset.state = s.sync;
    tabs.draw();
  }
  render();
  return { render };
}
