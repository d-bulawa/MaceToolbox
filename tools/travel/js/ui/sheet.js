// Forms open in a bottom sheet on phones (m-sheet, grip, thumb-friendly) and in a centred dialog on wide
// screens (m-dialog). One at a time; Esc, the scrim, the close button and a pull at the grip or title close it; focus is trapped inside
// and returns to where it was. With dock: true and the map on screen (not on phones) the form stands right of the
// map instead, in the place of the details panel, and the map stays usable; leaving the map turns it into the dialog.
import { h, iconButton, isPhone } from "./dom.js";
import { sheetDrag, sheetGrip } from "../../../shared/sheet-drag.js";
import { t } from "../i18n.js";

let open = null;

export function closeSheet() {
  if (!open) return;
  const { root, prev, onKey, onClose, docked } = open;
  open = null;
  document.removeEventListener("keydown", onKey, true);
  if (docked) setDocked(root, false);
  root.remove();
  document.body.classList.remove("tv-locked");
  onClose?.();
  if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
}

/** The details panel gives its place to a docked form. */
function setDocked(panel, on) { panel.closest(".tv-work")?.toggleAttribute("data-dock", on); }
/** A docked form: { panel, touched } (touched = something was changed in it), else null. */
export const dockedForm = () => (open?.docked ? open : null);
/** The map view was drawn again: the docked form moves into it. */
export function redock(work) { if (!open?.docked) return; work.append(open.root); setDocked(open.root, true); }
/** The map goes away: the form goes on as a dialog, nothing typed is lost. */
export function undock() {
  if (!open?.docked) return;
  const { panel } = open;
  setDocked(panel, false);
  panel.className = "m-dialog tv-dialog";
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
  open.root = layerOf(panel); open.docked = false;
  showLayer();
}
const layerOf = (panel) => h("div", { class: "tv-layer" }, h("div", { class: "m-scrim tv-scrim", onclick: () => closeSheet() }), panel);
function showLayer() {
  document.addEventListener("keydown", open.onKey, true);
  document.body.append(open.root);
  document.body.classList.add("tv-locked");
}

let formSeq = 0;
/** The sheet's button row: the .tv-endrow at the end of the body (following last children). It moves into a
 *  footer that stays visible while only the content scrolls (Notion task "Add/Edit Modals"). Buttons of a form
 *  keep working through the form attribute. */
function takeFooter(content) {
  let el = content, row = null;
  while (el) { if (el.classList?.contains("tv-endrow")) { row = el; break; } el = el.lastElementChild; }
  if (!row) return null;
  const form = row.closest("form");
  if (form) {
    form.id ||= `tv-form-${++formSeq}`;
    row.querySelectorAll("button, input").forEach((b) => b.setAttribute("form", form.id));
  }
  return h("div", { class: "tv-sheetfoot" }, row);
}

/** openSheet({ title, body: (close) => Node | Node, wide, dock }) */
export function openSheet({ title, body, wide = false, dock = false, onClose }) {
  closeSheet();
  const phone = isPhone();
  const work = dock && !phone ? document.querySelector(".tv-work") : null;
  const prev = document.activeElement;
  const panel = h("div", { class: phone ? "m-sheet tv-sheetpanel" : work ? "m-panel tv-dock" : `m-dialog tv-dialog${wide ? " tv-wide" : ""}`, role: work ? "region" : "dialog", "aria-modal": work ? null : "true", "aria-label": title, tabindex: "-1" },
    phone ? sheetGrip() : null,
    h("div", { class: "tv-sheethead" }, h("h2", { class: "m-dialog-title" }, title), iconButton("close", t("Close"), () => closeSheet(), { cls: "tv-close" })),
    ...(() => { const content = typeof body === "function" ? body(closeSheet) : body; const foot = takeFooter(content); return [h("div", { class: "tv-sheetbody m-scrollend" }, content), foot]; })());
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
  open = { root: work ? panel : layerOf(panel), panel, prev, onKey, onClose, docked: !!work, touched: false };
  if (work) {
    const mine = open, touch = () => { mine.touched = true; };
    const content = panel.querySelector(".tv-sheetbody");
    for (const ev of ["input", "change"]) content.addEventListener(ev, touch);
    content.addEventListener("click", (e) => { if (e.target.closest("button")) touch(); });
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape" && mine.docked && !e.defaultPrevented) { e.preventDefault(); closeSheet(); } });
    redock(work);
  } else showLayer();
  if (phone) sheetDrag({ sheet: panel, backdrop: open.root.firstChild, handle: ".tv-sheethead", close: () => { if (open?.panel === panel) closeSheet(); } });
  const first = panel.querySelector("[data-autofocus]");
  (first && !phone ? first : panel).focus({ preventScroll: true });
  return { close: closeSheet, panel };
}

/** Labelled form field (m-field). */
export function field(label, control, hint) {
  return h("label", { class: "m-field tv-field" }, h("span", { class: "m-label" }, label), control, hint ? h("span", { class: "m-hint" }, hint) : null);
}
export function input(value, attrs = {}) { return h("input", { class: "m-input", value: value ?? "", autocomplete: "off", spellcheck: "false", ...attrs }); }
export function textarea(value, attrs = {}) { const el = h("textarea", { class: "m-textarea", ...attrs }); el.value = value ?? ""; return el; }
