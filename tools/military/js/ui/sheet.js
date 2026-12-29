// Forms open in a bottom sheet on phones (m-sheet, grip, thumb-friendly) and in a centred dialog on wide
// screens (m-dialog). One at a time; Esc, the scrim, the close button and a pull at the grip or title close it; focus is trapped inside
// and returns to where it was.
import { h, iconButton, isPhone } from "./dom.js";
import { sheetDrag, sheetGrip } from "../../../shared/sheet-drag.js";
import { t } from "../i18n.js";

let open = null;

export function closeSheet() {
  if (!open) return;
  const { root, prev, onKey, onClose } = open;
  open = null;
  document.removeEventListener("keydown", onKey, true);
  root.remove();
  document.body.classList.remove("mi-locked");
  onClose?.();
  if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
}

let formSeq = 0;
/** The sheet's button row: the .mi-endrow at the end of the body (following last children). It moves into a
 *  footer that stays visible while only the content scrolls (Notion task "Add/Edit Modals"). Buttons of a form
 *  keep working through the form attribute. */
function takeFooter(content) {
  let el = content, row = null;
  while (el) { if (el.classList?.contains("mi-endrow")) { row = el; break; } el = el.lastElementChild; }
  if (!row) return null;
  const form = row.closest("form");
  if (form) {
    form.id ||= `mi-form-${++formSeq}`;
    row.querySelectorAll("button, input").forEach((b) => b.setAttribute("form", form.id));
  }
  return h("div", { class: "mi-sheetfoot" }, row);
}

/** openSheet({ title, body: (close) => Node | Node, wide }) */
export function openSheet({ title, body, wide = false, onClose }) {
  closeSheet();
  const phone = isPhone();
  const prev = document.activeElement;
  const panel = h("div", { class: phone ? "m-sheet mi-sheetpanel" : `m-dialog mi-dialog${wide ? " mi-wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
    phone ? sheetGrip() : null,
    h("div", { class: "mi-sheethead" }, h("h2", { class: "m-dialog-title" }, title), iconButton("close", t("Close"), () => closeSheet(), { cls: "mi-close" })),
    ...(() => { const content = typeof body === "function" ? body(closeSheet) : body; const foot = takeFooter(content); return [h("div", { class: "mi-sheetbody m-scrollend" }, content), foot]; })());
  const root = h("div", { class: "mi-layer" }, h("div", { class: "m-scrim mi-scrim", onclick: () => closeSheet() }), panel);
  panel.querySelector(".m-circle")?.setAttribute("data-size", "sm");
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSheet(); }
    else if (e.key === "Tab") {
      const items = [...panel.querySelectorAll("button:not([disabled]), input:not([disabled]), select, textarea, [tabindex='0']")].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener("keydown", onKey, true);
  document.body.append(root);
  document.body.classList.add("mi-locked");
  open = { root, prev, onKey, onClose };
  if (phone) sheetDrag({ sheet: panel, backdrop: root.firstChild, handle: ".mi-sheethead", close: () => { if (open?.root === root) closeSheet(); } });
  const first = panel.querySelector("[data-autofocus]");
  (first && !phone ? first : panel).focus({ preventScroll: true });
  return { close: closeSheet, panel };
}

/** Labelled form field (m-field). */
export function field(label, control, hint) {
  return h("label", { class: "m-field mi-field" }, h("span", { class: "m-label" }, label), control, hint ? h("span", { class: "m-hint" }, hint) : null);
}
export function input(value, attrs = {}) { return h("input", { class: "m-input", value: value ?? "", autocomplete: "off", spellcheck: "false", ...attrs }); }
export function textarea(value, attrs = {}) { const el = h("textarea", { class: "m-textarea", ...attrs }); el.value = value ?? ""; return el; }
