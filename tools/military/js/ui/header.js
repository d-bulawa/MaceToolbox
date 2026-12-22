// Page header: brand ("Mace Military" is a literal, never t()), subtitle, the module tabs (in the header on wide
// screens, as a bottom tab bar on phones), the sync, Alerts and profile buttons.
import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { headerAdd } from "../../../shared/header.js";
import { headerAlerts } from "../../../shared/alerts.js";
import { openProfile } from "./profile.js";
import { openSync, syncLabel } from "./syncpop.js";
import { MODULES } from "../registry.js";
import { live } from "../model/kit.js";
import { dueList, todayIso } from "../model/items.js";
import { t, tn } from "../i18n.js";

export function mountHeader(app, root, tabbar) {
  const subtitle = h("div", { class: "m-subtitle mi-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "mi-logofallback m-grad", "aria-hidden": "true" })));
  const syncBtn = h("button", { type: "button", class: "m-btn mi-syncbtn", "data-variant": "ghost", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => openSync(app, syncBtn) });
  // header search (shared): hidden until a page binds it (Equipment list, Knowledge)
  const search = headerSearch({ label: t("Search") });
  search.hidden = true;
  app.search = search;
  // alerts of all modules (deadlines passed or soon) behind one button, never as counts on the tabs
  const alertItems = () => MODULES.flatMap((m) => m.alerts?.(app) || []);
  const alerts = headerAlerts({ onOpen: alertItems });
  // primary button (shared): a page with something to add binds it, null hides it
  const add = headerAdd();
  app.headAdd = add;
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile and Settings"), title: t("Profile and Settings"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  const tabs = h("nav", { class: "m-tabs mi-tabs", "aria-label": t("Sections") },
    MODULES.map((m) => h("a", { class: "m-tab", href: `#/${m.id}`, dataset: { tab: m.id } }, icon(m.icon, { cls: "mi-tabico" }), h("span", {}, t(m.label)))));
  const bar = h("nav", { class: "m-tabbar mi-tabbar", "aria-label": t("Sections") },
    MODULES.map((m) => h("a", { class: "m-tabbar-item", href: `#/${m.id}`, dataset: { tab: m.id } },
      h("span", { class: "m-tabbar-icon" }, icon(m.icon, { cls: "" })), h("span", {}, t(m.label)))));
  clear(root,
    h("div", { class: "m-brand mi-brand" },
      launcherLogo(logo, { current: "Military", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "mi-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Military"), subtitle)),
    h("div", { class: "m-center mi-center" }, tabs),
    h("div", { class: "m-actions" }, syncBtn, search.el, alerts.el, add.el, avatar));
  clear(tabbar, bar);

  function render() {
    const s = app.repo.state;
    const items = live(s.kit.items).length;
    const due = dueList(s.kit, todayIso()).length;
    subtitle.textContent = `${tn(items, "{n} item", "{n} items")}${due ? " · " + tn(due, "{n} deadline", "{n} deadlines") : ""}${app.mock ? " · " + t("Sample data (demo)") : ""}`;
    const lab = syncLabel(app, s);
    syncBtn.replaceChildren(icon(lab.icon, { cls: "" }), h("span", { class: "mi-synctext" }, lab.text));
    syncBtn.dataset.state = lab.state;
    syncBtn.setAttribute("aria-label", `${t("Sync")}: ${lab.long}`);
    syncBtn.title = lab.long;
    const cur = app.route.module;
    for (const a of [...tabs.querySelectorAll(".m-tab")]) a.setAttribute("aria-current", String(a.dataset.tab === cur));
    for (const a of [...bar.querySelectorAll(".m-tabbar-item")]) { if (a.dataset.tab === cur) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    alerts.update(alertItems());
  }
  const unsub = app.repo.subscribe(render);
  const unroute = app.onRoute(render);
  render();
  return { destroy() { unsub(); unroute(); } };
}
