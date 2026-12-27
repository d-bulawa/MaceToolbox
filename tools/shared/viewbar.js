// Shared by every tool with a list or grid: the view tools of a page (Mace Design standard, Dennis 2026-12-22).
//
// One row at the right of the page title: tool buttons of the page, then the icon buttons Filter, Sort and
// Group, then "Collapse All". Filters open in a sheet (dialog on desktop), Sort and Group are small menus;
// active filters show as chips under the title that clear with one tap. Nothing of this sits open on the page.
//
// viewBar({
//   left: Node[],                                      page buttons before the icons (Storage Places …)
//   filter: { count, build, onReset, openSheet, closeSheet, endrow },   build() → filterOption(…) nodes, rebuilt on Reset;
//                                                      openSheet/closeSheet = the tool's own sheet, endrow = class of its button row
//   sort:  { options: [[value, label, icon?]], value, onPick },   icon: () => Node before the label (optional)
//   group: { options: [[value, label, icon?]], value, onPick },
//   collapse: { keys, fold, onToggle },                hidden without keys
// }) → Node
// filterChips([[label, onClear], …])  → chip row or null
// filterOption(label, control)        → one labelled option of the filter sheet
// foldState({ get, set }, key)        → closed groups, stored per device through the tool's settings
// foldGroup({ key, title, count, fold, onToggle, open, body, cls })   → one collapsible group (body: () => Node)
//
// Labels are translated here (np-lang); the tool passes its own options already translated.

import { h, clear } from "./dom.js";
import { getLang } from "./prefs.js";
import { openPopover, closePopover } from "./popover.js";

const DE = {
  "Filter": "Filter", "Filter ({n} active)": "Filter ({n} aktiv)", "Sort By": "Sortieren nach", "Group By": "Gruppieren nach",
  "Collapse All": "Alle einklappen", "Expand All": "Alle ausklappen", "Reset": "Zurücksetzen", "Done": "Fertig",
  "Remove filter {name}": "Filter {name} entfernen", "View": "Ansicht", "Active filters": "Aktive Filter",
};
const st = (s, v = {}) => ((getLang() === "de" && DE[s]) || s).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

const SVG = {
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  sort: '<path d="M7 4v16M7 20l-3.5-3.5M7 20l3.5-3.5M17 20V4M17 4l-3.5 3.5M17 4l3.5 3.5"/>',
  group: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  collapse: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>',
  expand: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
function svg(name, cls = "m-ico") {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", cls);
  s.innerHTML = SVG[name];
  return s;
}

/** The page is rebuilt after most changes: put the focus back on the control with this data-fk. */
const refocus = (fk) => document.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus({ preventScroll: true });

export function viewBar({ left = [], filter = null, sort = null, group = null, collapse = null }) {
  const circle = (name, label, onClick, attrs = {}) => h("button", { type: "button", class: "m-circle m-viewbtn", "data-size": "sm", "data-view": name, "data-fk": `view-${name}`, "aria-label": label, title: label, onclick: onClick, ...attrs }, svg(name));
  let filterBtn = null;
  if (filter) {
    const n = filter.count || 0;
    filterBtn = circle("filter", n ? st("Filter ({n} active)", { n }) : st("Filter"), () => openFilters(filter), { "aria-haspopup": "dialog", "data-active": n ? "" : null });
    if (n) filterBtn.append(h("span", { class: "m-badge", "aria-hidden": "true" }, String(n)));
  }
  const menu = (name, title, m) => {
    if (!m || m.options.length < 2) return null;
    const cur = m.options.find(([v]) => v === m.value)?.[1] || "";
    const b = circle(name, `${title}: ${cur}`, () => openPopover({
      id: `view-${name}`, anchor: b, label: title, width: 230, role: "dialog",
      content: () => h("div", {}, h("div", { class: "m-pop-title" }, title),
        h("div", { role: "radiogroup", "aria-label": title }, m.options.map(([v, label, pic]) => h("button", {
          type: "button", class: "m-menu-item", role: "radio", "aria-checked": String(v === m.value), "aria-current": v === m.value ? "true" : null, "data-v": v, "data-autofocus": v === m.value ? "" : null,
          onclick: () => { closePopover(); if (v !== m.value) { m.onPick(v); refocus(`view-${name}`); } },
        }, pic ? pic() : null, h("span", {}, label), v === m.value ? svg("check") : null)))),
    }), { "aria-haspopup": "dialog", "aria-expanded": "false" });
    return b;
  };
  let fold = null;
  if (collapse?.keys?.length) {
    const closed = collapse.fold.allClosed(collapse.keys);
    const label = st(closed ? "Expand All" : "Collapse All");
    fold = h("button", { type: "button", class: "m-btn m-viewfold", "data-variant": "ghost", "data-fk": "view-fold", title: label,
      onclick: () => { collapse.fold.setAll(collapse.keys, !closed); collapse.onToggle(); refocus("view-fold"); } }, svg(closed ? "expand" : "collapse"), h("span", {}, label));
  }
  return h("div", { class: "m-viewbar", role: "group", "aria-label": st("View") }, left, filterBtn, menu("sort", st("Sort By"), sort), menu("group", st("Group By"), group), fold);
}

function openFilters({ build, onReset, openSheet, closeSheet, endrow = "" }) {
  const box = h("div", { class: "m-filtersheet" });
  const draw = () => clear(box, build().filter(Boolean));
  draw();
  openSheet({
    title: st("Filter"),
    onClose: () => setTimeout(() => { if (document.activeElement === document.body) refocus("view-filter"); }, 0),
    body: () => h("div", {}, box, h("div", { class: `m-filterend ${endrow}`.trim() },
      h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { onReset(); draw(); } }, st("Reset")),
      h("button", { type: "button", class: "m-btn", onclick: () => closeSheet() }, st("Done")))),
  });
}

/** A labelled option (a div, not a label: a label would pass taps on its text to the first segment button). */
export function filterOption(label, control) {
  return h("div", { class: "m-field", role: "group", "aria-label": label }, h("span", { class: "m-label" }, label), control);
}

export function filterChips(list) {
  const on = list.filter(Boolean);
  if (!on.length) return null;
  return h("div", { class: "m-filterchips", role: "group", "aria-label": st("Active filters") }, on.map(([label, onClear]) =>
    h("button", { type: "button", class: "m-chip", "aria-pressed": "true", "aria-label": st("Remove filter {name}", { name: label }), onclick: onClear }, h("span", {}, label), svg("close"))));
}

export function foldState(settings, key) {
  let closed;
  try { closed = new Set(JSON.parse(settings.get(key, "[]"))); } catch { closed = new Set(); }
  const save = () => settings.set(key, closed.size ? JSON.stringify([...closed]) : "");
  return {
    closed: (k) => closed.has(k),
    allClosed: (keys) => keys.every((k) => closed.has(k)),
    toggle(k) { if (!closed.delete(k)) closed.add(k); save(); },
    setAll(keys, on) { for (const k of keys) on ? closed.add(k) : closed.delete(k); save(); },
  };
}

/** open: true forces the group open without a toggle (a search shows every hit). */
export function foldGroup({ key, title, count, fold, onToggle, open: force = false, body, cls = "" }) {
  const open = force || !fold.closed(key);
  const fk = `fold-${key}`;
  return h("section", { class: `m-fold ${cls}`.trim(), "data-open": String(open) },
    h("h3", { class: "m-section-title m-foldtitle" },
      h("button", { type: "button", class: "m-foldtoggle", "aria-expanded": String(open), "data-fk": fk, disabled: force || null, onclick: () => { fold.toggle(key); onToggle(); refocus(fk); } },
        svg("down", "m-ico m-foldchev"), h("span", { class: "m-foldname" }, title), h("span", { class: "m-foldcount" }, String(count)))),
    open ? body() : null);
}
