// Profile popover: dark mode and language (shared rows), then the connection (server address and the user's
// own Home Assistant token; stored only in this browser, never in config.json).
import { h } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t } from "../i18n.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile and Settings"), width: 380,
    content: () => profileMenu({
      tool: "Mace Guns", version: VERSION, demo: !!(app.mock || app.demo),
      user: app.user, via: app.user?.role === "read" ? `Home Assistant · ${t("Read Only")}` : "Home Assistant",
      onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
      settings: h("div", { class: "gn-profile" },
      app.mock ? null : connectionForm(app)),
      notes: [app.mock ? t("Sample mode: invented data, nothing is saved.") : null],
    }),
  });
}

export function connectionFields() {
  const mk = (label, value, opts) => { const input = h("input", { class: "m-input", type: opts.type || "text", value, placeholder: opts.placeholder || "", autocomplete: "off", spellcheck: "false" }); return { input, el: h("label", { class: "m-field gn-pfield" }, h("span", { class: "m-label", text: label }), input) }; };
  const url = mk(t("Server Address"), S.get("api-url", ""), { placeholder: location.protocol === "https:" ? "/guns-api" : `http://${location.hostname}:8791` });
  const token = mk(t("Home Assistant Token"), S.get("ha-token", ""), { type: "password", placeholder: t("Your own long-lived token") });
  const user = mk(t("Development User"), S.get("user", ""), { placeholder: t("Only with GUNS_AUTH=none") });
  return {
    els: [url.el, token.el, user.el],
    save() { S.set("api-url", url.input.value.trim().replace(/\/+$/, "")); S.set("ha-token", token.input.value.trim()); S.set("user", user.input.value.trim()); },
  };
}

function connectionForm(app) {
  const f = connectionFields();
  const form = h("form", { class: "gn-form" },
    h("div", { class: "m-pop-title", text: t("Connection") }),
    h("p", { class: "gn-pnote", text: t("Your data is stored by the Mace Guns server in your home network. The token and address stay in this browser only.") }),
    ...f.els,
    h("div", { class: "gn-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save and Connect") })));
  form.addEventListener("submit", (e) => { e.preventDefault(); f.save(); closePopover({ restoreFocus: false }); app.connect(); });
  return form;
}
