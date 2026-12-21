// Shared by every tool: the Mace dropdown and date picker (Mace Design standard).
//
// enhanceControls() runs once at start. From then on every <select> and <input type="date"> in
// the page (also ones added later) gets a Mace control in front of it, and the native element
// is only kept hidden as the value holder: tool code keeps reading and setting .value and
// listening to "change"/"input" exactly as before. Opt out with data-native on the element
// (and <select multiple> / size > 1 stay native).
//
// Dropdown: the closed control keeps the element's classes (usually m-select, a pill with a
// chevron); the open list is an m-popover with m-menu-item rows like the Audiobooks sort menu:
// rounded, the current option in accent text with a check, hover on surface-2, never the
// browser's sharp box with blue highlight. Keys: arrows, Home/End, Enter/Space, Escape, type-ahead.
//
// Date picker: the closed control is an m-input pill with the date in the page language and a
// calendar icon; the open calendar (m-cal) has month navigation, a month/year view (click the
// title), Mon–Sun weeks, today as an accent ring, the chosen day as the accent gradient, min/max,
// and Clear / Today. Keys: arrows (day/week), PageUp/PageDown (month), Enter, Escape.

import { getLang } from "./prefs.js";

const DE = { "Clear": "Löschen", "Today": "Heute", "Select date": "Datum wählen", "Previous month": "Vorheriger Monat",
  "Next month": "Nächster Monat", "Previous year": "Vorheriges Jahr", "Next year": "Nächstes Jahr", "Choose month and year": "Monat und Jahr wählen" };
const tr = (s) => (getLang() === "de" && DE[s]) || s;
const locale = () => (getLang() === "de" ? "de-DE" : "en-GB");

const ICON = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>',
};
function svg(name, cls = "m-ico") {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", cls);
  s.innerHTML = ICON[name];
  return s;
}
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}

let started = false;
export function enhanceControls(root = document) {
  scan(root);
  if (started) return;
  started = true;
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
  }).observe(document.documentElement, { childList: true, subtree: true });
}

function scan(node) {
  const list = node.matches?.("select, input[type=date]") ? [node] : [...(node.querySelectorAll?.("select, input[type=date]") || [])];
  for (const x of list) {
    if (x.__mace || x.hasAttribute("data-native")) continue;
    if (x.tagName === "SELECT") { if (!x.multiple && !(x.size > 1)) enhanceSelect(x); }
    else enhanceDate(x);
  }
}

// ── value hooks: tool code sets .value directly, so watch the property on the instance ──
function hookProp(target, proto, prop, after) {
  const d = Object.getOwnPropertyDescriptor(proto, prop);
  if (!d?.set) return;
  Object.defineProperty(target, prop, { configurable: true, enumerable: true,
    get() { return d.get.call(this); }, set(v) { d.set.call(this, v); after(); } });
}

// Mirror hidden/disabled and move focus() to the visible control.
function twin(native, ctrl, render) {
  native.__mace = ctrl;
  native.classList.add("m-native");
  native.setAttribute("tabindex", "-1");
  native.setAttribute("aria-hidden", "true");
  native.after(ctrl);
  const sync = () => { ctrl.hidden = native.hidden; ctrl.disabled = native.disabled; render(); };
  new MutationObserver(sync).observe(native, { attributes: true, attributeFilter: ["hidden", "disabled", "min", "max", "required", "placeholder", "aria-label"], childList: true, subtree: true, characterData: true });
  native.addEventListener("change", render);
  native.addEventListener("input", render);
  native.focus = (o) => ctrl.focus(o);
  native.form?.addEventListener("reset", () => setTimeout(render, 0));
  // a label pointing at the native element focuses the control instead
  for (const l of native.labels || []) l.addEventListener("click", (e) => { if (e.target === l) { e.preventDefault(); ctrl.focus(); } });
  sync();
}

function labelOf(native) {
  return native.getAttribute("aria-label") || [...(native.labels || [])].map((l) => l.textContent.trim()).filter(Boolean)[0] || native.getAttribute("title") || "";
}

// ── one floating panel at a time ──
let open = null;
function closePanel(focusBack = true) {
  if (!open) return;
  const { panel, ctrl, cleanup } = open;
  open = null;
  cleanup();
  panel.remove();
  ctrl.setAttribute("aria-expanded", "false");
  if (focusBack && document.contains(ctrl)) ctrl.focus({ preventScroll: true });
}
function openPanel(ctrl, panel, { onKey, minWidth = true } = {}) {
  closePanel(false);
  // inside a modal <dialog> the panel must live in the dialog (top layer), else on the body
  const host = ctrl.closest("dialog[open]") || document.body;
  panel.classList.add("m-popover", "m-float");
  host.append(panel);
  const place = () => {
    const r = ctrl.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (minWidth) panel.style.minWidth = `${Math.round(r.width)}px`;
    const w = panel.offsetWidth, ph = panel.offsetHeight;
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = vh - r.bottom - 8, above = r.top - 8;
    const up = ph > below && above > below;
    panel.style.maxHeight = `${Math.max(160, Math.min(up ? above : below, 360)) - 6}px`;
    const top = up ? Math.max(8, r.top - Math.min(ph, above) - 6) : r.bottom + 6;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    // a transformed ancestor (sheet, dialog) moves "fixed": correct by the measured offset
    const got = panel.getBoundingClientRect();
    if (Math.abs(got.left - left) > 1 || Math.abs(got.top - top) > 1) {
      panel.style.left = `${2 * left - got.left}px`;
      panel.style.top = `${2 * top - got.top}px`;
    }
  };
  place();
  // window capture runs before the tools' own document listeners: a press inside the panel must not
  // count as an "outside click" for the popover or dialog the control sits in, and Escape closes
  // only the panel
  const onDown = (e) => {
    if (panel.contains(e.target)) { e.stopPropagation(); return; }
    if (!ctrl.contains(e.target)) closePanel(false);
  };
  const keys = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return; }
    if (e.key === "Tab") { closePanel(false); return; }
    onKey?.(e);
  };
  const onDownMouse = (e) => { if (panel.contains(e.target)) e.stopPropagation(); };
  const onScroll = (e) => { if (!panel.contains(e.target)) closePanel(false); };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("mousedown", onDownMouse, true);
  window.addEventListener("keydown", keys, true);
  window.addEventListener("resize", place);
  window.addEventListener("scroll", onScroll, true);
  ctrl.setAttribute("aria-expanded", "true");
  open = { panel, ctrl, place, cleanup: () => {
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("mousedown", onDownMouse, true);
    window.removeEventListener("keydown", keys, true);
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", onScroll, true);
  } };
  return place;
}

// ── dropdown ──
let uid = 0;
function enhanceSelect(sel) {
  const ctrl = el("button", { type: "button", class: `${sel.className} m-select m-select-btn`.trim(), "aria-haspopup": "listbox", "aria-expanded": "false" });
  const text = el("span", { class: "m-select-text" });
  ctrl.append(text);
  if (sel.id) ctrl.dataset.for = sel.id;
  const render = () => {
    const o = sel.options[sel.selectedIndex];
    text.textContent = o ? o.label || o.textContent : "";
    const l = labelOf(sel);
    ctrl.setAttribute("aria-label", l ? `${l}: ${text.textContent}` : text.textContent);
    ctrl.title = sel.title || "";
  };
  hookProp(sel, HTMLSelectElement.prototype, "value", render);
  hookProp(sel, HTMLSelectElement.prototype, "selectedIndex", render);
  twin(sel, ctrl, render);
  ctrl.addEventListener("click", () => (open?.ctrl === ctrl ? closePanel() : openList(sel, ctrl)));
  ctrl.addEventListener("keydown", (e) => {
    if (open?.ctrl === ctrl) return;
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) || (e.altKey && e.key === "ArrowDown")) { e.preventDefault(); openList(sel, ctrl); }
  });
}

function choose(sel, i) {
  if (sel.selectedIndex === i) return;
  sel.selectedIndex = i;
  sel.dispatchEvent(new Event("input", { bubbles: true }));
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}

function openList(sel, ctrl) {
  const id = `m-list-${++uid}`;
  const list = el("div", { class: "m-menu", role: "listbox", id, "aria-label": labelOf(sel) || null });
  const items = [];
  const option = (o) => {
    const i = o.index;
    const cur = i === sel.selectedIndex;
    const b = el("div", { class: "m-menu-item", role: "option", id: `${id}-${i}`, "aria-selected": String(cur), "aria-disabled": o.disabled ? "true" : null,
      onclick: () => { if (o.disabled) return; choose(sel, i); closePanel(); } }, el("span", { class: "m-menu-label", text: o.label || o.textContent }), cur ? svg("check") : null);
    b.dataset.i = i;
    items.push(b);
    return b;
  };
  for (const c of sel.children) {
    if (c.tagName === "OPTGROUP") list.append(el("div", { class: "m-menu-group", role: "presentation", text: c.label }), [...c.children].filter((o) => !o.hidden).map(option));
    else if (c.tagName === "OPTION" && !c.hidden) list.append(option(c));
  }
  let active = Math.max(0, items.findIndex((b) => +b.dataset.i === sel.selectedIndex));
  const setActive = (k) => {
    if (!items.length) return;
    active = (k + items.length) % items.length;
    items.forEach((b, j) => b.toggleAttribute("data-active", j === active));
    list.setAttribute("aria-activedescendant", items[active].id);
    items[active].scrollIntoView({ block: "nearest" });
  };
  let typed = "", typedAt = 0;
  openPanel(ctrl, list, { onKey: (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(items.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); items[active]?.click(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now(); typed = now - typedAt > 700 ? e.key.toLowerCase() : typed + e.key.toLowerCase(); typedAt = now;
      const k = items.findIndex((b) => b.textContent.trim().toLowerCase().startsWith(typed));
      if (k >= 0) setActive(k);
    }
  } });
  setActive(active);
  ctrl.setAttribute("aria-controls", id);
}

// ── date picker ──
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

function enhanceDate(input) {
  const ctrl = el("button", { type: "button", class: `${input.className} m-input m-date-btn`.trim(), "aria-haspopup": "dialog", "aria-expanded": "false" });
  const text = el("span", { class: "m-date-text" });
  ctrl.append(text, svg("cal", "m-ico m-date-ico"));
  const render = () => {
    const d = parse(input.value);
    text.textContent = d ? d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }) : input.getAttribute("placeholder") || tr("Select date");
    ctrl.toggleAttribute("data-empty", !d);
    const l = labelOf(input);
    ctrl.setAttribute("aria-label", [l, d ? text.textContent : tr("Select date")].filter(Boolean).join(": "));
  };
  hookProp(input, HTMLInputElement.prototype, "value", render);
  hookProp(input, HTMLInputElement.prototype, "valueAsDate", render);
  hookProp(input, HTMLInputElement.prototype, "valueAsNumber", render);
  twin(input, ctrl, render);
  ctrl.addEventListener("click", () => (open?.ctrl === ctrl ? closePanel() : openCalendar(input, ctrl)));
  ctrl.addEventListener("keydown", (e) => { if (open?.ctrl !== ctrl && (e.key === "ArrowDown" || (e.altKey && e.key === "ArrowDown"))) { e.preventDefault(); openCalendar(input, ctrl); } });
}

function setDate(input, value) {
  if (input.value === value) return;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function openCalendar(input, ctrl) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const min = parse(input.min), max = parse(input.max);
  const inRange = (d) => (!min || d >= min) && (!max || d <= max);
  let sel = parse(input.value);
  let focus = new Date(sel || (max && today > max ? max : min && today < min ? min : today));
  let mode = "days";
  const panel = el("div", { class: "m-cal", role: "dialog", "aria-label": labelOf(input) || tr("Select date") });
  let place = () => {};

  const navBtn = (ic, label, fn) => el("button", { type: "button", class: "m-cal-nav", "aria-label": tr(label), title: tr(label), onclick: fn }, svg(ic));
  function draw(focusDay = true) {
    panel.replaceChildren();
    const y = focus.getFullYear(), m = focus.getMonth();
    const title = el("button", { type: "button", class: "m-cal-title", "aria-label": tr("Choose month and year"), onclick: () => { mode = mode === "days" ? "months" : "days"; draw(); } },
      el("span", { text: mode === "days" ? new Date(y, m, 1).toLocaleDateString(locale(), { month: "long", year: "numeric" }) : String(y) }), svg("down", "m-ico m-cal-caret"));
    const step = (n) => () => { focus = mode === "days" ? new Date(y, m + n, Math.min(focus.getDate(), 28)) : new Date(y + n, m, 1); draw(false); };
    panel.append(el("div", { class: "m-cal-head" }, title, el("span", { class: "m-cal-navs" },
      navBtn("left", mode === "days" ? "Previous month" : "Previous year", step(-1)), navBtn("right", mode === "days" ? "Next month" : "Next year", step(1)))));
    if (mode === "months") {
      const grid = el("div", { class: "m-cal-months", role: "grid" });
      for (let k = 0; k < 12; k++) {
        const b = el("button", { type: "button", class: "m-cal-month", "aria-pressed": String(k === m), text: new Date(y, k, 1).toLocaleDateString(locale(), { month: "short" }),
          onclick: () => { focus = new Date(y, k, 1); mode = "days"; draw(); } });
        if (sel && sel.getFullYear() === y && sel.getMonth() === k) b.dataset.selected = "";
        grid.append(b);
      }
      panel.append(grid);
    } else {
      const grid = el("div", { class: "m-cal-grid", role: "grid" });
      for (let k = 0; k < 7; k++) grid.append(el("span", { class: "m-cal-dow", role: "columnheader", text: new Date(2024, 0, 1 + k).toLocaleDateString(locale(), { weekday: "short" }).replace(/\.$/, "").slice(0, 2) }));
      const first = new Date(y, m, 1);
      const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
      for (let k = 0; k < 42; k++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k);
        const ok = inRange(d);
        const b = el("button", { type: "button", class: "m-cal-day", role: "gridcell", tabindex: +d === +focus ? "0" : "-1", disabled: !ok || null,
          "aria-label": d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
          "aria-selected": String(!!sel && +d === +sel), text: String(d.getDate()),
          onclick: () => { setDate(input, iso(d)); closePanel(); } });
        if (d.getMonth() !== m) b.dataset.out = "";
        if (+d === +today) b.dataset.today = "";
        if (sel && +d === +sel) b.dataset.selected = "";
        b.dataset.iso = iso(d);
        grid.append(b);
      }
      panel.append(grid);
    }
    panel.append(el("div", { class: "m-cal-foot" },
      input.required ? el("span") : el("button", { type: "button", class: "m-cal-link", text: tr("Clear"), onclick: () => { setDate(input, ""); closePanel(); } }),
      inRange(today) ? el("button", { type: "button", class: "m-cal-link", text: tr("Today"), onclick: () => { setDate(input, iso(today)); closePanel(); } }) : el("span")));
    place();
    if (focusDay) (panel.querySelector(".m-cal-day[tabindex='0']") || panel.querySelector(".m-cal-month[aria-pressed=true]") || panel.querySelector("button"))?.focus({ preventScroll: true });
  }
  const move = (days, months = 0) => {
    const n = months ? new Date(focus.getFullYear(), focus.getMonth() + months, Math.min(focus.getDate(), new Date(focus.getFullYear(), focus.getMonth() + months + 1, 0).getDate()))
      : new Date(focus.getFullYear(), focus.getMonth(), focus.getDate() + days);
    focus = n; draw();
  };
  place = openPanel(ctrl, panel, { minWidth: false, onKey: (e) => {
    if (mode !== "days" || !e.target.classList?.contains("m-cal-day")) return;
    const map = { ArrowLeft: [-1], ArrowRight: [1], ArrowUp: [-7], ArrowDown: [7], PageUp: [0, -1], PageDown: [0, 1] };
    if (map[e.key]) { e.preventDefault(); move(...map[e.key]); }
    else if (e.key === "Home") { e.preventDefault(); move(-((focus.getDay() + 6) % 7)); }
    else if (e.key === "End") { e.preventDefault(); move(6 - ((focus.getDay() + 6) % 7)); }
  } });
  draw();
}
