// Search row with one Filter button (Dennis, 2026-12-13: the filter and group controls took the whole phone
// screen). The button carries the number of active filters and opens a sheet with all options; active
// filters show as small chips under the search that clear with one tap.
//   searchBar({ search, count, open })          → the row: search field + Filter button
//   activeChips([[label, onClear], …])           → chip row or null
//   openFilters({ title, build, onReset })       → sheet; build() returns option(label, control) nodes, rebuilt on Reset
import { h, icon, btn, clear } from "./dom.js";
import { openSheet, closeSheet } from "./sheet.js";
import { t } from "../i18n.js";

export function searchBar({ search, count = 0, open }) {
  const label = count ? t("Filter ({n} active)", { n: count }) : t("Filter");
  return h("div", { class: "mi-searchbar" }, search,
    h("button", { type: "button", class: "m-btn mi-filterbtn", "data-variant": "ghost", "aria-label": label, title: label, "data-active": count ? "true" : null, onclick: open },
      icon("filter", { cls: "" }), h("span", { class: "mi-filtertext" }, t("Filter")),
      count ? h("span", { class: "m-badge", "aria-hidden": "true" }, String(count)) : null));
}

export function activeChips(list) {
  const on = list.filter(Boolean);
  if (!on.length) return null;
  return h("div", { class: "mi-fchips" }, on.map(([label, onClear]) =>
    h("button", { type: "button", class: "m-chip", "aria-pressed": "true", "aria-label": t("Remove filter {name}", { name: label }), onclick: onClear },
      h("span", {}, label), icon("close", { cls: "" }))));
}

/** A labelled option (a div, not a label: a label would pass taps on its text to the first segment button). */
export function option(label, control) {
  return h("div", { class: "m-field mi-field", role: "group", "aria-label": label }, h("span", { class: "m-label" }, label), control);
}

export function openFilters({ title, build, onReset }) {
  const box = h("div", { class: "mi-form mi-filtersheet" });
  const draw = () => clear(box, ...build());
  draw();
  openSheet({
    title,
    body: () => h("div", {}, box, h("div", { class: "mi-endrow" },
      btn(t("Reset"), () => { onReset(); draw(); }, { variant: "ghost" }),
      btn(t("Done"), () => closeSheet(), { iconName: "check" }))),
  });
}
