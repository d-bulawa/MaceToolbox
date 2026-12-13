// Profile popover: dark mode and language (shared rows), the connection (server addresses and the user's own Home
// Assistant token; stored only in this browser, never in config.json) and removing the copy on this device.
import { h, btn } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { profileRows } from "../../../shared/profile.js";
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
      let armed = false;
      const wipe = btn(t("Remove Data From This Device"), async () => {
        if (app.repo.state.pending) { app.toast(t("Changes still wait for the sync. Sync first."), { error: true }); return; }
        if (!armed) { armed = true; wipe.querySelector("span").textContent = t("Remove? Tap Again"); setTimeout(() => { armed = false; wipe.querySelector("span").textContent = t("Remove Data From This Device"); }, 4000); return; }
        await app.wipeDevice();
        closePopover({ restoreFocus: false });
      }, { variant: "ghost", cls: "mi-small" });
      const f = connectionFields();
      const form = h("form", { class: "mi-form" },
        h("div", { class: "m-pop-title", text: t("Connection") }),
        h("p", { class: "mi-pnote", text: t("Your kit is stored by the Mace Military server in your home network and kept on this device for use without a connection. The token and addresses stay in this browser only.") }),
        ...f.els,
        h("div", { class: "mi-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save and Connect") })));
      form.addEventListener("submit", (e) => { e.preventDefault(); f.save(); closePopover({ restoreFocus: false }); app.reconnect(); });
      return h("div", { class: "mi-profile" },
        app.user ? h("p", { class: "mi-pnote" }, t("Signed in as {name}", { name: app.user })) : null,
        profileRows({ darkLabel: t("Dark Mode"), langLabel: t("Language"), onLang: () => { closePopover({ restoreFocus: false }); app.remount(); } }),
        h("div", { class: "m-sep" }),
        app.mock ? h("p", { class: "mi-pnote", text: t("Sample mode: invented data, nothing is saved.") }) : form,
        app.mock ? null : h("div", { class: "mi-endrow" }, wipe),
        h("p", { class: "mi-version", text: `Mace Military ${VERSION}` }));
    },
  });
}
