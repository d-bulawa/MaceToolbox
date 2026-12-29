// The picture of a set: a drawn one (brick build in the color of its first tag) that is always there, and LEGO's box
// picture on top as soon as it has loaded. Nothing of LEGO's is stored in this repository.
import { h, icon } from "./dom.js";
import { mainTag } from "../model/tags.js";

/** A little pile of bricks, wider for bigger sets; one shape per set number. */
function pile(set) {
  const seed = [...set.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rows = set.pieces > 700 ? 4 : set.pieces > 250 ? 3 : 2;
  const out = [];
  for (let r = 0; r < rows; r++) {
    const n = rows + 1 - r, w = 40, y = 150 - r * 22, x0 = 160 - (n * w) / 2 + (((seed >> r) & 1) ? 0 : 4);
    for (let i = 0; i < n; i++) {
      const x = x0 + i * w, shade = ((seed >> (r * 3 + i)) & 3) + 1;
      out.push(`<g class="lg-b${shade}"><rect x="${x + 7}" y="${y - 6}" width="10" height="7" rx="1.5"/><rect x="${x + 23}" y="${y - 6}" width="10" height="7" rx="1.5"/><rect x="${x + 0.75}" y="${y}" width="${w - 1.5}" height="20.5" rx="2"/></g>`);
    }
  }
  return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="lg-plate" x="50" y="171" width="220" height="8" rx="2"/>${out.join("")}</svg>`;
}

export function picture(app, set, { cls = "" } = {}) {
  const tag = mainTag(set), art = h("div", { class: "lg-art" });
  art.innerHTML = pile(set);
  art.append(h("span", { class: "lg-artico" }, icon(tag.icon)));
  const el = h("div", { class: `lg-pic ${cls}`.trim(), "aria-hidden": "true" }, art);
  el.style.setProperty("--cat", `var(--chart-${tag.color})`);
  const show = () => app.transport.image(set.id, set).then((src) => {
    const img = h("img", { alt: "", decoding: "async", referrerpolicy: "no-referrer", onload: () => el.setAttribute("data-photo", ""), onerror: () => img.remove() });
    img.src = src;
    el.append(img);
  }).catch(() => { /* the drawn picture stays */ });
  // only what comes near the screen is loaded
  const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); show(); } }, { rootMargin: "300px" });
  io.observe(el);
  return el;
}
