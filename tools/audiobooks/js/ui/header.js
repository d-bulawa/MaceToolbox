// Page header: brand (logo → tool overview, "Mace Audiobooks", subtitle), the Library/Import tabs
// and the avatar with the profile popover.

import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { openProfile } from "./profile.js";
import { t, tn } from "../i18n.js";

const initials = (name) => (name || "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle ab-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "ab-logofallback m-grad", "aria-hidden": "true" })));
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => openProfile(app, avatar) });
  const tabs = h("nav", { class: "m-tabs ab-tabs", "aria-label": t("Sections") });

  clear(root,
    h("div", { class: "m-brand ab-brand" },
      launcherLogo(logo, { current: "Audiobooks", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "ab-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Audiobooks"), subtitle)),
    h("div", { class: "m-center ab-center" }, tabs),
    h("div", { class: "m-actions" }, avatar));

  function renderTabs() {
    const s = store.get();
    const cur = s.route.name === "import" ? "import" : "library";
    const list = [["library", t("Library"), "#/"]];
    if (app.canImport()) list.push(["import", t("Import"), "#/import"]);
    clear(tabs, list.map(([id, label, hash]) => h("button", {
      type: "button", class: "m-tab", "aria-current": String(cur === id), onclick: () => app.go(hash),
    }, label)));
    tabs.hidden = list.length < 2;
  }
  function renderSubtitle() {
    const s = store.get();
    const st = s.conn.status;
    const n = app.visibleBooks().length;
    let text;
    if (s.loading) text = t("Loading Library…");
    else if (st === "online") text = `${app.mock ? t("Sample library (demo)") : "Audiobookshelf"} · ${tn(n, "{n} Audiobook", "{n} Audiobooks")}${s.kids ? ` · ${t("Kids Mode")}` : ""}`;
    else if (st === "connecting") text = t("Connecting to Audiobookshelf…");
    else if (st === "unconfigured") text = t("Audiobookshelf Is Not Set Up");
    else if (st === "offline") text = t("Offline");
    else text = t("Not Connected");
    subtitle.textContent = text;
  }
  function renderAvatar() {
    const u = store.get().user;
    const ini = app.mock ? "" : initials(u?.name);
    clear(avatar, ini || icon("user", { cls: "" }));
    const label = t("Profile: Settings and Connection");
    avatar.setAttribute("aria-label", u?.name && !app.mock ? `${label} (${u.name})` : label);
  }

  const unsub = store.subscribe((changed) => {
    if (changed.has("route") || changed.has("user") || changed.has("kids")) renderTabs();
    if (changed.has("conn") || changed.has("loading") || changed.has("books") || changed.has("kids")) renderSubtitle();
    if (changed.has("user")) renderAvatar();
  });
  renderTabs(); renderSubtitle(); renderAvatar();
  return { destroy: unsub, openProfile: () => openProfile(app, avatar) };
}
