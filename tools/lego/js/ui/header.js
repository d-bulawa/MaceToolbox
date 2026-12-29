// Page header: brand, the three views as tabs (all sets, favorites, built), search by text, "Add Set" and the avatar.
// From a set, a booklet or "Add Set" the tab of the list one came from leads back to the same place in it.
// Unlike the other tools the tabs keep their icons on phones: the child finds them by picture.
import { h, icon, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { headerSearch } from "../../../shared/search.js";
import { headerAdd } from "../../../shared/header.js";
import { openProfile } from "./profile.js";
import { t, tn } from "../i18n.js";

export const VIEWS = [["all", "My Sets", "bricks"], ["fav", "Favorites", "heart"], ["built", "Built", "star"]];

export function mountHeader(app, root) {
  const subtitle = h("div", { class: "m-subtitle lg-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "lg-logofallback m-grad", "aria-hidden": "true" })));
  const label = t("Profile: Settings and Connections");
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": label, title: label, onclick: () => openProfile(app, avatar) }, icon("user", ""));
  paintAvatar(avatar, currentUser({ demo: app.demo }), icon("user", ""));
  app.search = headerSearch({ label: t("Search Sets") });
  app.search.hidden = true;
  app.headAdd = headerAdd();
  app.headAdd.bind(null);
  const tabs = h("nav", { class: "m-tabs lg-tabs", "aria-label": t("Views") }, VIEWS.map(([v, text, ic]) =>
    h("button", { type: "button", class: "m-tab", dataset: { v }, "aria-label": t(text), title: t(text), onclick: () => (VIEWS.some(([x]) => x === app.state.get().view) ? app.go({ view: v }) : app.up({ view: v })) }, icon(ic, ""), h("span", {}, t(text)))));
  clear(root,
    h("div", { class: "m-brand" },
      launcherLogo(logo, { current: "Lego", dashboardUrl: app.config.dashboardUrl }),
      h("div", {}, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " Lego"), subtitle)),
    h("div", { class: "m-center" }, tabs),
    h("div", { class: "m-actions" }, app.search.el, app.headAdd.el, avatar));

  function render() {
    const s = app.repo.state, cur = app.state.get();
    const sync = app.mock ? t("Sample data (demo)") : { syncing: t("Syncing…"), offline: t("Offline"), auth: t("Not signed in"), error: t("Sync failed") }[s.sync] || "";
    subtitle.textContent = [tn(app.sets().length, "{n} set", "{n} sets"), sync].filter(Boolean).join(" · ");
    subtitle.dataset.state = s.sync;
    tabs.querySelectorAll(".m-tab").forEach((b) => b.setAttribute("aria-current", String(b.dataset.v === cur.view)));
  }
  render();
  return { render };
}
