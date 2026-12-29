// DOM helpers and the icons of Mace Lego (24px grid, stroke, currentColor). The user is a child who cannot read yet:
// every action and tag has a picture of its own, the text next to it is for the grown-ups.

import { h, clear } from "../../../shared/dom.js";
export { h, clear };

export const isPhone = () => window.matchMedia("(max-width: 760px)").matches;

const PATHS = {
  // interface
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M20 12H4M11 5l-7 7 7 7"/>',
  next: '<path d="M4 12h16M13 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  file: '<path d="M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14l3 3 3-3"/>',
  pencil: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5"/>',
  erase: '<path d="M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M10.5 7.5v6M7.5 10.5h6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  unzoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M7.5 10.5h6"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14" stroke-dasharray="2 2.4"/>',
  sync: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4"/>',
  heart: '<path d="M12 20.5C5 15.5 3 12 3 8.8A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 9 2.2c0 3.2-2 6.7-9 11.7z"/>',
  star: '<path d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"/>',
  book: '<path d="M12 6C9.5 4.3 6.5 4 3 4.5v14c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5v-14C17.5 4 14.5 4.3 12 6zM12 6v14"/>',
  nobook: '<path d="M12 6C9.5 4.3 6.5 4 3 4.5v14c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5v-14C17.5 4 14.5 4.3 12 6zM12 6v14M3 22 21 2"/>',
  bricks: '<path d="M3 13h9v7H3zM12 13h9v7h-9zM7.5 6h9v7h-9zM9.5 6V4h2v2M12.5 6V4h2v2"/>',
  brick: '<path d="M3 9h18v10H3zM5.5 9V6h4v3M14.5 9V6h4v3"/>',
  age: '<path d="M4 20h16v-7H4zM4 16c2 1.5 3.3 1.5 5.3 0 2 1.5 3.3 1.5 5.4 0 2 1.5 3.3 1.5 5.3 0M8 13v-3M12 13v-3M16 13v-3M8 6.5v.01M12 6.5v.01M16 6.5v.01"/>',
  year: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>',
  hash: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M4 15h16"/>',
  abc: '<path d="m3 17 4-10 4 10M4.5 13.5h5M14 7v10h3.5a2.8 2.8 0 0 0 0-5.5H14h3a2.2 2.2 0 0 0 0-4.5z"/>',
  small: '<path d="M7 12h10v7H7zM10 12V9.5h4V12"/>',
  medium: '<path d="M6 14h12v6H6zM6 8h12v6H6zM10 8V5.5h4V8"/>',
  big: '<path d="M4 16h16v5H4zM4 11h16v5H4zM4 6h16v5H4zM6.5 6V3.5h4V6M13.5 6V3.5h4V6"/>',
  sad: '<circle cx="12" cy="12" r="9"/><path d="M8.5 16.5c2-2.3 5-2.3 7 0M9 9.5v.01M15 9.5v.01"/>',
  all: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  // tags
  police: '<path d="M4 9.5C4 6 7.5 4 12 4s8 2 8 5.5l-2 3.5H6zM6 13v2c2 1.3 4 2 6 2s4-.7 6-2v-2M12 6.5l.9 1.7 1.9.2-1.4 1.3.4 1.8L12 10.6l-1.8.9.4-1.8-1.4-1.3 1.9-.2zM8 17.5 9.5 21h5l1.5-3.5"/>',
  fire: '<path d="M12 21c-4 0-6.5-2.7-6.5-6.3C5.5 10 10 8.5 10 3c4 1.7 5 4.5 4.8 7 1-.4 1.6-1.2 1.7-2.3 1.4 1.7 2 4 2 6.3C18.5 18 16 21 12 21zM12 21c-1.7 0-2.8-1.2-2.8-2.8 0-2 1.8-2.5 2.8-4.7 1 2.2 2.8 2.7 2.8 4.7 0 1.6-1.1 2.8-2.8 2.8z"/>',
  cars: '<path d="M3 16v-4l3-1 2-4h8l3 4 2 1v4zM8 7v4h11M13 7v4"/><circle cx="7.5" cy="16.5" r="2.2"/><circle cx="16.5" cy="16.5" r="2.2"/>',
  trains: '<path d="M4 17V9h8V5h7v12zM12 9h7M14 7h3M6 9V5h3v4"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="15.5" cy="17.5" r="2"/>',
  planes: '<path d="M10.5 13.5 3 11l1.5-1.5 8 1 4-4.5c1-1 2.5-1.5 3-1s0 2-1 3l-4.5 4 1 8L13.5 21l-2.5-7.5-3.5 3V19l-1.5 1-1-3-3-1 1-1.5h2.5z"/>',
  space: '<path d="M12 2.5c3.5 2.5 4.5 6 4.5 9.5v4h-9v-4c0-3.5 1-7 4.5-9.5zM7.5 11 4 15v4l3.5-3M16.5 11l3.5 4v4l-3.5-3M10 19v2.5M14 19v2.5M12 19v1"/><circle cx="12" cy="9.5" r="1.8"/>',
  ships: '<path d="M2.5 15h19l-3 5.5h-13zM6 15v-4h12v4M9 11V7.5h6V11M12 7.5V4"/>',
  animals: '<path d="M12 12c-2.8 0-5 2.7-5 5 0 1.6 1.2 2.5 2.5 2.5 1 0 1.7-.5 2.5-.5s1.5.5 2.5.5c1.3 0 2.5-.9 2.5-2.5 0-2.3-2.2-5-5-5z"/><ellipse cx="5.5" cy="11.5" rx="1.7" ry="2.2"/><ellipse cx="9.3" cy="6.8" rx="1.7" ry="2.3"/><ellipse cx="14.7" cy="6.8" rx="1.7" ry="2.3"/><ellipse cx="18.5" cy="11.5" rx="1.7" ry="2.2"/>',
  heroes: '<path d="M9 5V3h6v2M6 5h12v12H6zM9 17v3h6v-3M9.5 9.5v.01M14.5 9.5v.01M9 12.5c1.8 1.7 4.2 1.7 6 0"/>',
  houses: '<path d="M3 11 12 4l9 7M5.5 9.5V20h13V9.5M10 20v-5.5h4V20"/>',
  crook: '<path d="M5.5 9.5C5.5 5.8 8.2 3 12 3s6.5 2.8 6.5 6.5M4 9.5h16v4.5c-2.5 1.8-5.5 1.2-8-1-2.5 2.2-5.5 2.8-8 1zM6 15.3c.8 3.4 3 5.7 6 5.7s5.2-2.3 6-5.7M10 18c1.3.8 2.7.8 4 0"/><circle cx="8.3" cy="11.7" r=".9"/><circle cx="15.7" cy="11.7" r=".9"/>',
  tag: '<path d="M3.5 4h8l9 9-7.5 7.5-9.5-9.5z"/><circle cx="8" cy="8.5" r="1.4"/>',
  other: '<path d="M3 9h18v10H3zM5.5 9V6h4v3M14.5 9V6h4v3"/>',
};

const NS = "http://www.w3.org/2000/svg";
export function icon(name, cls = "lg-ico") {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  if (cls) svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = PATHS[name] || "";
  return svg;
}

/** Round icon button (m-circle). */
export function iconButton(name, label, onClick, attrs = {}) {
  const { class: cls = "", ...rest } = attrs;
  return h("button", { type: "button", class: `m-circle ${cls}`.trim(), "aria-label": label, title: label, onclick: onClick, ...rest }, icon(name, ""));
}

/** Segmented choice with pictures: options [[value, label, icon name]]. */
export function iconSeg(options, value, onPick, label) {
  const el = h("div", { class: "lg-seg", role: "group", "aria-label": label });
  const draw = (v) => el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(v))));
  for (const [v, text, ic] of options) el.append(h("button", { type: "button", dataset: { v }, onclick: () => { draw(v); onPick(v); } }, icon(ic), h("span", {}, text)));
  draw(value);
  return el;
}
