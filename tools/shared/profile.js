// Shared by every tool: the profile menu (avatar button) in one fixed order (Mace Design standard):
//
//   1. Person: avatar, name and how they are signed in (demo: "Dennis" with the sample picture)
//   2. Global settings: Dark Mode, Language (same position in every tool)
//   3. Tool settings: one section titled with the tool name (connection form, tool options)
//   4. Account: Switch Account, Log Out (shared/account.js), then "Delete All Data" for tools that keep data on
//      this device (option wipe; orange text, asks once more right in the menu)
//   5. Footer: short notes (where the data is, last export, demo hints) in small muted text, then tool name + version
//
// profileRows() stays for the two global rows; profileMenu() builds the whole menu. Labels of
// the shared parts are translated here (np-lang), so tools only translate their own sections.

import { h } from "./dom.js";
import { getLang, setLang, setTheme, isDark } from "./prefs.js";
import { currentUser, forgetCredentials, paintAvatar } from "./account.js";

const DE = {
  "Dark Mode": "Dunkelmodus", "Language": "Sprache", "Switch Account": "Konto wechseln", "Log Out": "Abmelden",
  "Delete All Data": "Alle Daten löschen", "Delete Everything": "Alles löschen", "Cancel": "Abbrechen",
  "Settings": "Einstellungen", "Not Signed In": "Nicht angemeldet", "Demo · sample data": "Demo · Beispieldaten",
  "Signed in on this device": "Auf diesem Gerät angemeldet", "Sign-in is off in the demo.": "Anmelden ist in der Demo aus.",
  "Signs you out of every Mace tool in this browser.": "Meldet dich in diesem Browser bei allen Mace-Tools ab.",
};
export const st = (s) => (getLang() === "de" && DE[s]) || s;

const SVG = {
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
export function svgIcon(name, cls = "m-ico") {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", cls);
  s.innerHTML = SVG[name] || "";
  return s;
}

/**
 * profileRows({ darkLabel, langLabel, onTheme(mode), onLang(lang) }) → [darkRow, langRow]
 * onLang runs after the language is stored (tools close the popover and re-render there).
 */
export function profileRows({ darkLabel = st("Dark Mode"), langLabel = st("Language"), onTheme, onLang } = {}) {
  const sw = h("button", { type: "button", class: "m-switch", role: "switch", "aria-checked": String(isDark()), "aria-label": darkLabel,
    onclick: () => { const on = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(on)); setTheme(on ? "dark" : "light"); onTheme?.(on ? "dark" : "light"); } });
  const seg = h("div", { class: "m-seg", role: "group", "aria-label": langLabel },
    ["en", "de"].map((l) => h("button", { type: "button", "aria-pressed": String(getLang() === l), lang: l, text: l.toUpperCase(),
      onclick: () => { if (getLang() === l) return; setLang(l); onLang?.(l); } })));
  return [
    h("div", { class: "m-row" }, h("span", {}, darkLabel), sw),
    h("div", { class: "m-row" }, h("span", {}, langLabel), seg),
  ];
}

/**
 * profileMenu({
 *   tool: "Mace Games", version,             footer line (literal tool title, never translated)
 *   demo,                                     sample user, account actions off
 *   user, via,                                person the tool knows ({name, picture}) and how ("Home Assistant")
 *   onTheme, onLang,                          as profileRows
 *   settings: Node | Node[],                  the tool's own section (null = none)
 *   settingsTitle,                            heading of that section (default: the tool name)
 *   wipe: { text, onConfirm, label, confirm, allowed },   deletes the tool's data on this device; text = the question,
 *                                             label/confirm default to "Delete All Data"/"Delete Everything",
 *                                             allowed() → false keeps the question closed (null = no such entry)
 *   notes: (string | Node)[],                 footer notes above the version (where the data is, last export, demo hints)
 *   onSwitch, onLogout,                       optional overrides; default: forget credentials and reload
 * }) → Node
 */
export function profileMenu({ tool, version, demo = false, user = null, via = "", onTheme, onLang, settings = null, settingsTitle, wipe = null, notes = [], onSwitch, onLogout }) {
  const who = currentUser({ demo, user });
  const avatar = h("span", { class: "m-avatar m-profile-avatar", "aria-hidden": "true" });
  paintAvatar(avatar, who, svgIcon("user", "m-ico"));
  const sub = demo ? st("Demo · sample data") : !who ? st("Not Signed In") : via || st("Signed in on this device");
  const head = h("div", { class: "m-profile-head" }, avatar,
    h("div", { class: "m-profile-who" }, h("span", { class: "m-profile-name" }, who?.name || st("Not Signed In")), who ? h("span", { class: "m-profile-sub" }, sub) : null));

  const sections = [settings].flat(Infinity).filter(Boolean);
  const action = (ic, label, fn, hint) => h("button", { type: "button", class: "m-menu-item m-profile-action", disabled: demo || null,
    title: demo ? st("Sign-in is off in the demo.") : hint || null, onclick: fn }, svgIcon(ic, "m-ico"), h("span", {}, label));
  const logout = () => { (onLogout || defaultLogout)(); };
  const swap = () => { (onSwitch || defaultLogout)(); };

  return h("div", { class: "m-profile" },
    head,
    h("div", { class: "m-sep" }),
    h("div", { class: "m-profile-sec", "data-sec": "global" }, profileRows({ onTheme, onLang })),
    sections.length ? [h("div", { class: "m-sep" }),
      h("div", { class: "m-profile-sec", "data-sec": "tool" }, h("div", { class: "m-pop-title m-profile-title" }, settingsTitle || tool || st("Settings")), sections)] : null,
    h("div", { class: "m-sep" }),
    h("div", { class: "m-profile-sec", "data-sec": "account" },
      action("swap", st("Switch Account"), swap),
      action("logout", st("Log Out"), logout, st("Signs you out of every Mace tool in this browser.")),
      wipe ? wipeAction(wipe) : null),
    h("div", { class: "m-profile-foot" },
      notes.filter(Boolean).map((n) => h("span", {}, n)),
      h("span", { class: "m-profile-ver" }, [tool, version].filter(Boolean).join(" "))));
}

/** "Delete All Data": a menu row in orange; a click opens the question in its place. */
function wipeAction({ text, onConfirm, label = st("Delete All Data"), confirm = st("Delete Everything"), allowed }) {
  const box = h("div", { class: "m-profile-wipe" });
  const row = h("button", { type: "button", class: "m-menu-item m-profile-action", "data-danger": "", onclick: () => {
    if (allowed && !allowed()) return;
    const cancel = h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { box.replaceChildren(row); row.focus(); } }, st("Cancel"));
    box.replaceChildren(h("div", { class: "m-profile-ask", role: "group", "aria-label": label }, h("p", {}, text),
      h("div", { class: "m-profile-askbar" }, cancel, h("button", { type: "button", class: "m-btn", onclick: () => onConfirm() }, confirm))));
    cancel.focus();
    box.scrollIntoView({ block: "nearest" });
  } }, svgIcon("trash", "m-ico"), h("span", {}, label));
  box.append(row);
  return box;
}

function defaultLogout() {
  forgetCredentials();
  location.reload();
}
