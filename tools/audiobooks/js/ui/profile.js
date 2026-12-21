// Profile popover: dark mode and language (shared rows), kids mode, library choice, the address for
// the phone apps and the Audiobookshelf connection.

import { h, icon, seg, switchRow } from "./dom.js";
import { openPopover, closePopover, toast } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import { t } from "../i18n.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile: Settings and Connection"), width: 360,
    content: () => profileMenu({
      tool: "Mace Audiobooks", version: VERSION, demo: app.mock,
      user: app.store.get().user?.name ? { name: app.store.get().user.name } : null, via: "Audiobookshelf",
      onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
      settings: h("div", { class: "ab-profile" },
        kidsRows(app),
        libraryRow(app),
        h("div", { class: "m-sep" }),
        appsRows(app),
        app.mock ? null : h("div", { class: "m-sep" }),
        app.mock ? null : connectionForm(app)),
      notes: [app.mock ? t("Demo: sample library, silent player.") : t("Address and key are stored only in this browser.")],
    }),
  });
}

function kidsRows(app) {
  const s = app.store.get();
  return h("div", {},
    h("div", { class: "m-pop-title", text: t("Kids Mode") }),
    switchRow(t("Show Only Kids' Audiobooks"), s.kids, (on) => app.setKids(on)),
    h("p", { class: "ab-note", text: t("For a child's tablet: this browser shows only books tagged “{tag}”. For a real limit, give the child its own Audiobookshelf user with tag access.", { tag: app.kidsTag() }) }));
}

function libraryRow(app) {
  const libs = app.store.get().libraries;
  if (libs.length < 2) return null;
  return h("div", {},
    h("div", { class: "m-sep" }),
    h("div", { class: "m-row ab-prow" }, h("span", { text: t("Library") }),
      seg(libs.map((l) => [l.id, l.name]), app.store.get().libraryId, (v) => app.setLibrary(v), t("Library"))));
}

function appsRows(app) {
  const addr = app.mock ? "http://nas.local:3080/audiobookshelf" : app.client?.base || "";
  const input = h("input", { class: "m-input ab-copyinput", value: addr, readonly: true, "aria-label": t("Server Address for the Apps"), onfocus: (e) => e.target.select() });
  return h("div", {},
    h("div", { class: "m-pop-title", text: t("Phone Apps") }),
    h("p", { class: "ab-note", text: t("The Audiobookshelf apps for iPhone and Android use the same server and user. Progress syncs both ways, so you can start here and continue on the phone.") }),
    h("div", { class: "ab-copyrow" }, input, h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(addr); ok = true; } catch { input.focus(); input.select(); }
      toast(ok ? t("Copied.") : t("Select the address and copy it."));
    } }, t("Copy"))));
}

function connectionForm(app) {
  const c = app.conn;
  const field = (label, input) => h("label", { class: "m-field ab-pfield" }, h("span", { class: "m-label", text: label }), input);
  const inp = (value, attrs) => h("input", { class: "m-input", value: value || "", autocomplete: "off", spellcheck: "false", ...attrs });
  const url = inp(c.url, { type: "text", placeholder: "../../audiobookshelf" });
  const key = inp(c.key, { type: "password", placeholder: t("API key from Settings › API Keys") });
  const user = inp(c.user, { type: "text" });
  const pass = inp(c.pass, { type: "password" });
  let auth = c.auth === "password" ? "password" : "key";
  const keyBox = h("div", { class: "ab-pfields" }, field(t("API Key"), key));
  const pwBox = h("div", { class: "ab-pfields" }, field(t("User"), user), field(t("Password"), pass));
  const sync = () => { keyBox.hidden = auth !== "key"; pwBox.hidden = auth !== "password"; };
  const status = app.store.get().conn.status;
  const form = h("form", { class: "ab-connform" },
    h("div", { class: "m-pop-title", text: t("Connection") }),
    status === "online" ? h("p", { class: "ab-note", text: t("Connected as {name}.", { name: app.store.get().user?.name || "–" }) }) : null,
    field(t("Audiobookshelf Address"), url),
    h("p", { class: "ab-note", text: t("Through the gateway: ../../audiobookshelf (same origin, no CORS setup needed).") }),
    h("div", { class: "m-row ab-prow" }, h("span", { text: t("Sign In With") }),
      seg([["key", t("API Key")], ["password", t("Password")]], auth, (v) => { auth = v; sync(); }, t("Sign In With"))),
    keyBox, pwBox,
    h("p", { class: "ab-note", text: t("Stored only in this browser.") }),
    h("div", { class: "ab-endrow" }, h("button", { type: "submit", class: "m-btn" }, icon("check"), t("Save and Connect"))));
  sync();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    closePopover({ restoreFocus: false });
    app.saveConnection({ url: url.value.trim().replace(/\/+$/, ""), auth, key: key.value.trim(), user: user.value.trim(), pass: pass.value });
  });
  return form;
}
