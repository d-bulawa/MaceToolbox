// Forms and filters open in a bottom sheet on phones and in a centered dialog on wide screens, one at a time. Escape,
// the scrim, the close button and a pull at the grip or title close it; focus stays inside and returns afterwards.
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
  document.body.classList.remove("lg-locked");
  onClose?.();
  if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
}

/** openSheet({ title, body: (close) => Node, onClose }) */
export function openSheet({ title, body, onClose }) {
  closeSheet();
  const phone = isPhone(), prev = document.activeElement;
  const panel = h("div", { class: phone ? "m-sheet lg-sheetpanel" : "m-dialog lg-dialog", role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
    phone ? sheetGrip() : null,
    h("div", { class: "lg-sheethead" }, h("h2", { class: "m-dialog-title" }, title), iconButton("close", t("Close"), () => closeSheet())),
    h("div", { class: "lg-sheetbody" }, body(closeSheet)));
  panel.querySelector(".m-circle").dataset.size = "sm";
  const onKey = (e) => {
    if (e.key === "Escape" && panel.querySelector('[role="combobox"][aria-expanded="true"]')) return;   // closes the open list first
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSheet(); }
    else if (e.key === "Tab") {
      const items = [...panel.querySelectorAll("button:not([disabled]), input:not([disabled]), select, [tabindex='0']")].filter((x) => x.offsetParent !== null);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  const root = h("div", { class: "lg-layer" }, h("div", { class: "m-scrim lg-scrim", onclick: () => closeSheet() }), panel);
  open = { root, prev, onKey, onClose };
  document.addEventListener("keydown", onKey, true);
  document.body.append(root);
  document.body.classList.add("lg-locked");
  if (phone) sheetDrag({ sheet: panel, backdrop: root.firstChild, handle: ".lg-sheethead", close: () => closeSheet() });
  panel.focus({ preventScroll: true });
}
