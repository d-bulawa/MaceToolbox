// Profile popover: dark mode and language (shared rows), then the connection (server address, Home
// Assistant address and token; stored only in this browser, never in config.json). First the amount from
// which expenses are orange: it works while typing, no Save button.

import { h } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t, getLang } from "../i18n.js";
import { parseAmount, amountToInput } from "../model/money.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile and Settings"), width: 380,
    content: () => profileMenu({
      tool: "Mace Money", version: VERSION, demo: !!(app.mock || app.demo),
      user: app.user, via: "Home Assistant",
      onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
      settings: h("div", { class: "mn-profile" },
      largeRow(app),
      app.mock ? null : h("div", { class: "m-sep" }),
      app.mock ? null : connectionForm(app),
      app.mock ? null : h("div", { class: "m-sep" }),
      app.mock ? null : paperlessForm(app)),
      notes: [app.mock ? t("Sample mode: invented accounts, nothing is saved.") : null],
    }),
  });
}

function largeRow(app) {
  const lang = getLang();
  const text = () => amountToInput(app.store.get().largeFrom, lang).replace(/[.,]00$/, "");
  const read = () => (input.value.trim() ? parseAmount(input.value, { decimal: lang === "de" ? "," : "." }) : 0);
  const input = h("input", { class: "m-input", type: "text", inputmode: "decimal", value: text(), autocomplete: "off", "aria-describedby": "mn-large-hint",
    oninput: () => { const c = read(); const ok = c != null && c >= 0; input.setAttribute("aria-invalid", String(!ok)); if (ok) app.setLargeFrom(c); },
    onchange: () => { input.value = text(); input.removeAttribute("aria-invalid"); } });
  return h("div", { class: "mn-large" },
    h("label", { class: "m-row" }, h("span", {}, t("Highlight Expenses From (€)")), input),
    h("p", { class: "mn-pnote", id: "mn-large-hint" }, t("Expenses of this amount or more are shown in orange. 0 turns it off.")));
}

export function connectionFields() {
  const defaults = { url: S.get("api-url", ""), haUrl: S.get("ha-url", ""), token: S.get("ha-token", ""), user: S.get("user", "") };
  const mk = (label, value, opts) => { const input = h("input", { class: "m-input", type: opts.type || "text", value, placeholder: opts.placeholder || "", autocomplete: "off", spellcheck: "false" }); return { input, el: h("label", { class: "m-field mn-pfield" }, h("span", { class: "m-label", text: label }), input) }; };
  const url = mk(t("Server Address"), defaults.url, { placeholder: `${location.protocol}//${location.hostname}:8789` });
  const token = mk(t("Home Assistant Token"), defaults.token, { type: "password", placeholder: t("Your own long-lived token") });
  const user = mk(t("Development User"), defaults.user, { placeholder: t("Only with MONEY_AUTH=none") });
  return {
    els: [url.el, token.el, user.el],
    save() { S.set("api-url", url.input.value.trim().replace(/\/+$/, "")); S.set("ha-token", token.input.value.trim()); S.set("user", user.input.value.trim()); },
  };
}

function connectionForm(app) {
  const f = connectionFields();
  const form = h("form", { class: "mn-form" },
    h("div", { class: "m-pop-title", text: t("Connection") }),
    h("p", { class: "mn-pnote", text: t("Your bookings are stored by the Mace Money server in your home network. The token and address stay in this browser only.") }),
    ...f.els,
    h("div", { class: "mn-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save and Connect") })));
  form.addEventListener("submit", (e) => { e.preventDefault(); f.save(); closePopover({ restoreFocus: false }); app.connect(); });
  return form;
}

function paperlessForm(app) {
  const mk = (label, value, opts) => { const input = h("input", { class: "m-input", type: opts.type || "text", value, placeholder: opts.placeholder || "", autocomplete: "off", spellcheck: "false" }); return { input, el: h("label", { class: "m-field mn-pfield" }, h("span", { class: "m-label", text: label }), input) }; };
  const url = mk(t("Paperless Address"), S.get("pl-url", ""), { placeholder: "http://nas:8000" });
  const token = mk(t("Paperless Token"), S.get("pl-token", ""), { type: "password", placeholder: t("API token of your Paperless user") });
  const form = h("form", { class: "mn-form" },
    h("div", { class: "m-pop-title", text: t("Paperless-ngx") }),
    h("p", { class: "mn-pnote", text: t("Optional. Finds the invoice that belongs to a booking. The address and token stay in this browser only; Paperless must allow this dashboard's address (CORS).") }),
    url.el, token.el,
    h("div", { class: "mn-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save") })));
  form.addEventListener("submit", (e) => { e.preventDefault(); S.set("pl-url", url.input.value.trim().replace(/\/+$/, "")); S.set("pl-token", token.input.value.trim()); closePopover({ restoreFocus: false }); app.toast(t("Saved")); app.remount(); });
  return form;
}
