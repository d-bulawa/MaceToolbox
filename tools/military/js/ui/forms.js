// Small form pieces shared by the modules (big tap targets for gloves): quantity stepper, select from pairs,
// armed delete button (first tap arms, second acts; no confirm()).
import { h, icon } from "./dom.js";
import { t } from "../i18n.js";

/** Stepper − value + (m-stepper) with a bigger hit area; returns { el, get value() }. */
export function stepper(value, { min = 0, max = 99999, label = "" } = {}) {
  const input = h("input", { type: "number", inputmode: "numeric", min, max, value, "aria-label": label });
  const set = (v) => { input.value = String(Math.max(min, Math.min(max, Math.round(Number(v) || 0)))); };
  const el = h("div", { class: "m-stepper mi-stepper" },
    h("button", { type: "button", "aria-label": t("Less"), onclick: () => set(Number(input.value) - 1) }, icon("minus", { cls: "" })),
    input,
    h("button", { type: "button", "aria-label": t("More"), onclick: () => set(Number(input.value) + 1) }, icon("plus", { cls: "" })));
  input.addEventListener("change", () => set(input.value));
  return { el, input, get value() { return Math.max(min, Math.min(max, Math.round(Number(input.value) || 0))); } };
}

/** <select class="m-select"> from [[value, label]]; label already translated. */
export function selectEl(options, value, attrs = {}) {
  return h("select", { class: "m-select", ...attrs }, options.map(([v, text]) => h("option", { value: v, selected: String(v) === String(value) || null }, text)));
}

/** Delete button that arms on the first tap and acts on the second. */
export function armedButton(label, armedLabel, onConfirm, { cls = "" } = {}) {
  let timer = null;
  const b = h("button", { type: "button", class: `m-btn mi-danger ${cls}`.trim(), "data-variant": "ghost" }, icon("trash", { cls: "" }), h("span", {}, label));
  b.addEventListener("click", () => {
    if (b.dataset.armed) { clearTimeout(timer); delete b.dataset.armed; onConfirm(); return; }
    b.dataset.armed = "true"; b.querySelector("span").textContent = armedLabel;
    timer = setTimeout(() => { delete b.dataset.armed; b.querySelector("span").textContent = label; }, 4000);
  });
  return b;
}

/** Keep the focused control (data-fk) focused across a re-render of root, with its caret and selection (without
 *  them the new input starts with the caret at the front and every key lands left: "hose" became "esoh"). */
export function keepFocus(root, render) {
  const el = document.activeElement?.closest?.("[data-fk]");
  const key = el?.dataset.fk;
  let sel = null;
  try { if (el && typeof el.selectionStart === "number") sel = [el.selectionStart, el.selectionEnd, el.selectionDirection]; } catch { /* no selection on this type */ }
  render();
  if (!key) return;
  const next = root.querySelector(`[data-fk="${CSS.escape(key)}"]`);
  if (!next) return;
  next.focus({ preventScroll: true });
  try { if (sel && typeof next.setSelectionRange === "function") next.setSelectionRange(...sel); } catch { /* type without selection */ }
}
