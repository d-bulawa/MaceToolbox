// Shared by every tool with undo: the Undo and Redo buttons (Mace Design standard).
//
// Two icon + text chips (m-chip, like Favorites and Filters) in the toolbar of the page, left of its
// filter buttons, never in the header. Phones show the icons only (bundle.css ".m-editgroup").
//
// const edit = editButtons({ onUndo, onRedo });
// toolbar.append(edit.el);
// edit.update({ canUndo, canRedo, undoLabel, redoLabel, hidden });   labels: what the step was (optional)
//
// Keep the element when the toolbar is rebuilt (put edit.el in again), so the focus stays on it.

import { h } from "./dom.js";
import { getLang } from "./prefs.js";

const DE = { "Undo": "Rückgängig", "Redo": "Wiederholen", "Undo and Redo": "Rückgängig und Wiederholen" };
const st = (s) => (getLang() === "de" && DE[s]) || s;
const SVG = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
};

export function editButtons({ onUndo, onRedo }) {
  const make = (kind, label, fn) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = SVG[kind];
    const b = h("button", { type: "button", class: `m-chip m-${kind}`, disabled: true, onclick: () => {
      fn();
      // the page may have rebuilt its toolbar or this button may be off now: keep the focus here
      const next = !b.disabled ? b : [undo, redo].find((x) => !x.disabled);
      if (b.isConnected && document.activeElement !== next) next?.focus({ preventScroll: true });
    } }, svg, h("span", {}, st(label)));
    return b;
  };
  const undo = make("undo", "Undo", () => onUndo());
  const redo = make("redo", "Redo", () => onRedo());
  const el = h("div", { class: "m-editgroup", role: "group", "aria-label": st("Undo and Redo") }, undo, redo);
  const name = (b, label, what) => { b.title = what ? `${st(label)}: ${what}` : st(label); b.setAttribute("aria-label", b.title); };
  function update({ canUndo = false, canRedo = false, undoLabel = "", redoLabel = "", hidden = false } = {}) {
    undo.disabled = !canUndo; redo.disabled = !canRedo;
    name(undo, "Undo", canUndo ? undoLabel : ""); name(redo, "Redo", canRedo ? redoLabel : "");
    el.hidden = hidden;
  }
  update();
  return { el, update };
}
