// Page header: brand ("Mace Money", subtitle), the section tabs (in the header on wide screens, in their
// own row on phones) and the actions: back to the dashboard and the profile.

import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { headerAdd } from "../../../shared/header.js";
import { openProfile } from "./profile.js";
import { computeAlerts, openAlerts } from "./alerts.js";
import { t, tn } from "../i18n.js";

export const TABS = [["overview", "Overview", "chart"], ["assets", "Assets", "gem"], ["transactions", "Transactions", "list"], ["recurring", "Recurring", "repeat"], ["categories", "Categories", "tag"], ["import", "Import", "upload"], ["accounts", "Accounts", "bank"]];

export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle mn-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "mn-logofallback m-grad", "aria-hidden": "true" })));
  const bell = h("button", { type: "button", class: "m-circle mn-bell", hidden: true, "aria-haspopup": "dialog", onclick: () => openAlerts(app) }, icon("bell", { cls: "" }), h("span", { class: "mn-belldot", "aria-hidden": "true" }));
  // header search (shared): hidden until a tab binds it (Bookings, Recurring)
  const search = headerSearch({ label: t("Search bookings") });
  search.hidden = true;
  app.search = search;
  // primary button (shared): a tab with something to add binds it, null hides it
  const add = headerAdd();
  app.headAdd = add;
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile and Settings"), title: t("Profile and Settings"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  const tabs = h("nav", { class: "m-tabs mn-tabs", "aria-label": t("Sections") },
    TABS.map(([id, label, ic]) => h("button", { type: "button", class: "m-tab", dataset: { tab: id }, "aria-current": String(store.get().tab === id), onclick: () => app.setTab(id) },
      icon(ic, { cls: "mn-tabico" }), h("span", {}, t(label)))));
  clear(root,
    h("div", { class: "m-brand mn-brand" },
      launcherLogo(logo, { current: "Money", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "mn-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Money"), subtitle)),
    h("div", { class: "m-center mn-center" }, tabs),
    h("div", { class: "m-actions" },
      search.el,
      bell,
      add.el,
      avatar));

  function render() {
    const s = store.get();
    const n = s.accounts.length;
    const bookings = Object.values(s.docs).reduce((a, d) => a + Object.keys(d.txns || {}).length, 0);
    tabs.hidden = s.status !== "ready";
    subtitle.textContent = s.status !== "ready" ? (app.mock ? t("Sample data (demo)") : t("Not connected"))
      : n ? `${tn(n, "{n} account", "{n} accounts")} · ${tn(bookings, "{n} booking", "{n} bookings")}` : t("No accounts yet");
    const open = s.status === "ready" && s.accounts.length ? computeAlerts(s, null).open.length : 0;
    bell.hidden = s.status !== "ready" || !s.accounts.length;
    bell.querySelector(".mn-belldot").hidden = !open;
    bell.setAttribute("aria-label", open ? t("{n} open alerts", { n: open }) : t("Alerts"));
    bell.title = bell.getAttribute("aria-label");
    tabs.querySelectorAll(".m-tab").forEach((b) => b.setAttribute("aria-current", String(b.dataset.tab === s.tab)));
  }
  const unsub = store.subscribe((changed) => { if (changed.has("accounts") || changed.has("docs") || changed.has("tab") || changed.has("status")) render(); });
  render();
  return { destroy() { unsub(); } };
}
