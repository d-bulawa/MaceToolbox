// Profile popover: dark mode and language (shared rows), then the connection: backend address (the
// gateway path /home-api by default), the Home Assistant address and token. Both only in this browser (hm-*).

import { h, icon } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t } from "../i18n.js";
import { hasOwnHouse, dropOwnHouse } from "../data/store.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile and Settings"), width: 360,
    content: () => profileMenu({
      tool: "Mace Home", version: VERSION, demo: !!(app.mock || app.demo),
      onTheme: () => app.recolor(),
      onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
      settings: h("div", { class: "hm-profile" },
      /^https?:\/\//.test(app.haUrl) ? [h("a", { class: "m-row hm-plink", href: app.haUrl }, h("span", {}, t("Open Home Assistant")), icon("house", { cls: "hm-ico hm-ico-sm" })), h("div", { class: "m-sep" })] : null,
      app.mock ? null : connectionForm(app)),
      // the demo: a saved house (own file or changed sample) is kept in this browser until one goes back
      wipe: app.mock && hasOwnHouse() ? { label: t("Back to the Sample House"), confirm: t("Remove My House"), text: t("Removes the house saved in this browser and shows the sample house again. Keep a copy of your house file."),
        onConfirm: () => { closePopover({ restoreFocus: false }); dropOwnHouse(); app.connect(); } } : null,
      notes: [app.mock ? t("Demo: a sample house with sample devices. Saved changes stay in this browser only.") : null],
    }),
  });
}

function connectionForm(app) {
  const inp = (value, attrs) => h("input", { class: "m-input", value: value || "", autocomplete: "off", spellcheck: "false", ...attrs });
  const field = (label, input) => h("label", { class: "m-field hm-pfield" }, h("span", { class: "m-label" }, label), input);
  const api = inp(S.get("api") || app.config.homeApi || "/home-api", { type: "text", placeholder: "/home-api" });
  const haUrl = inp(S.get("ha-url") || app.config.haUrl || "", { type: "url", placeholder: "https://homeassistant.example.ts.net" });
  const token = inp(S.get("token"), { type: "password", placeholder: t("Long-lived access token") });
  const form = h("form", { class: "hm-form" },
    h("div", { class: "m-pop-title" }, t("Connection")),
    field(t("Floor Plan Backend"), api),
    field(t("Home Assistant Address"), haUrl),
    field(t("Home Assistant Token"), token),
    h("p", { class: "hm-pnote" }, t("Create the token in Home Assistant under your profile › Security › Long-lived access tokens. Best use an own Home Assistant user without admin rights for this tool. Stored only in this browser.")),
    h("div", { class: "hm-endrow" }, h("button", { type: "submit", class: "m-btn" }, t("Save and Connect"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    S.set("api", api.value.trim().replace(/\/+$/, ""));
    S.set("token", token.value.trim());
    S.set("ha-url", haUrl.value.trim().replace(/\/+$/, ""));
    closePopover({ restoreFocus: false });
    app.connect();
  });
  return form;
}
