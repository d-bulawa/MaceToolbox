// Shared by every tool with undo: Ctrl+Z / Cmd+Z = undo, Ctrl+Y or Ctrl+Shift+Z = redo. There are no Undo and
// Redo buttons in any tool (Dennis 2026-12-24); the Undo in the snackbar after a delete is something else.
//
// const dispose = undoKeys({ undo, redo, when });   when: () => false switches it off (optional)
//
// - Works wherever the focus is, also on a button, checkbox or <body>.
// - In a text field the browser's own undo stays in charge once something was typed there; a field that only
//   has the focus (or was filled or emptied by the tool) does not block the tool's undo.
// - Off while a dialog is open, unless `when` is given (a dialog with its own undo passes one).

import { getLang } from "./prefs.js";

const NOT_TEXT = /^(checkbox|radio|range|color|file|button|submit|reset|image)$/;
const isText = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !NOT_TEXT.test(el.type)));
const valueOf = (el) => (el.isContentEditable ? el.textContent : el.value);
const dialogOpen = () => !!document.querySelector('[aria-modal="true"]:not([data-np-route], #app), dialog[open]');

let typed = null;   // { el, value } of the text field typed in since it got the focus
document.addEventListener("focusin", () => { typed = null; }, true);
document.addEventListener("input", (e) => { if (e.isTrusted && isText(e.target)) typed = { el: e.target, value: valueOf(e.target) }; }, true);

export function undoKeys({ undo, redo, when = () => !dialogOpen() }) {
  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
    const k = e.key.toLowerCase();
    const fn = k === "z" ? (e.shiftKey ? redo : undo) : k === "y" ? redo : null;
    if (!fn || !when()) return;
    const el = isText(e.target) ? e.target : null;
    if (el && (el.type === "search" || (typed?.el === el && typed.value === valueOf(el)))) return;
    e.preventDefault();
    // pages keep a panel as it is while one of its fields has the focus: let go of it so the panel shows the old state
    el?.blur();
    fn();
    if (el?.isConnected && document.activeElement === document.body) el.focus({ preventScroll: true });
  };
  document.addEventListener("keydown", onKey);
  return () => document.removeEventListener("keydown", onKey);
}

/** Text of a message about something that can be undone, plus how (only where there is a keyboard to expect). */
export function undoHint(text) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return text;
  return `${text} ${getLang() === "de" ? "Strg+Z macht es rückgängig." : "Ctrl+Z undoes it."}`;
}
