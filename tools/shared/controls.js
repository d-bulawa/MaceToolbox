// Shared by every tool: the Mace dropdown and date picker (Mace Design standard).
//
// enhanceControls() runs once at start. From then on every <select> and <input type="date"> in
// the page (also ones added later) gets a Mace control in front of it, and the native element
// is only kept hidden as the value holder: tool code keeps reading and setting .value and
// listening to "change"/"input" exactly as before. Opt out with data-native on the element
// (and <select multiple> / size > 1 stay native).
//
// Tag picker: tagPicker({ values, options, multiple, … }) is the Mace multiselect for free tags
// (and, with multiple:false, a single value such as a category): the chosen values are chips in an
// m-input pill with a text field; the field opens the same m-popover list with every earlier value
// (check on the chosen ones, filtered while typing) and an "Add …" row for a new one. Enter or a
// comma adds what was typed, Backspace in the empty field removes the last chip. New values join
// the list at once. The field always stays one line high: chips that do not fit are counted in a "+ X"
// chip, which opens the list (chosen values carry a check there). Read picker.values (an array); "change" fires on the returned element.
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
import { sheetDrag } from "./sheet-drag.js";

const DE = { "Add “{v}”": "„{v}“ hinzufügen", "Remove {v}": "{v} entfernen", "Show {v} more": "{v} weitere anzeigen", "No earlier entries yet. Type to add one.": "Noch keine früheren Einträge. Tippen, um einen hinzuzufügen.", "Clear": "Löschen", "Today": "Heute", "Select date": "Datum wählen", "Previous month": "Vorheriger Monat",
  "Next month": "Nächster Monat", "Previous year": "Vorheriges Jahr", "Next year": "Nächstes Jahr", "Choose month and year": "Monat und Jahr wählen" };
const tr = (s, v) => ((getLang() === "de" && DE[s]) || s).replace("{v}", v ?? "");
const locale = () => (getLang() === "de" ? "de-DE" : "en-GB");

const ICON = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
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
const PANEL_MAX = 360, GAP = 6;   // px: tallest list, distance to its control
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
// whole: the panel is shown in full (calendar), it may cover its control rather than scroll
function openPanel(ctrl, panel, { onKey, minWidth = true, whole = false } = {}) {
  closePanel(false);
  // inside a modal <dialog> the panel must live in the dialog (top layer), else on the body
  const host = ctrl.closest("dialog[open]") || document.body;
  panel.classList.add("m-popover", "m-float");
  host.append(panel);
  sheetDrag({ sheet: panel });   // a pull on a short list never moves the page
  const place = () => {
    const r = ctrl.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (minWidth) panel.style.minWidth = `${Math.round(r.width)}px`;
    const w = panel.offsetWidth;
    // the content's own height, whatever limit an earlier call set: the side and the distance to the control
    // must follow the height the panel really gets, or a long list floats away from its field
    const scrolled = panel.scrollTop;
    panel.style.maxHeight = "none";
    const full = panel.getBoundingClientRect().height, want = Math.min(full, whole ? vh - 16 : PANEL_MAX);
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = vh - r.bottom - GAP - 8, above = r.top - GAP - 8;
    const up = want > below && above > below;
    const ph = whole ? want : Math.min(want, Math.max(160, up ? above : below));
    // no limit when everything fits: a rounded one would bring a scrollbar for a fraction of a pixel
    if (ph < full) { panel.style.maxHeight = `${ph}px`; panel.scrollTop = scrolled; }
    const top = Math.max(8, Math.min(up ? r.top - GAP - ph : r.bottom + GAP, vh - 8 - ph));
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
  place = openPanel(ctrl, panel, { minWidth: false, whole: true, onKey: (e) => {
    if (mode !== "days" || !e.target.classList?.contains("m-cal-day")) return;
    const map = { ArrowLeft: [-1], ArrowRight: [1], ArrowUp: [-7], ArrowDown: [7], PageUp: [0, -1], PageDown: [0, 1] };
    if (map[e.key]) { e.preventDefault(); move(...map[e.key]); }
    else if (e.key === "Home") { e.preventDefault(); move(-((focus.getDay() + 6) % 7)); }
    else if (e.key === "End") { e.preventDefault(); move(6 - ((focus.getDay() + 6) % 7)); }
  } });
  draw();
}

// ── tag picker (multiselect with free entries) ──
export function tagPicker({ values = [], options = [], multiple = true, label = "", placeholder = "", normalize = (v) => v.trim(), onChange } = {}) {
  let vals = [...new Set(values.map(normalize).filter(Boolean))];
  if (!multiple) vals = vals.slice(0, 1);
  let known = [...new Set([...options.map(normalize).filter(Boolean), ...vals])];
  const id = `m-tags-${++uid}`;
  const chips = el("span", { class: "m-tags-chips" });
  const field = el("input", { class: "m-tags-input", type: "text", role: "combobox", autocomplete: "off", "aria-autocomplete": "list",
    "aria-expanded": "false", "aria-controls": id, "aria-label": label || null, enterkeyhint: "done" });
  const wrap = el("div", { class: "m-input m-tags", "data-multiple": multiple ? "" : null }, chips, field);
  const more = el("button", { type: "button", class: "m-tag m-tags-chip m-tags-more", hidden: true, onclick: (e) => { e.stopPropagation(); field.focus(); openIt(); } });
  // as many chips as fit in one line, the rest as "+ X"; the text field keeps room to type
  function fit() {
    const all = [...chips.children].filter((c) => c !== more);
    for (const c of all) { c.hidden = false; c.removeAttribute("data-shrink"); }
    more.hidden = true;
    if (!all.length || !wrap.clientWidth) return;
    const css = getComputedStyle(wrap), gap = parseFloat(css.columnGap) || 0;
    const room = wrap.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - (field.value ? 90 : 28);
    const widths = all.map((c) => c.offsetWidth + gap);
    const sum = (n) => widths.slice(0, n).reduce((a, b) => a + b, 0);
    let n = all.length;
    if (sum(n) > room) {
      more.hidden = false;
      const label = (k) => { more.textContent = `+ ${k}`; return more.offsetWidth + gap; };
      while (n > 1 && sum(n) + (n < all.length ? label(all.length - n) : 0) > room) n--;
      if (n === 1) all[0].setAttribute("data-shrink", "");
    }
    all.forEach((c, i) => { c.hidden = i >= n; });
    const rest = vals.slice(n);
    more.hidden = !rest.length;
    if (rest.length) { more.textContent = `+ ${rest.length}`; more.title = rest.join(", "); more.setAttribute("aria-label", `${tr("Show {v} more", rest.length)}: ${rest.join(", ")}`); }
  }
  new ResizeObserver(fit).observe(wrap);
  // focus coming back from the panel (Escape, a picked category) must not open the list again
  let quiet = false;
  wrap.focus = (o) => { quiet = true; field.focus(o); quiet = false; };
  let list = null, items = [], active = -1, place = null;

  const changed = () => {
    render();
    onChange?.(wrap.values);
    wrap.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const add = (raw) => {
    const v = normalize(raw || "");
    if (!v) return;
    if (!known.includes(v)) known = [...known, v];
    if (multiple) { if (!vals.includes(v)) vals = [...vals, v]; } else vals = [v];
    field.value = "";
    changed();
  };
  const remove = (v) => { vals = vals.filter((x) => x !== v); changed(); };
  const toggle = (v) => (vals.includes(v) ? remove(v) : add(v));
  function render() {
    chips.replaceChildren(...vals.map((v) => el("span", { class: "m-tag m-tags-chip" }, el("span", { class: "m-menu-label", text: v }),
      el("button", { type: "button", class: "m-tags-x", "aria-label": tr("Remove {v}", v), title: tr("Remove {v}", v),
        onclick: (e) => { e.stopPropagation(); remove(v); wrap.focus(); } }, svg("x")))), more);
    field.placeholder = vals.length && !multiple ? "" : vals.length ? "" : placeholder;
    fit();
    if (list) fill();
  }
  function fill() {
    const q = normalize(field.value).toLowerCase();
    const shown = known.filter((v) => !q || v.toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b));
    const exact = known.some((v) => v.toLowerCase() === q);
    items = [];
    const row = (v, text, isNew) => {
      const cur = !isNew && vals.includes(v);
      const b = el("div", { class: "m-menu-item", role: "option", id: `${id}-${items.length}`, "aria-selected": String(cur), "data-new": isNew ? "" : null,
        onpointerdown: (e) => e.preventDefault(),
        onclick: () => { if (isNew || !multiple) add(v); else toggle(v); if (!multiple) closePanel(); else wrap.focus(); } },
      isNew ? el("span", { class: "m-tags-new" }, svg("plus"), el("span", { class: "m-menu-label", text })) : el("span", { class: "m-menu-label", text }), cur ? svg("check") : null);
      items.push(b);
      return b;
    };
    const rows = [q && !exact ? row(normalize(field.value), tr("Add “{v}”", normalize(field.value)), true) : null, ...shown.map((v) => row(v, v, false))].filter(Boolean);
    list.replaceChildren(...(rows.length ? rows : [el("div", { class: "m-menu-item", "aria-disabled": "true" }, el("span", { class: "m-tags-empty", text: tr("No earlier entries yet. Type to add one.") }))]));
    active = items.length ? Math.min(Math.max(active, 0), items.length - 1) : -1;
    if (q && items.length) active = 0;
    mark();
    place?.();
  }
  function mark() {
    items.forEach((b, j) => b.toggleAttribute("data-active", j === active));
    if (active >= 0) { field.setAttribute("aria-activedescendant", items[active].id); items[active].scrollIntoView({ block: "nearest" }); }
    else field.removeAttribute("aria-activedescendant");
  }
  function openIt() {
    if (open?.ctrl === wrap) return;
    list = el("div", { class: "m-menu m-tags-list", role: "listbox", id, "aria-label": label || null, "aria-multiselectable": multiple ? "true" : null });
    active = -1;
    fill();
    place = openPanel(wrap, list, { onKey: keys });
    const cleanup = open.cleanup;
    open.cleanup = () => { cleanup(); list = null; place = null; field.setAttribute("aria-expanded", "false"); field.removeAttribute("aria-activedescendant"); };
    field.setAttribute("aria-expanded", "true");
  }
  function keys(e) {
    if (e.target !== field) return;
    if (e.key === "ArrowDown") { e.preventDefault(); if (!list) return openIt(); active = (active + 1) % Math.max(1, items.length); mark(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (list && items.length) { active = (active - 1 + items.length) % items.length; mark(); } }
    else if (e.key === "Enter") {
      // Enter adds the typed text (or the highlighted row) and never submits the surrounding form
      e.preventDefault();
      if (list && active >= 0 && items[active]) items[active].click();
      else if (field.value.trim()) add(field.value);
    } else if (e.key === "," || (e.key === ";")) { e.preventDefault(); add(field.value); }
    else if (e.key === "Backspace" && !field.value && vals.length) { e.preventDefault(); remove(vals.at(-1)); }
  }
  field.addEventListener("keydown", (e) => { if (open?.ctrl !== wrap) keys(e); });
  field.addEventListener("input", () => {
    fit();
    // a pasted "a, b" adds every part but the last, which stays to be finished
    if (/[,;]/.test(field.value)) { const parts = field.value.split(/[,;]/); const last = parts.pop(); parts.forEach((p) => add(p)); field.value = last; }
    if (list) fill(); else openIt();
  });
  field.addEventListener("focus", () => { if (!quiet) openIt(); });
  field.addEventListener("blur", () => { if (field.value.trim()) add(field.value); });
  wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap || e.target === chips) { e.preventDefault(); field.focus(); openIt(); } });
  Object.defineProperty(wrap, "values", { get: () => [...vals], set(v) { vals = [...new Set((v || []).map(normalize).filter(Boolean))]; render(); } });
  render();
  return wrap;
}
