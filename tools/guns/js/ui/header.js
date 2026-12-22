// Page header: brand ("Mace Guns", subtitle), the tabs (in the header on wide screens, as a bottom tab bar on
// phones: thumb reach at the range) and the profile button. A tab is a GROUP of sections (store.tab is always a
// section id); groups with several sections get a sub-navigation above the content (subNav).
import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { headerAdd } from "../../../shared/header.js";
import { openProfile } from "./profile.js";
import { canWrite } from "../model/access.js";
import { maintenance } from "../model/rounds.js";
import { t, tn } from "../i18n.js";

/** [group id, label, icon, sections[]] in tab order. */
export const GROUPS = [
  ["home", "Home", "share", ["home"]],
  ["log", "Log", "calendar", ["sessions"]],
  ["armory", "Armory", "gun", ["guns", "ammo", "accessories"]],
  ["library", "Library", "list", ["library", "disciplines", "drills"]],
  ["stats", "Statistics", "chart", ["stats", "targets"]],
];
/** Section id → label of its sub-navigation entry. */
export const SECTION_LABELS = { home: "Home", sessions: "Log", guns: "Guns", ammo: "Ammo", accessories: "Accessories", library: "Targets", disciplines: "Disciplines", drills: "Drills", stats: "Overview", targets: "Evaluated Targets" };
export const SECTIONS = GROUPS.flatMap((g) => g[3]);
export const groupOf = (section) => GROUPS.find((g) => g[3].includes(section)) || GROUPS[0];
const lastOf = {};          // last section shown per group (kept while the page is open)

/** Sub-navigation of the group of the current section (null for single-section groups). */
export function subNav(app, section) {
  const g = groupOf(section);
  if (g[3].length < 2) return null;
  // same look as the focus switch on Home (m-seg m-subnav); on wide screens it sits centred, level with the title
  return h("nav", { class: "m-seg m-subnav gn-subnav", "aria-label": t(g[1]) },
    g[3].map((id) => h("button", { type: "button", class: "gn-subtab", "aria-pressed": String(id === section), "aria-current": id === section ? "page" : null, onclick: () => app.setTab(id) }, t(SECTION_LABELS[id]))));
}

export function mountHeader(app, root, tabbar) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle gn-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "gn-logofallback m-grad", "aria-hidden": "true" })));
  const ro = h("span", { class: "m-tag gn-ro", hidden: true }, t("Read Only"));
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile and Settings"), title: t("Profile and Settings"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  // header search (shared): hidden until a page binds it to its own filter (Targets, Disciplines, Drills, Bundeswehr)
  const search = headerSearch({ label: t("Search") });
  search.hidden = true;
  app.search = search;
  // primary button (shared): a section with something to add binds it, null hides it
  const add = headerAdd();
  app.headAdd = add;
  const tabs = h("nav", { class: "m-tabs gn-tabs", "aria-label": t("Sections") },
    GROUPS.map(([id, label, ic]) => h("button", { type: "button", class: "m-tab", dataset: { tab: id }, onclick: () => openGroup(app, id) }, icon(ic, { cls: "gn-tabico" }), h("span", {}, t(label)))));
  const bar = h("nav", { class: "m-tabbar gn-tabbar", "aria-label": t("Sections") },
    GROUPS.map(([id, label, ic]) => h("button", { type: "button", class: "m-tabbar-item", dataset: { tab: id }, onclick: () => openGroup(app, id) },
      h("span", { class: "m-tabbar-icon" }, icon(ic, { cls: "" }), h("span", { class: "m-badge gn-tabbadge", hidden: true })), h("span", {}, t(label)))));
  clear(root,
    h("div", { class: "m-brand gn-brand" },
      launcherLogo(logo, { current: "Guns", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "gn-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Guns"), subtitle)),
    h("div", { class: "m-center gn-center" }, tabs),
    h("div", { class: "m-actions" }, ro, search.el, add.el, avatar));
  clear(tabbar, bar);

  function render() {
    const s = store.get();
    const book = s.book;
    const guns = book ? Object.values(book.guns).filter((g) => !g.archived).length : 0;
    const due = book ? Object.keys(book.guns).filter((id) => maintenance(book, id).due).length : 0;
    subtitle.textContent = s.status !== "ready" ? (app.mock ? t("Sample data (demo)") : t("Not connected"))
      : `${tn(guns, "{n} gun", "{n} guns")}${due ? " · " + tn(due, "{n} service due", "{n} services due") : ""}`;
    ro.hidden = s.status !== "ready" || canWrite(s.role);
    const grp = groupOf(s.tab)[0];
    lastOf[grp] = s.tab;
    for (const b of [...tabs.querySelectorAll(".m-tab")]) b.setAttribute("aria-current", String(b.dataset.tab === grp));
    for (const b of [...bar.querySelectorAll(".m-tabbar-item")]) { if (b.dataset.tab === grp) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    tabs.hidden = bar.hidden = s.status !== "ready";
  }
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("tab") || changed.has("status") || changed.has("role")) render(); });
  render();
  return { destroy() { unsub(); } };
}

/** Tab tap: the section last shown in that group (its list again when it is already open). */
function openGroup(app, id) {
  const g = GROUPS.find((x) => x[0] === id);
  const cur = app.store.get().tab;
  app.setTab(g[3].includes(cur) ? cur : lastOf[id] || g[3][0]);
}
