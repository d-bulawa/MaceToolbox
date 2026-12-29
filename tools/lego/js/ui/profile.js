// Profile menu: the switch for grown-ups (remove sets, change the tags, booklets from a file, cut pages) and the
// connection to lego-api.
import { h, icon } from "./dom.js";
import { openPopover, closePopover, toast } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t } from "../i18n.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  const st = app.repo.state;
  openPopover({
    id: "profile", anchor, label: t("Profile: Settings and Connections"), width: 360,
    content: () => profileMenu({
      tool: "Mace Lego", version: VERSION, demo: app.demo,
      onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
      settings: [grownRow(app), app.server ? connection(app) : null],
      wipe: app.mock ? null : { text: t("Deletes the collection, the reading progress and the saved booklets on this device."), onConfirm: () => app.wipe() },
      notes: [app.mock ? t("Demo: all values are sample data.") : st.sync === "unconfigured" ? t("The collection is stored only on this device.") : null,
        t("Not a LEGO product. Pictures and instructions come from LEGO; the set list from Rebrickable.")],
    }),
  });
}

function grownRow(app) {
  const sw = h("button", { type: "button", class: "m-switch", role: "switch", "aria-checked": String(app.grown), "aria-label": t("Grown-Up Mode"),
    onclick: () => { app.setGrown(!app.grown); sw.setAttribute("aria-checked", String(app.grown)); } });
  return h("div", {}, h("div", { class: "m-row" }, h("span", {}, t("Grown-Up Mode")), sw), h("p", { class: "m-hint lg-hint" }, t("Shows choosing booklets, tags, removing and cutting double pages.")));
}

function connection(app) {
  const url = h("input", { class: "m-input", value: S.get("server") || app.config.serverUrl || "/lego-api", placeholder: "/lego-api", autocomplete: "off", spellcheck: "false" });
  const token = h("input", { class: "m-input", type: "password", value: S.get("token") || "", autocomplete: "off", placeholder: t("Long-lived access token") });
  const field = (label, input) => h("label", { class: "m-field" }, h("span", { class: "m-label" }, label), input);
  const form = h("form", { class: "lg-form" }, field(t("Server Address"), url), field(t("Home Assistant Token"), token),
    h("p", { class: "m-hint lg-hint" }, t("Stored only in this browser.")),
    h("div", { class: "lg-endrow" }, h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { app.repo.sync(); closePopover(); } }, icon("sync", ""), t("Sync Now")), h("button", { type: "submit", class: "m-btn" }, t("Save and Connect"))));
  form.addEventListener("submit", (e) => { e.preventDefault(); S.set("server", url.value.trim().replace(/\/+$/, "")); S.set("token", token.value.trim()); closePopover({ restoreFocus: false }); toast(t("Connecting…")); app.reconnect(); });
  return form;
}
