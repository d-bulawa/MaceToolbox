// Page header: brand ("Mace PDF", subtitle with file name and page count), the section
// tabs (in the header on wide screens, in their own row on phones) and the actions:
// download, back to the dashboard, profile.

import { h, icon, btn, clear } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { openProfile } from "./profile.js";
import { t, tn } from "../i18n.js";

export const TABS = [["files", "Files", "file"], ["pages", "Pages", "pages"], ["edit", "Edit", "edit"], ["backend", "Convert & Sign", "convert"]];

export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle pe-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "pe-logofallback m-grad", "aria-hidden": "true" })));
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": t("Profile: Settings and Backend"), title: t("Profile: Settings and Backend"), onclick: () => openProfile(app, avatar) }, icon("user", { cls: "" }));
  paintAvatar(avatar, currentUser({ demo: !!(app.mock || app.demo), user: app.user?.name ? app.user : typeof app.user === "string" ? { name: app.user } : null }), icon("user", { cls: "" }));
  const download = btn(t("Download PDF"), () => app.download(), { iconName: "download", cls: "pe-dl" });

  const tabs = h("nav", { class: "m-tabs pe-tabs", "aria-label": t("Sections") },
    TABS.map(([id, label, ic]) => h("button", { type: "button", class: "m-tab", dataset: { tab: id }, "aria-current": String(store.get().tab === id), onclick: () => app.setTab(id) },
      icon(ic, { cls: "pe-tabico" }), h("span", {}, t(label)))));

  clear(root,
    h("div", { class: "m-brand pe-brand" },
      launcherLogo(logo, { current: "PDF Editor", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "pe-brandtext" }, h("h1", { class: "m-title" }, h("b", { text: "Mace" }), " PDF"), subtitle)),
    h("div", { class: "m-center pe-center" }, tabs),
    h("div", { class: "m-actions" }, download,
      avatar));

  function render() {
    const s = store.get();
    const n = s.doc.pages.length;
    subtitle.textContent = n ? `${app.fileName()} · ${tn(n, "{n} page", "{n} pages")}` : app.mock ? t("Sample data (demo)") : t("Files stay on this device");
    download.disabled = !n || !!s.busy;
    tabs.querySelectorAll(".m-tab").forEach((b) => b.setAttribute("aria-current", String(b.dataset.tab === s.tab)));
  }
  const unsub = store.subscribe((changed) => { if (changed.has("doc") || changed.has("tab") || changed.has("busy")) render(); });
  render();
  return { destroy() { unsub(); } };
}
