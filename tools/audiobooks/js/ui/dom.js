// DOM helpers and the interface icons (24px grid, stroke 1.9, currentColor).
import { h, clear } from "../../../shared/dom.js";

export { h, clear };

const PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>',
  back15: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Inter, sans-serif">15</text>',
  fwd30: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Inter, sans-serif">30</text>',
  prev: '<path d="M6 5v14"/><path d="M19 5 9 12l10 7z" fill="currentColor"/>',
  next: '<path d="M18 5v14"/><path d="M5 5l10 7-10 7z" fill="currentColor"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  merge: '<path d="M6 4v5a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6M18 4v5a6 6 0 0 1-3 5.2"/><path d="m3 7 3-3 3 3"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  child: '<circle cx="12" cy="6" r="3"/><path d="M8 21v-6l-3-3 2-2 3 2h4l3-2 2 2-3 3v6"/>',
  done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  speaker: '<rect x="6" y="3" width="12" height="18" rx="3"/><circle cx="12" cy="14" r="3"/><path d="M12 7h.01"/>',
};

const NS = "http://www.w3.org/2000/svg";
export function icon(name, { size, label, cls = "ab-ico" } = {}) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  if (size) { svg.style.width = `${size}px`; svg.style.height = `${size}px`; }
  if (label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); }
  else svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = PATHS[name] || "";
  return svg;
}

/** Round icon button (m-circle). size: "sm" | "xs" | undefined. */
export function iconButton(name, label, onClick, { size, cls = "", expanded, pressed } = {}) {
  const b = h("button", { type: "button", class: `m-circle ${cls}`.trim(), "aria-label": label, title: label, onclick: onClick, "data-size": size || null });
  if (expanded != null) b.setAttribute("aria-expanded", String(expanded));
  if (pressed != null) b.setAttribute("aria-pressed", String(pressed));
  b.append(icon(name, { cls: "" }));
  return b;
}

/** Segmented control (m-seg): options [[value, label]], onPick(value). */
export function seg(options, value, onPick, label) {
  const el = h("div", { class: "m-seg", role: "group", "aria-label": label });
  const draw = (v) => el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(v))));
  for (const [v, text] of options) el.append(h("button", { type: "button", dataset: { v: String(v) }, text, onclick: () => { draw(v); onPick(v); } }));
  draw(value);
  return el;
}

/** Switch (m-switch) with a label row. */
export function switchRow(label, on, onChange, cls = "ab-prow") {
  const sw = h("button", { type: "button", class: "m-switch", role: "switch", "aria-checked": String(!!on), "aria-label": label,
    onclick: () => { const v = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(v)); onChange(v); } });
  return h("div", { class: `m-row ${cls}` }, h("span", { text: label }), sw);
}

/** Cover image or a gradient placeholder with initials. */
export function cover(url, title, cls = "ab-cover") {
  const box = h("span", { class: cls });
  const ph = h("span", { class: "ab-coverph m-grad", "aria-hidden": "true", text: (title || "?").replace(/^(der|die|das|the)\s+/i, "").slice(0, 1).toUpperCase() });
  box.append(ph);
  if (url) {
    const img = h("img", { alt: "", decoding: "async", loading: "lazy", draggable: "false", src: url });
    img.dataset.loading = "";
    img.addEventListener("load", () => { delete img.dataset.loading; ph.remove(); });
    img.addEventListener("error", () => img.remove());
    box.append(img);
  }
  return box;
}

export const isPhone = () => window.matchMedia("(max-width: 760px)").matches;
