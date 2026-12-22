// Profile popover: dark mode and language (shared rows), the connection (server addresses and the user's own Home
// Assistant token; stored only in this browser, never in config.json) and removing the copy on this device.
import { h, icon } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t } from "../i18n.js";
import { VERSION } from "../version.js";

export function connectionFields() {
  const mk = (label, value, opts) => { const input = h("input", { class: "m-input", type: opts.type || "text", value, placeholder: opts.placeholder || "", autocomplete: "off", spellcheck: "false" }); return { input, el: h("label", { class: "m-field mi-pfield" }, h("span", { class: "m-label", text: label }), input) }; };
  const https = location.protocol === "https:";
  const url = mk(t("Server Address"), S.get("api-url", ""), { placeholder: https ? "/military-api" : `http://${location.hostname}:8793` });
  const token = mk(t("Home Assistant Token"), S.get("ha-token", ""), { type: "password", placeholder: t("Your own long-lived token") });
  const home = mk(t("Mace Home Server"), S.get("home-url", ""), { placeholder: https ? "/home-api" : `http://${location.hostname}:8792` });
  return {
    els: [url.el, token.el, home.el],
    save() { S.set("api-url", url.input.value.trim().replace(/\/+$/, "")); S.set("ha-token", token.input.value.trim()); S.set("home-url", home.input.value.trim().replace(/\/+$/, "")); },
  };
}

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile and Settings"), width: 380,
    content: () => {
      const f = connectionFields();
      const form = h("form", { class: "mi-form" },
        h("div", { class: "m-pop-title", text: t("Connection") }),
        h("p", { class: "mi-pnote", text: t("Your kit is stored by the Mace Military server in your home network and kept on this device for use without a connection. The token and addresses stay in this browser only.") }),
        ...f.els,
        h("div", { class: "mi-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save and Connect") })));
      form.addEventListener("submit", (e) => { e.preventDefault(); f.save(); closePopover({ restoreFocus: false }); app.reconnect(); });
      return profileMenu({
        tool: "Mace Military", version: VERSION, demo: app.mock,
        user: app.user ? { name: app.user } : null, via: "Home Assistant",
        onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
        settings: [
          h("button", { type: "button", class: "m-menu-item m-profile-action", onclick: () => { closePopover({ restoreFocus: false }); app.go("equipment/import"); } }, icon("import", { cls: "m-ico" }), h("span", {}, t("Import BAN"))),
          app.mock ? null : h("div", { class: "mi-profile" }, form),
        ],
        wipe: app.mock ? null : {
          label: t("Remove Data From This Device"), confirm: t("Remove"),
          text: t("Remove the copy on this device? The data on the server stays."),
          allowed: () => { if (!app.repo.state.pending) return true; app.toast(t("Changes still wait for the sync. Sync first."), { error: true }); return false; },
          onConfirm: async () => { closePopover({ restoreFocus: false }); await app.wipeDevice(); },
        },
        notes: [app.mock ? t("Sample mode: invented data, nothing is saved.") : null],
      });
    },
  });
}
