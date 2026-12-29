// Shared chart pieces for every tool (look: bundle.css "Charts"). Nothing here holds text: labels and formatted
// values come from the caller.
//   areaPath / barFill   fills: always a gradient, opaque at the value, fading towards the baseline
//   chartTip, tipOn      the one tooltip (hover, tap, keyboard focus)
//   mark                 a segment that can be picked: tooltip, click/Enter, selected and dimmed state
//   scrub                crosshair for lines: snaps to the nearest point, arrow keys, Enter picks
//   sparkline            small interactive trend graph for key figures and list rows
//   crossFilter          the selection that all charts of a view share
const NS = "http://www.w3.org/2000/svg";
let seq = 0;

/** Order in which series take the --chart-N colors: neighbors stay apart, also for color-blind people. */
export const CHART_ORDER = [1, 3, 6, 2, 4, 5, 7];

export function svgEl(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}

function addGradient(svg, cls, color) {
  const id = `m-grad-${++seq}`;
  let defs = svg.querySelector(":scope > defs");
  if (!defs) { defs = svgEl("defs"); svg.prepend(defs); }
  defs.append(svgEl("linearGradient", { id, class: cls, x1: 0, y1: 0, x2: 0, y2: 1, style: color ? `--c: ${color}` : null }, svgEl("stop", { offset: 0 }), svgEl("stop", { offset: 1 })));
  return `url(#${id})`;
}

/** Returns the area <path> for path data d and adds its gradient to svg's <defs>. Append the path yourself. */
export function areaPath(svg, d, cls = "") {
  return svgEl("path", { d, class: ("m-area " + cls).trim(), fill: addGradient(svg, "m-area-grad") });
}

/** Fill for upright bars in a token color, e.g. barFill(svg, "var(--chart-1)"); one call per color and svg. */
export const barFill = (svg, color) => addGradient(svg, "m-bar-grad", color);

// ── tooltip ─────────────────────────────────────────────────────────────────
let tip = null, tipOwner = null;
const drop = () => chartTip.hide();
function tipBox() {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "m-charttip";
    tip.setAttribute("role", "status");
    window.addEventListener("scroll", drop, { capture: true, passive: true });
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") drop(); });
    document.addEventListener("pointerdown", (e) => { if (tipOwner && !tipOwner.contains(e.target)) drop(); }, true);
  }
  const host = document.fullscreenElement || document.body;
  if (tip.parentNode !== host) host.append(tip);
  return tip;
}
const div = (cls, text) => { const n = document.createElement("div"); n.className = cls; if (text != null) n.textContent = text; return n; };

export const chartTip = {
  /** content { title, rows: [{ color?, label, value }], note }; x, y = point in the window the tooltip stands above. */
  show(owner, content, x, y) {
    const box = tipBox();
    tipOwner = owner;
    const rows = (content.rows || []).filter(Boolean).map((r) => {
      const row = div("m-charttip-row"), key = document.createElement("i"), label = document.createElement("span"), value = document.createElement("b");
      if (r.color) key.style.background = r.color; else key.hidden = true;
      label.textContent = r.label || ""; value.textContent = r.value;
      row.append(key, value, label);
      return row;
    });
    box.replaceChildren(...[content.title ? div("m-charttip-title", content.title) : null, ...rows, content.note ? div("m-charttip-note", content.note) : null].filter(Boolean));
    box.setAttribute("data-on", "");
    const w = box.offsetWidth, h = box.offsetHeight, gap = 14;
    const left = Math.min(Math.max(8, x - w / 2), document.documentElement.clientWidth - w - 8);
    const top = y - h - gap < 8 ? y + gap : y - h - gap;
    box.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  },
  hide(owner) { if (!tip || (owner && owner !== tipOwner)) return; tip.removeAttribute("data-on"); tipOwner = null; },
};

// an owner that a redraw took away can no longer send pointerleave
const watch = (el) => { const run = () => { if (tipOwner !== el) return; if (!el.isConnected) return drop(); requestAnimationFrame(run); }; requestAnimationFrame(run); };

/** Tooltip on one mark: get() returns the content. Mouse and pen follow the pointer, a tap keeps it open, focus shows it at the mark. */
export function tipOn(el, get) {
  const at = (e) => { chartTip.show(el, get(), e.clientX, e.clientY); };
  el.addEventListener("pointerenter", (e) => { at(e); watch(el); });
  el.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") at(e); });
  el.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") chartTip.hide(el); });
  el.addEventListener("focus", () => { if (!el.matches(":focus-visible")) return; const r = el.getBoundingClientRect(); chartTip.show(el, get(), r.left + r.width / 2, r.top); watch(el); });
  el.addEventListener("blur", () => chartTip.hide(el));
  return el;
}

/**
 * Makes el (svg or HTML) a chart segment. key identifies it after a redraw (keyboard focus stays on it),
 * tip() is its tooltip, label the name for screen readers, on = picked, off = another one is picked (dimmed), pick() toggles it.
 */
export function mark(el, { key, tip: get, label, on = false, off = false, pick = null, focus = true }) {
  el.classList.add("m-datum");
  if (key != null) el.setAttribute("data-mark", key);
  el.toggleAttribute("data-on", on);
  el.toggleAttribute("data-dim", off);
  if (get) tipOn(el, get);
  if (label) el.setAttribute("aria-label", label);
  if (focus) el.setAttribute("tabindex", "0");
  if (pick) {
    el.setAttribute("data-pick", "");
    if (focus) { el.setAttribute("role", "button"); el.setAttribute("aria-pressed", String(on)); }
    const run = () => runPick(el, key, pick);
    el.addEventListener("click", run);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } });
  } else if (focus) el.setAttribute("role", "img");
  return el;
}
/** Runs a pick and leaves the segment where it was: same place in the window, keyboard focus still on it. */
function runPick(el, key, pick) {
  const root = el.closest("main") || document.body, again = document.activeElement === el, top = el.getBoundingClientRect().top;
  pick();
  if (key == null) return;
  queueMicrotask(() => {       // charts that wait for their size draw in a microtask too
    const next = [...root.querySelectorAll("[data-mark]")].find((n) => n.getAttribute("data-mark") === key);
    if (!next) return;
    let box = next.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    (box || document.scrollingElement).scrollBy({ top: next.getBoundingClientRect().top - top, behavior: "instant" });
    if (again) next.focus({ preventScroll: true });
  });
}

/**
 * Crosshair over a line chart. points [{ x, y (or list of y) }] in svg units, box { left, right, top, bottom }.
 * tip(i) is the tooltip, pick(i) a click or Enter, label the name for screen readers. focus: false inside a button.
 */
export function scrub(svg, points, box, { tip: get, pick = null, label = "", key = null, focus = true, color = null }) {
  if (!points.length) return;
  const line = svgEl("line", { class: "m-chart-cross", y1: box.top, y2: box.bottom });
  const dots = [points[0].y].flat().map((_, i) => svgEl("circle", { class: "m-chart-hot", r: 4.5, style: color ? `--c: ${[color].flat()[i]}` : null }));
  const g = svgEl("g", { class: "m-chart-scrub", "aria-hidden": "true" }, line, dots);
  const hit = svgEl("rect", { x: box.left, y: box.top, width: Math.max(0, box.right - box.left), height: Math.max(0, box.bottom - box.top), class: "m-chart-hit" });
  if (pick) hit.setAttribute("data-pick", "");
  if (key != null) hit.setAttribute("data-mark", key);
  svg.append(g, hit);
  let cur = -1;
  const show = (i) => {
    cur = i;
    const p = points[i], ys = [p.y].flat();
    line.setAttribute("x1", p.x); line.setAttribute("x2", p.x);
    dots.forEach((d, k) => { d.setAttribute("cx", p.x); d.setAttribute("cy", ys[k]); });
    g.setAttribute("data-on", "");
    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    chartTip.show(hit, get(i), r.left + (p.x / vb.width) * r.width, r.top + (Math.min(...ys) / vb.height) * r.height);
  };
  const hide = () => { cur = -1; g.removeAttribute("data-on"); chartTip.hide(hit); };
  const nearest = (e) => {
    const r = svg.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * svg.viewBox.baseVal.width;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(points[best].x - x)) best = i; });
    return best;
  };
  hit.addEventListener("pointermove", (e) => show(nearest(e)));
  hit.addEventListener("pointerdown", (e) => show(nearest(e)));
  hit.addEventListener("pointerenter", () => watch(hit));
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") hide(); });
  document.addEventListener("pointerdown", function away(e) { if (!hit.isConnected) return document.removeEventListener("pointerdown", away, true); if (e.target !== hit) hide(); }, true);
  const run = (i) => runPick(hit, key, () => pick(i));
  if (pick) hit.addEventListener("click", (e) => run(nearest(e)));
  if (focus) {
    hit.setAttribute("tabindex", "0");
    hit.setAttribute("role", pick ? "button" : "img");
    if (label) hit.setAttribute("aria-label", label);
    hit.addEventListener("focus", () => { if (hit.matches(":focus-visible")) { show(cur < 0 ? points.length - 1 : cur); watch(hit); } });
    hit.addEventListener("blur", hide);
    hit.addEventListener("keydown", (e) => {
      const to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: points.length - 1 }[e.key];
      if (to != null) { e.preventDefault(); show(Math.min(points.length - 1, Math.max(0, to))); }
      else if (pick && (e.key === "Enter" || e.key === " ") && cur >= 0) { e.preventDefault(); run(cur); }
    });
  }
}

/**
 * Small trend graph: line, gradient area, dot at the newest (or picked) value; hover shows each value.
 * points [{ v, x? (number, e.g. a time), title, text }], oldest first; fewer than two return null.
 * color/area = tokens (default: teal, the area in the color of the line). label: name for screen readers; without
 * one the graph is decoration (its values must then be readable elsewhere). focus only outside of buttons.
 */
export function sparkline(points, { label = "", color = null, area = null, sel = -1, pick = null, focus = false, key = null, cls = "" } = {}) {
  if (points.length < 2) return null;
  const box = document.createElement("span");
  box.className = `m-spark ${cls}`.trim();
  if (color) { box.style.setProperty("--c", color); box.style.setProperty("--m-area", area || color); }
  let last = "";
  const draw = () => {
    const w = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
    if (!w || !H || `${w}x${H}` === last) return;
    last = `${w}x${H}`;
    const pad = 5, vs = points.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
    const xs = points.map((p, i) => p.x ?? i), x0 = xs[0], x1 = xs[xs.length - 1];
    const pts = points.map((p, i) => ({ x: pad + ((xs[i] - x0) / (x1 - x0 || 1)) * (w - 2 * pad), y: hi === lo ? H / 2 : H - pad - 3 - ((p.v - lo) / (hi - lo)) * (H - 2 * pad - 3) }));
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
    const svg = svgEl("svg", { viewBox: `0 0 ${w} ${H}`, width: w, height: H, ...(label ? { role: focus ? "group" : "img", "aria-label": label } : { "aria-hidden": "true" }) });
    svg.append(areaPath(svg, `${d}L${pts[pts.length - 1].x.toFixed(1)} ${H}L${pts[0].x.toFixed(1)} ${H}Z`), svgEl("path", { d, class: "m-chart-line" }));
    const end = pts[sel] || pts[pts.length - 1];
    svg.append(svgEl("circle", { cx: end.x, cy: end.y, r: sel >= 0 ? 4 : 3, class: "m-chart-end" }));
    scrub(svg, pts, { left: 0, right: w, top: 0, bottom: H }, { tip: (i) => ({ title: points[i].title, rows: [{ value: points[i].text, label: points[i].label }] }), pick, focus, label, key });
    box.replaceChildren(svg);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(draw).observe(box);
  queueMicrotask(draw);
  return box;
}

/**
 * The selection all charts of a view share: one picked value per dimension ("month", "category" …). A chart
 * shows the data filtered by every other dimension and marks its own pick; onChange redraws the view.
 */
export function crossFilter(onChange = () => {}) {
  const sel = new Map();
  return {
    get: (dim) => sel.get(dim)?.key ?? null,
    data: (dim) => sel.get(dim)?.data,
    on: (dim, key) => sel.get(dim)?.key === key,
    off: (dim, key) => sel.has(dim) && sel.get(dim).key !== key,
    /** Picks key, or gives it free when it is picked already. label = text of the chip. */
    toggle(dim, key, label, data) { if (sel.get(dim)?.key === key) sel.delete(dim); else sel.set(dim, { key, label, data }); chartTip.hide(); onChange(); },
    drop(dim) { return sel.delete(dim); },
    clear() { if (!sel.size) return; sel.clear(); onChange(); },
    get size() { return sel.size; },
    /** [[label, onRemove]] for the bar above the charts (class m-xf, stays in sight below the header): filterChips() of viewbar.js. */
    chips: () => [...sel].map(([dim, s]) => [s.label, () => { sel.delete(dim); onChange(); }]),
  };
}
