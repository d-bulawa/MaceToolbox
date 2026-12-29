// Shared by the tools (family, music-player, meals).
// One popover at a time (design system rule). Desktop: m-popover anchored below
// (or above) its button, kept 12px inside the viewport. Phone: a bottom sheet with a
// backdrop that is pulled down to close it (sheet-drag.js). Esc and outside clicks close it; focus returns to the anchor.

import { h } from "./dom.js";
import { sheetDrag, sheetGrip } from "./sheet-drag.js";

// Class prefix of the tool (its CSS styles PREFIX-pop, -sheet, -backdrop and #PREFIX-toast),
// the class of the sheet grip and the phone breakpoint.
const cfg = { prefix: "m", grip: "m-sheet-grip", phone: "(max-width: 760px)" };
export function configurePopover(opts) { Object.assign(cfg, opts); }
const isPhone = () => window.matchMedia(cfg.phone).matches;

let current = null;

export function closePopover({ restoreFocus = true } = {}) {
  if (!current) return;
  const { root, backdrop, anchor, onClose, onKey, onDown, detach } = current;
  current = null;
  document.removeEventListener("keydown", onKey, true);
  document.removeEventListener("pointerdown", onDown, true);
  detach?.();
  root.remove();
  backdrop?.remove();
  anchor?.setAttribute?.("aria-expanded", "false");
  onClose?.();
  if (restoreFocus && anchor && document.contains(anchor)) anchor.focus({ preventScroll: true });
}

export function isOpen(id) { return current?.id === id; }

/**
 * open({ id, anchor, label, role, content, width, placement: "below"|"above", sheet: bool, onClose })
 * content: Node, or (close) => Node
 */
export function openPopover({ id, anchor, label, role = "dialog", content, width = 280, placement = "below", sheet, onClose, focus = true }) {
  closePopover({ restoreFocus: false });
  const asSheet = sheet ?? isPhone();
  const root = h("div", {
    class: asSheet ? `m-popover ${cfg.prefix}-sheet` : `m-popover ${cfg.prefix}-pop`,
    role, "aria-label": label, "aria-modal": asSheet && role === "dialog" ? "true" : null, tabindex: "-1",
  });
  let backdrop = null;
  if (asSheet) {
    backdrop = h("div", { class: `${cfg.prefix}-backdrop`, "aria-hidden": "true" });
    root.append(sheetGrip(cfg.grip));
    document.body.append(backdrop);
  } else root.style.width = `${width}px`;
  const close = () => closePopover();
  root.append(typeof content === "function" ? content(close) : content);
  document.body.append(root);
  anchor?.setAttribute?.("aria-expanded", "true");

  const detach = !asSheet && anchor ? attach(root, anchor, placement) : null;
  // only while it is still this popover: another one may have opened during the closing move
  if (asSheet) sheetDrag({ sheet: root, backdrop, anywhere: true, close: () => { if (current?.root === root) closePopover(); } });

  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePopover(); }
    else if (e.key === "Tab" && asSheet) trapTab(e, root);
  };
  const onDown = (e) => {
    if (root.contains(e.target) || (anchor && anchor.contains(e.target))) return;
    closePopover({ restoreFocus: false });
  };
  document.addEventListener("keydown", onKey, true);
  // closed again within the same tick: no listener, it would outlive this popover and close every later one
  setTimeout(() => { if (current?.root === root) document.addEventListener("pointerdown", onDown, true); }, 0);
  current = { id, root, backdrop, anchor, onClose, onKey, onDown, detach };
  if (focus) {
    const first = root.querySelector("[data-autofocus]") || root.querySelector("input, button:not([disabled]), [tabindex='0'], [role=menuitem], [role=radio][aria-checked=true]");
    (first || root).focus({ preventScroll: true });
  }
  return root;
}

/** Places the popover at its anchor and keeps it there; returns the function that stops that. */
function attach(root, anchor, placement) {
  const GAP = 8, EDGE = 12, MIN = 240;   // MIN: with less room than this on both sides it may cover the anchor
  let up = null, offset = 0;
  const place = () => {
    if (!anchor.isConnected) return;     // redrawn page: stay where it is
    const r = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const w = root.offsetWidth;
    const want = root.scrollHeight + root.offsetHeight - root.clientHeight;   // without the height limit
    const above = r.top - GAP - EDGE, below = vh - r.bottom - GAP - EDGE;
    // the side is chosen once, so the popover does not jump while its content changes
    up ??= placement === "above" ? want <= above || above >= below : want > below && above > below;
    const room = up ? above : below;
    const hgt = Math.min(want, room >= MIN ? room : vh - 2 * EDGE);
    let left = r.right - w;
    if (left < EDGE) left = r.left;
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
    const top = Math.max(EDGE, Math.min(up ? r.top - GAP - hgt : r.bottom + GAP, vh - EDGE - hgt));
    root.style.maxHeight = `${hgt < want ? hgt : room >= MIN ? room : vh - 2 * EDGE}px`;
    root.style.left = `${left + window.scrollX}px`;
    root.style.top = `${top + window.scrollY}px`;
    offset = top - r.top;
  };
  // an anchor in the fixed header stays while the page scrolls, one in the page moves along
  const follow = (e) => {
    if (root.contains(e.target) || !anchor.isConnected) return;
    root.style.top = `${anchor.getBoundingClientRect().top + offset + window.scrollY}px`;
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(root);
  window.addEventListener("scroll", follow, true);
  window.addEventListener("resize", place);
  return () => { ro.disconnect(); window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", place); };
}

function trapTab(e, root) {
  const items = [...root.querySelectorAll("button:not([disabled]), input, [tabindex='0']")].filter((x) => x.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/** Arrow-key navigation for role=menu lists. */
export function menuKeys(menu) {
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll("[role=menuitem]:not([disabled]), [role=menuitemcheckbox]")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
  });
}

let toastTimer = null;
/** Short status message (role=status), e.g. "Added to Focus." */
export function toast(text, { error = false } = {}) {
  let el = document.getElementById(`${cfg.prefix}-toast`);
  if (!el) { el = h("div", { id: `${cfg.prefix}-toast`, role: "status", "aria-live": "polite" }); document.body.append(el); }
  el.textContent = text;
  el.dataset.error = error ? "true" : "";
  el.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-on"), 3200);
}
