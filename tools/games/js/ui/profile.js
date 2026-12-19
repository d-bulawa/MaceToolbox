// Profile popover: dark mode and language (shared rows), then the connection to games-api (address and the
// user's Home Assistant token, stored only in this browser), the sync state with "Sync Now", and the version.

import { h, clear, icon } from "./dom.js";
import { openPopover, closePopover, toast } from "./popover.js";
import { profileRows } from "../../../shared/profile.js";
import * as S from "../settings.js";
import { t, ago } from "../i18n.js";
import { VERSION } from "../version.js";

const SOURCE_LABEL = { steam: "Steam", psn: "PlayStation", igdb: "IGDB", heroic_file: "Heroic (Epic, GOG, Amazon)" };

export function openProfile(app, anchor) {
  openPopover({
    id: "profile", anchor, label: t("Profile: Settings and Connection"), width: 380,
    content: () => h("div", { class: "gm-profile" },
      profileRows({ darkLabel: t("Dark Mode"), langLabel: t("Language"), onLang: () => { closePopover({ restoreFocus: false }); app.remount(); } }),
      h("div", { class: "m-sep" }),
      syncBlock(app),
      app.mock ? h("p", { class: "gm-pnote", text: t("Demo: all games, hours and free offers are sample data.") }) : connectionForm(app),
      h("p", { class: "gm-version", text: `Mace Games ${VERSION}` })),
  });
}

function syncBlock(app) {
  const box = h("div", { class: "gm-sync" }, h("div", { class: "m-pop-title", text: t("Library Sync") }), h("p", { class: "gm-pnote", text: t("Loading…") }));
  const draw = (st) => {
    const line = (label, job) => {
      const j = st?.[job];
      if (!j) return null;
      const last = j.last;
      const state = j.running ? t("running…") : !last ? t("not yet") : last.status === "ok" ? t("OK, {time}", { time: ago(last.updated) })
        : last.status === "partial" ? t("partly, {time}", { time: ago(last.updated) }) : t("failed, {time}", { time: ago(last.updated) });
      return h("div", { class: "m-row gm-syncrow" }, h("span", { text: label }), h("span", { class: "gm-syncstate", dataset: { state: j.running ? "running" : last?.status || "none" }, text: state }));
    };
    const missing = Object.entries(st?.sources || {}).filter(([k, v]) => SOURCE_LABEL[k] && !v).map(([k]) => SOURCE_LABEL[k]);
    const err = st?.sync?.last?.error || st?.sync?.last?.psn_error;
    const btn = h("button", { type: "button", class: "m-btn", dataset: { variant: "ghost" }, disabled: st?.sync?.running || null,
      onclick: async () => {
        btn.disabled = true;
        try { await app.transport.sync("sync"); toast(t("Sync started. New data appears in a few minutes.")); }
        catch (e) { toast(e.kind === "running" ? t("A sync is already running.") : t("Sync could not be started: {msg}", { msg: e.message }), { error: e.kind !== "running" }); }
        setTimeout(load, 1500);
      } }, icon("refresh", { cls: "" }), t("Sync Now"));
    clear(box,
      h("div", { class: "m-pop-title", text: t("Library Sync") }),
      line(t("Libraries"), "sync"), line(t("Free Games"), "free"),
      err ? h("p", { class: "gm-pnote gm-perr", text: err }) : null,
      missing.length ? h("p", { class: "gm-pnote", text: t("Not configured on the server: {list}", { list: missing.join(", ") }) }) : null,
      h("div", { class: "gm-endrow" }, btn));
  };
  const load = () => app.transport.status().then(draw, (e) => clear(box, h("div", { class: "m-pop-title", text: t("Library Sync") }), h("p", { class: "gm-pnote", text: errorText(e) })));
  load();
  return box;
}

export function errorText(e) {
  const k = e?.kind;
  if (k === "unconfigured") return t("No server address set.");
  if (k === "insecure") return t("This page is https, the server address is http: the browser blocks that.");
  if (k === "offline") return t("games-api is not reachable.");
  if (k === "auth") return e.code === "no-token" ? t("Enter your Home Assistant token below.") : t("Sign-in failed: {msg}", { msg: e.message });
  return e?.message || t("Unknown error");
}

function connectionForm(app) {
  const inp = (value, attrs) => h("input", { class: "m-input", value: value || "", autocomplete: "off", spellcheck: "false", ...attrs });
  const url = inp(S.get("server") || app.config.serverUrl || "/games-api", { type: "text", placeholder: "/games-api" });
  const token = inp(S.get("token") || "", { type: "password", placeholder: t("Long-lived access token"), "aria-label": t("Home Assistant Token") });
  const form = h("form", { class: "gm-form" },
    h("div", { class: "m-pop-title", text: t("Connection") }),
    h("label", { class: "m-field gm-pfield" }, h("span", { class: "m-label", text: t("Server Address") }), url),
    h("label", { class: "m-field gm-pfield" }, h("span", { class: "m-label", text: t("Home Assistant Token") }), token),
    h("p", { class: "gm-pnote", text: t("Stored only in this browser. Create the token in Home Assistant under Profile, Security.") }),
    h("div", { class: "gm-endrow" }, h("button", { type: "submit", class: "m-btn", text: t("Save and Connect") })));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    S.set("server", url.value.trim().replace(/\/+$/, ""));
    S.set("token", token.value.trim());
    closePopover({ restoreFocus: false });
    app.reconnect();
  });
  return form;
}
