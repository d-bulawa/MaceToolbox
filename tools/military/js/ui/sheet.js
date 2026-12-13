// Forms open in a bottom sheet on phones (m-sheet, grip, thumb-friendly) and in a centred dialog on wide
// screens (m-dialog). One at a time; Esc, the scrim and the close button close it; focus is trapped inside
// and returns to where it was.
import { h, iconButton, isPhone } from "./dom.js";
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

/** openSheet({ title, body: (close) => Node, wide }) */
export function openSheet({ title, body, wide = false, onClose }) {
  closeSheet();
  const phone = isPhone();
  const prev = document.activeElement;
  const panel = h("div", { class: phone ? "m-sheet mi-sheetpanel" : `m-dialog mi-dialog${wide ? " mi-wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
    phone ? h("div", { class: "m-sheet-grip", "aria-hidden": "true" }) : null,
    h("div", { class: "mi-sheethead" }, h("h2", { class: "m-dialog-title" }, title), iconButton("close", t("Close"), () => closeSheet(), { cls: "mi-close" })),
    h("div", { class: "mi-sheetbody" }, body(closeSheet)));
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
