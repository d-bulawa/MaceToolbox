// Page header: brand (logo, "Mace Library", subtitle), the Comics/Ebooks tabs in the center,
// the link back to the dashboard and the avatar with the profile popover.

import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { filterSeries, emptyFilters } from "../logic/catalog.js";
import { batcaveSearchUrl } from "../logic/covers.js";
import { openProfile } from "./profile.js";
import { t, tn, num } from "../i18n.js";


export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle lb-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "lb-logofallback m-grad", "aria-hidden": "true" })));
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => openProfile(app, avatar) });
  const tabs = h("nav", { class: "m-tabs lb-tabs", "aria-label": t("Sections") });
  // header search (shared): filters the current tab live and previews series, the current tab first;
  // above them a link that runs the same query on BatCave (cover reference, new tab)
  const TABS = [["comics", "Comics"], ["ebooks", "Ebooks"]];
  const curView = () => store.get().views[store.get().tab];
  const search = headerSearch({
    label: t("Search"), placeholder: t("Search Title, Publisher, Genre"), clearLabel: t("Clear Search"), max: 9,
    onQuery: (q) => { const s = store.get(); if (s.route.name !== "library") location.hash = "#/"; app.setView(s.tab, { ...curView(), filters: { ...curView().filters, q } }); },
    results: (q) => {
      const s = store.get();
      const hits = filterSeries(s.series, { ...emptyFilters(), q });
      const order = [...TABS].sort(([a], [b]) => (a === s.tab ? -1 : b === s.tab ? 1 : 0));
      const covers = { label: t("Cover Reference"), items: [{ title: t("Search BatCave for “{q}”", { q }), sub: t("Opens in a new tab"),
        icon: icon("external", { cls: "" }), onSelect: () => window.open(batcaveSearchUrl(q), "_blank", "noopener,noreferrer") }] };
      return [covers, ...order.map(([id, label]) => ({ label: t(label), items: hits.filter((x) => x.tab === id).slice(0, 6).map((x) => ({
        title: x.title, sub: tn(x.booksCount, "{n} book", "{n} books"), icon: icon(id === "ebooks" ? "book" : "comic", { cls: "" }),
        onSelect: () => { search.close(); app.openSeries(x.id); } })) }))];
    },
  });

  clear(root,
    h("div", { class: "m-brand lb-brand" },
      launcherLogo(logo, { current: "Library", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "lb-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Library"), subtitle)),
    h("div", { class: "m-center lb-center" }, tabs),
    h("div", { class: "m-actions" },
      search.el,
      avatar));

  function renderTabs() {
    const s = store.get();
    search.setValue(s.views[s.tab]?.filters?.q || "");
    const count = (tab) => s.series.filter((x) => x.tab === tab).length;
    clear(tabs, [["comics", "Comics"], ["ebooks", "Ebooks"]].map(([id, label]) => h("button", {
      type: "button", class: "m-tab", "aria-current": String(s.tab === id && s.route.name !== "read"),
      onclick: () => app.setTab(id),
    }, icon(id === "ebooks" ? "book" : "comic", { cls: "" }), t(label), s.series.length ? h("span", { class: "lb-tabcount", text: num(count(id)) }) : null)));
  }
  function renderSubtitle() {
    const s = store.get();
    const st = s.conn.status;
    let text;
    if (s.loading) text = s.loading.total ? t("Loading {done} of {total} series…", { done: num(s.loading.done), total: num(s.loading.total) }) : t("Loading Library…");
    else if (app.mock && st === "online") text = `${t("Sample library (demo)")} · ${tn(s.series.length, "{n} series", "{n} series")}`;
    else if (st === "online") text = `Komga · ${tn(s.series.length, "{n} series", "{n} series")}`;
    else if (st === "connecting") text = t("Connecting to Komga…");
    else if (st === "unconfigured") text = t("Komga Is Not Set Up");
    else if (st === "offline") text = t("Offline");
    else text = t("Not Connected");
    subtitle.textContent = text;
  }
  function renderAvatar() {
    const u = store.get().user;
    paintAvatar(avatar, currentUser({ demo: app.mock, user: u?.name ? { name: u.name } : null }), icon("user", { cls: "" }));
    const label = t("Profile: Settings and Connection");
    avatar.setAttribute("aria-label", u?.name && !app.mock ? `${label} (${u.name})` : label);
  }

  const unsub = store.subscribe((changed) => {
    if (changed.has("series") || changed.has("tab") || changed.has("route")) renderTabs();
    if (changed.has("conn") || changed.has("loading") || changed.has("series")) renderSubtitle();
    if (changed.has("user")) renderAvatar();
  });
  renderTabs(); renderSubtitle(); renderAvatar();
  return { destroy: unsub, openProfile: () => openProfile(app, avatar) };
}
