// The scratch map: a world map (Natural Earth projection, SVG) covered in foil. What the visible people have
// visited is scratched free in their colour (several people: diagonal stripes of their colours), per country,
// region (admin-1) or city (a small circle). Wheel/pinch zoom around the pointer, drag to pan, +/- buttons,
// arrow keys. Hover shows a tooltip, a click selects a country, region or city (app.select). New places are
// revealed with a short scratching animation (reveal()).

import { h, clear, svgEl, iconButton, personDot } from "./dom.js";
import { loadRegions, regionAt, countryName, regionLabel } from "../model/geo.js";
import { scratchIndex, peopleKey, cityKey } from "../model/scratch.js";
import { t, tn, getLang } from "../i18n.js";

const MAX_ZOOM = 60;
const CITY_KM = 25;

export function mountMap(app, host) {
  const { proj, geo } = app;
  const { countries } = geo;
  const W = proj.width, H = proj.height;
  const lang = getLang();

  // ── static layers ──
  const svg = svgEl("svg", { class: "tv-map", tabindex: "0", role: "application", "aria-label": t("World Map: drag to move, scroll or pinch to zoom, click a place for details"), preserveAspectRatio: "xMidYMid meet" });
  const defs = svgEl("defs");
  const foil = svgEl("linearGradient", { id: "tv-foil", gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: W * 0.7, y2: H * 1.4 });
  [[0, "tv-f1"], [0.22, "tv-f2"], [0.4, "tv-f3"], [0.52, "tv-f2"], [0.7, "tv-f1"], [0.86, "tv-f3"], [1, "tv-f2"]].forEach(([o, c]) => foil.append(svgEl("stop", { offset: o, class: c })));
  const grain = svgEl("pattern", { id: "tv-grain", patternUnits: "userSpaceOnUse", width: 2.2, height: 2.2, patternTransform: "rotate(-32)" });
  grain.append(svgEl("rect", { class: "tv-grainline", x: 0, y: 0, width: 0.5, height: 2.2 }));
  defs.append(foil, grain);

  const landD = countries.features.map((f) => proj.path(f) || "").join("");
  const pathOf = new Map(); // country id → d
  for (const f of countries.features) pathOf.set(f.id, (pathOf.get(f.id) || "") + (proj.path(f) || ""));

  const ocean = svgEl("path", { class: "tv-ocean", d: proj.sphere });
  const land = svgEl("path", { class: "tv-land", d: landD });
  const landGrain = svgEl("path", { class: "tv-landgrain", d: landD });
  const revealed = svgEl("g", { class: "tv-revealed" });
  const regionBorders = svgEl("path", { class: "tv-rborders" });
  const borders = svgEl("path", { class: "tv-borders", d: proj.path(countries.borders) });
  const hit = svgEl("g", { class: "tv-hit" });
  for (const [id, d] of pathOf) hit.append(svgEl("path", { d, "data-id": id }));
  const cityLayer = svgEl("g", { class: "tv-cities" });
  const selLayer = svgEl("g", { class: "tv-sel" });
  const homeLayer = svgEl("g", { class: "tv-homelayer" });
  const fxLayer = svgEl("g", { class: "tv-fx" });
  const outline = svgEl("path", { class: "tv-outline", d: proj.sphere });
  svg.append(defs, ocean, land, landGrain, revealed, regionBorders, borders, hit, cityLayer, selLayer, homeLayer, fxLayer, outline);

  const tip = h("div", { class: "tv-tip", role: "tooltip", hidden: true });
  const status = h("div", { class: "tv-mapstatus", "aria-live": "polite" });
  const zoomLevel = h("div", { class: "m-zoom-level", "aria-hidden": "true" }, "1×");
  const zoom = h("div", { class: "m-zoom tv-zoom" },
    iconButton("plus", t("Zoom In"), () => zoomBy(1.8)),
    zoomLevel,
    iconButton("minus", t("Zoom Out"), () => zoomBy(1 / 1.8)),
    iconButton("target", t("Show Whole World"), () => { k = 1; cx = W / 2; cy = H / 2; apply(); }),
    app.full.button());
  zoom.querySelectorAll(".m-circle").forEach((b) => b.setAttribute("data-size", "sm"));
  const stage = h("div", { class: "tv-stage" }, svg, tip, zoom, status);
  clear(host, stage);

  // ── view box ──
  let k = 1, cx = W / 2, cy = H / 2, box = { w: 1, h: 1 }, vb = { x: 0, y: 0, w: W, h: H };
  function measure() { const r = svg.getBoundingClientRect(); box = { w: Math.max(1, r.width), h: Math.max(1, r.height), left: r.left, top: r.top }; }
  const base = () => { const a = box.h / box.w; return a > H / W ? { w: W, h: W * a } : { w: H / a, h: H }; };
  const ppu = () => box.w / vb.w;   // screen pixels per map unit
  function apply() {
    const b = base();
    k = Math.min(MAX_ZOOM, Math.max(1, k));
    const w = b.w / k, hh = b.h / k;
    // keep the map in view: the centre stays on the map, and at zoom 1 it is centred
    cx = w >= W ? W / 2 : Math.min(W - w / 2, Math.max(w / 2, cx));
    cy = hh >= H ? H / 2 : Math.min(H - hh / 2, Math.max(hh / 2, cy));
    vb = { x: cx - w / 2, y: cy - hh / 2, w, h: hh };
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    zoomLevel.textContent = `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}×`;
    scaleDetails();
  }
  function toMap(px, py) { return { x: vb.x + ((px - box.left) / box.w) * vb.w, y: vb.y + ((py - box.top) / box.h) * vb.h }; }
  function zoomAt(f, px, py) {
    const before = toMap(px, py);
    k *= f;
    k = Math.min(MAX_ZOOM, Math.max(1, k));
    const b = base(), w = b.w / k, hh = b.h / k;
    cx = before.x - ((px - box.left) / box.w - 0.5) * w;
    cy = before.y - ((py - box.top) / box.h - 0.5) * hh;
    apply();
  }
  function zoomBy(f) { measure(); zoomAt(f, box.left + box.w / 2, box.top + box.h / 2); }

  // sizes that should stay the same on screen: stripes, city circles, home marker
  const patterns = new Map();
  function scaleDetails() {
    const p = ppu();
    const s = 3.2 / p;
    for (const pat of patterns.values()) {
      const n = pat.childElementCount;
      pat.setAttribute("width", s * n); pat.setAttribute("height", s * n);
      [...pat.children].forEach((r, i) => { r.setAttribute("x", s * i); r.setAttribute("width", s); r.setAttribute("height", s * n); });
    }
    const kmUnits = (CITY_KM / 111.2) * (W / 360) * 0.87;
    const r = Math.max(kmUnits, 5.5 / p);
    cityLayer.querySelectorAll("circle").forEach((c) => c.setAttribute("r", r));
    selLayer.querySelectorAll("circle").forEach((c) => c.setAttribute("r", r + 2.5 / p));
    homeLayer.querySelectorAll("circle").forEach((c, i) => c.setAttribute("r", (i ? 2 : 6) / p));
    grain.setAttribute("width", 2.2 / Math.sqrt(k)); grain.setAttribute("height", 2.2 / Math.sqrt(k));
    grain.firstChild.setAttribute("width", 0.5 / Math.sqrt(k)); grain.firstChild.setAttribute("height", 2.2 / Math.sqrt(k));
  }

  // ── fills ──
  let order = new Map(), people = new Map();
  function fillFor(set) {
    const ids = [...set];
    if (ids.length === 1) return `var(--chart-${people.get(ids[0])?.color || 1})`;
    const key = peopleKey(set, order);
    const id = `tv-pat-${key.replace(/[^\w+]/g, "").replace(/\+/g, "-")}`;
    if (!patterns.has(id)) {
      const pat = svgEl("pattern", { id, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
      key.split("+").forEach((pid) => { const r = svgEl("rect", { y: 0 }); r.style.fill = `var(--chart-${people.get(pid)?.color || 1})`; pat.append(r); });
      defs.append(pat);
      patterns.set(id, pat);
    }
    return `url(#${id})`;
  }

  // ── content ──
  let idx = null, level = "country", regions = null, regionPath = new Map(), regionMesh = null;
  function regionD(id) {
    if (!regionPath.has(id)) { const f = regions?.byId.get(id); regionPath.set(id, f ? proj.path(f) || "" : ""); }
    return regionPath.get(id);
  }

  function render() {
    const st = app.state.get();
    level = st.level;
    people = new Map(app.people().map((p) => [p.id, p]));
    order = new Map(app.people().map((p, i) => [p.id, i]));
    idx = scratchIndex(app.visits());
    revealed.replaceChildren(); cityLayer.replaceChildren();
    svg.dataset.level = level;
    if (level === "country") {
      for (const [iso, e] of idx.countries) { const d = pathOf.get(iso); if (d) { const p = svgEl("path", { d, "data-id": iso }); p.style.fill = fillFor(e.people); revealed.append(p); } }
    } else if (level === "region") {
      if (!regions) {
        status.textContent = t("Loading regions…");
        loadRegions().then((r) => { regions = r; status.textContent = ""; if (app.state.get().level === "region") render(); }).catch(() => { status.textContent = t("Regions could not be loaded."); });
      } else {
        if (!regionMesh) regionMesh = proj.path(regions.borders) || "";
        for (const [id, e] of idx.regions) { const d = regionD(id); if (d) { const p = svgEl("path", { d, "data-region": id }); p.style.fill = fillFor(e.people); revealed.append(p); } }
      }
    } else {
      for (const [key, e] of idx.cities) {
        const xy = proj.projection([e.place.lon, e.place.lat]);
        if (!xy) continue;
        const c = svgEl("circle", { cx: xy[0], cy: xy[1], r: 1, "data-city": key, class: "tv-city" });
        c.style.fill = fillFor(e.people);
        cityLayer.append(c);
      }
    }
    regionBorders.setAttribute("d", level === "region" && regionMesh ? regionMesh : "");
    renderHome();
    renderSelection();
    scaleDetails();
  }

  function renderHome() {
    homeLayer.replaceChildren();
    const home = app.home();
    if (!home || !Number.isFinite(home.lat)) return;
    const xy = proj.projection([home.lon, home.lat]);
    if (!xy) return;
    homeLayer.append(svgEl("circle", { cx: xy[0], cy: xy[1], r: 1, class: "tv-homering" }), svgEl("circle", { cx: xy[0], cy: xy[1], r: 1, class: "tv-homedot" }));
  }

  function renderSelection() {
    selLayer.replaceChildren();
    const sel = app.state.get().selected;
    if (!sel) return;
    if (sel.kind === "country" && pathOf.get(sel.id)) selLayer.append(svgEl("path", { d: pathOf.get(sel.id) }));
    else if (sel.kind === "region" && regions) selLayer.append(svgEl("path", { d: regionD(sel.id) }));
    else if (sel.kind === "city" && sel.place) {
      const xy = proj.projection([sel.place.lon, sel.place.lat]);
      if (xy) selLayer.append(svgEl("circle", { cx: xy[0], cy: xy[1], r: 1 }));
    }
  }

  // ── what is under the pointer ──
  function unitAt(e, target) {
    const city = target?.closest?.("[data-city]");
    if (city && idx?.cities.has(city.dataset.city)) { const c = idx.cities.get(city.dataset.city); return { kind: "city", id: city.dataset.city, place: c.place }; }
    const iso = target?.closest?.("[data-id]")?.dataset.id || "";
    if (level === "region" && regions) {
      const m = toMap(e.clientX, e.clientY);
      const ll = proj.projection.invert([m.x, m.y]);
      const f = ll && regionAt(regions, ll[0], ll[1], iso);
      if (f) return { kind: "region", id: f.id, country: f.properties.c };
    }
    return iso ? { kind: "country", id: iso } : null;
  }

  function describe(u) {
    if (!u) return null;
    let title = "", sub = "", e = null;
    if (u.kind === "country") { title = countryName(countries, u.id, lang); e = idx.countries.get(u.id); }
    else if (u.kind === "region") { const f = regions.byId.get(u.id); title = regionLabel(f, lang); sub = countryName(countries, u.country, lang); e = idx.regions.get(u.id); }
    else { title = u.place.name; sub = [u.place.regionName, countryName(countries, u.place.country, lang)].filter(Boolean).join(" · "); e = idx.cities.get(u.id); }
    return { title, sub, e };
  }

  function showTip(e, u) {
    const d = describe(u);
    if (!d) { tip.hidden = true; return; }
    const who = d.e ? [...d.e.people].map((id) => people.get(id)).filter(Boolean) : [];
    clear(tip,
      h("b", {}, d.title),
      d.sub ? h("span", { class: "tv-tipsub" }, d.sub) : null,
      who.length ? h("span", { class: "tv-tipwho" }, who.map((p) => h("span", {}, personDot(p), p.name)), h("em", {}, tn(d.e.visits.length, "{n} visit", "{n} visits")))
        : h("span", { class: "tv-tipsub" }, t("Not scratched yet")));
    tip.hidden = false;
    const r = stage.getBoundingClientRect();
    let x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    if (x + tip.offsetWidth > r.width - 8) x = e.clientX - r.left - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > r.height - 8) y = e.clientY - r.top - tip.offsetHeight - 14;
    tip.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
  }

  // ── pointer: pan, pinch, click, hover ──
  const ptrs = new Map();
  let lastClick = null;   // map point of the last tap
  let drag = null, pinch = null, hoverRaf = 0, downTarget = null;
  svg.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    measure();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    downTarget = e.target;
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx, cy, moved: false };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k };
      drag = null;
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = pinch.k * (d / Math.max(1, pinch.d));
      zoomAt(target / k, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      svg.classList.add("tv-dragging");
      tip.hidden = true;
      cx = drag.cx - dx * (vb.w / box.w);
      cy = drag.cy - dy * (vb.h / box.h);
      apply();
      return;
    }
    if (e.pointerType !== "mouse") return;
    cancelAnimationFrame(hoverRaf);
    const target = e.target;
    hoverRaf = requestAnimationFrame(() => { measure(); showTip(e, unitAt(e, target)); });
  });
  const end = (e) => {
    const wasClick = drag && !drag.moved && ptrs.size === 1;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    svg.classList.remove("tv-dragging");
    if (wasClick && e.type === "pointerup") {
      const u = unitAt(e, downTarget);
      lastClick = u ? toMap(e.clientX, e.clientY) : null;
      app.select(u ? { ...u } : null);
    }
    drag = null;
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    measure();
    const f = Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode === 1 ? 16 : 1))) * 0.0045);
    zoomAt(f, e.clientX, e.clientY);
  }, { passive: false });
  svg.addEventListener("dblclick", (e) => { e.preventDefault(); measure(); zoomAt(2, e.clientX, e.clientY); });
  svg.addEventListener("keydown", (e) => {
    const step = vb.w * 0.12;
    if (e.key === "+" || e.key === "=") zoomBy(1.5);
    else if (e.key === "-") zoomBy(1 / 1.5);
    else if (e.key === "ArrowLeft") { cx -= step; apply(); }
    else if (e.key === "ArrowRight") { cx += step; apply(); }
    else if (e.key === "ArrowUp") { cy -= step; apply(); }
    else if (e.key === "ArrowDown") { cy += step; apply(); }
    else if (e.key === "Escape" && app.state.get().selected) app.select(null);
    else return;
    e.preventDefault();
  });
  // The panel opening beside the map (or full screen) changes its size: zoomed in, the map keeps its scale and its
  // left edge and only moves as far as the clicked place needs to stay in sight; the whole world is fitted again.
  const ro = new ResizeObserver(() => {
    const p0 = ppu(), was = { ...vb };
    tip.hidden = true;
    measure();
    if (k > 1.02) {
      k = (p0 * base().w) / box.w;
      const w = box.w / p0, hh = box.h / p0, m = Math.min(70 / p0, w / 3, hh / 3);
      cx = was.x + w / 2; cy = was.y + hh / 2;
      if (app.state.get().selected && lastClick) {
        cx = Math.min(Math.max(cx, lastClick.x + m - w / 2), lastClick.x - m + w / 2);
        cy = Math.min(Math.max(cy, lastClick.y + m - hh / 2), lastClick.y - m + hh / 2);
      }
    }
    apply();
  });
  ro.observe(svg);

  // ── zoom to a place / bounds ──
  function focusOn(place, minK = 4) {
    if (!place || !Number.isFinite(place.lat)) return;
    const xy = proj.projection([place.lon, place.lat]);
    if (!xy) return;
    measure();
    k = Math.max(k, minK); cx = xy[0]; cy = xy[1];
    apply();
  }

  // ── scratching animation for newly revealed places ──
  function reveal(units) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const u of units.slice(0, 6)) {
      let d = "";
      if (u.kind === "country" && level === "country") d = pathOf.get(u.id) || "";
      else if (u.kind === "region" && level === "region" && regions) d = regionD(u.id);
      if (!d) continue;
      const shape = svgEl("path", { d });
      fxLayer.append(shape);
      const bb = shape.getBBox();
      shape.remove();
      if (!bb.width) continue;
      const id = `tv-mask-${Math.random().toString(36).slice(2, 8)}`;
      const rows = 7, amp = bb.height / rows;
      let zz = `M${bb.x - amp} ${bb.y}`;
      for (let i = 0; i <= rows; i++) { const y = bb.y + i * amp; zz += ` L${bb.x + bb.width + amp} ${y + amp * 0.35} L${bb.x - amp} ${y + amp}`; }
      const mask = svgEl("mask", { id, maskUnits: "userSpaceOnUse", x: bb.x - amp, y: bb.y - amp, width: bb.width + 2 * amp, height: bb.height + 2 * amp });
      const stroke = svgEl("path", { d: zz, class: "tv-scratchline", "stroke-width": amp * 1.25 });
      mask.append(svgEl("rect", { x: bb.x - amp, y: bb.y - amp, width: bb.width + 2 * amp, height: bb.height + 2 * amp, class: "tv-maskwhite" }), stroke);
      defs.append(mask);
      const g = svgEl("g", { mask: `url(#${id})` });
      g.append(svgEl("path", { d, class: "tv-foilfx" }), svgEl("path", { d, class: "tv-grainfx" }));
      fxLayer.append(g);
      const len = stroke.getTotalLength();
      stroke.style.strokeDasharray = `${len} ${len}`;
      const anim = stroke.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 1300, easing: "cubic-bezier(.4,.1,.3,1)", fill: "forwards" });
      anim.onfinish = () => { g.remove(); mask.remove(); };
    }
  }

  // phones (tall box): start zoomed in so the land fills the height, centred on home
  measure();
  const tall = (box.h / box.w) / (H / W);
  if (tall > 1.2) {
    k = Math.min(2.6, tall * 0.85);
    const home = app.home();
    const xy = home && Number.isFinite(home.lat) ? proj.projection([home.lon, home.lat]) : null;
    if (xy) { cx = xy[0]; cy = xy[1]; }
  }
  apply(); render();
  return {
    update: render,
    focusOn,
    reveal,
    destroy() { ro.disconnect(); },
    get svg() { return svg; },
  };
}
