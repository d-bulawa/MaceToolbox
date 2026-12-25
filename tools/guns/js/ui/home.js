// Home (landing page): the book as an interactive net of nodes (like Obsidian's graph view), centred on the
// guns by default. The focus switch moves the centre to accessories, ammunition, disciplines or drills. A tap on
// a node selects it: its connections light up, its further neighbours (fitting disciplines, drills, compatible
// ammunition …) join the graph, and a panel lists every connection with a way into the section or detail view.
// Nodes show the item's first photo when there is one. Drag a node to move it, drag the background to pan,
// wheel or the buttons to zoom; a button shows the graph with its panel in full screen. Model and layout: model/graph.js.
import { h, icon, btn, iconButton, clear, seg } from "./dom.js";
import { photoUrl, photoBackdrop, fitPhoto } from "./photo-strip.js";
import { ACC_ICON, accKindLabel, kindLabel, GUN_KINDS } from "./guns.js";
import { loadDisciplines, openDiscipline } from "./disciplines.js";
import { loadDrills, openDrill } from "./drills.js";
import { loadTypes } from "../data/target-types.js";
import { buildGraph, visibleGraph, neighbours, layoutStep, seedPositions, CENTER, NODE_R, clusterLabels } from "../model/graph.js";
import { t, tn, getLang } from "../i18n.js";

const NS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v)); for (const k of kids.flat()) if (k != null) el.append(k); return el; };
// landscape canvas on wide screens, portrait on phones (so nodes and labels stay legible)
let W = 1000, H = 700;
const R = NODE_R;
const TYPE_ICON = { gun: "gun", ammo: "box", discipline: "list", drill: "timer" };
const TYPE_LABEL = { gun: "Guns", accessory: "Accessories", ammo: "Ammunition", discipline: "Disciplines", drill: "Drills" };
const FOCUS = [["guns", "Guns"], ["accessories", "Accessories"], ["ammo", "Ammo"], ["disciplines", "Disciplines"], ["drills", "Drills"]];

// kept while the page is open: focus, selection, positions, zoom
const state = { focus: "guns", selected: null, pos: new Map(), view: { x: 0, y: 0, k: 1 }, posFocus: "guns", size: "", userView: false };

export function mountHome(app, root) {
  const { store } = app;
  const data = { disciplines: null, drills: null, types: null };
  const narrow = matchMedia("(max-width: 640px)").matches;
  [W, H] = narrow ? [600, 820] : [1000, 700];
  if (state.size !== `${W}x${H}`) { state.pos = new Map(); state.view = { x: 0, y: 0, k: 1 }; state.size = `${W}x${H}`; }
  let raf = 0, alive = true;
  const svg = sv("svg", { class: "gn-graph", viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": t("Graph of your guns and everything linked to them") });
  const world = sv("g", { class: "gn-gworld" });
  const labelLayer = sv("g", { class: "gn-gclusters", "aria-hidden": "true" });
  const edgeLayer = sv("g", { class: "gn-gedges" }), nodeLayer = sv("g", { class: "gn-gnodes" });
  world.append(labelLayer, edgeLayer, nodeLayer);
  const defs = sv("defs", {}, sv("clipPath", { id: "gn-gclip", clipPathUnits: "objectBoundingBox" }, sv("circle", { cx: 0.5, cy: 0.5, r: 0.5 })));
  svg.append(defs, world);
  const panel = h("aside", { class: "gn-gpanel gn-card", "aria-live": "polite" });
  const fullBtn = iconButton("expand", t("Full Screen"), () => (full ? leaveFull() : enterFull()), { cls: "gn-xs gn-fullbtn" });
  const stage = h("div", { class: "gn-gstage m-dots" }, svg,
    h("div", { class: "gn-gzoom" },
      iconButton("plus", t("Zoom In"), () => zoom(1.25), { cls: "gn-xs" }),
      iconButton("minus", t("Zoom Out"), () => zoom(0.8), { cls: "gn-xs" }),
      iconButton("repeat", t("Reset View"), () => { state.userView = false; fit(); }, { cls: "gn-xs" }),
      fullBtn));
  const layout = h("div", { class: "gn-glayout" }, stage, panel);      // kept over redraws, so full screen survives them
  let wrap = null, focusEl = null;      // the page and its focus switch, which moves onto the graph in full screen
  const placeFocus = () => { if (focusEl) (full ? stage : wrap).prepend(focusEl); };

  // ── full screen ── the graph and its panel lie over the page (a modal for Back and Escape), plus the browser's own
  // full screen where there is one (not on iPhones). Sheets opened from here (discipline, drill) lie above it.
  let full = false, muted = [];
  const mute = () => {          // everything next to the graph is out of reach for Tab and screen readers
    muted.forEach((el) => { el.inert = false; });
    muted = [];
    if (!full) return;
    for (let el = layout; el.parentElement && el !== document.body; el = el.parentElement)
      for (const sib of el.parentElement.children) if (sib !== el && !sib.inert && !sib.matches("script, .gn-layer")) { sib.inert = true; muted.push(sib); }
  };
  function showFull(on) {
    full = on;
    layout.toggleAttribute("data-full", on);
    for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-label", t("Overview")]]) { if (on) layout.setAttribute(k, v); else layout.removeAttribute(k); }
    document.body.classList.toggle("gn-locked", on);
    const label = t(on ? "Exit Full Screen" : "Full Screen");
    fullBtn.setAttribute("aria-label", label); fullBtn.title = label;
    fullBtn.replaceChildren(icon(on ? "shrink" : "expand", { cls: "" }));
    placeFocus();
    mute();
    fit();
  }
  function enterFull() {
    showFull(true);
    document.documentElement.requestFullscreen?.()?.catch?.(() => {});      // refused: the layer alone fills the window
  }
  function leaveFull() {
    if (!full) return;
    showFull(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  const sheetOpen = () => !!document.querySelector(".gn-layer");
  const onFullChange = () => { if (!document.fullscreenElement && !sheetOpen()) leaveFull(); };
  const onFullKey = (e) => { if (e.key === "Escape" && full && !sheetOpen()) { e.preventDefault(); leaveFull(); fullBtn.focus({ preventScroll: true }); } };
  document.addEventListener("fullscreenchange", onFullChange);
  document.addEventListener("keydown", onFullKey);

  let graph = null, vis = null;
  const els = new Map();       // node id → {g, lines…}

  function rebuild() {
    graph = buildGraph(app.book, data, { lang: getLang() });
    if (state.selected && !graph.nodes.has(state.selected)) state.selected = null;
    if (state.posFocus !== state.focus) { state.pos = new Map(); state.posFocus = state.focus; }
    vis = visibleGraph(graph, state.focus, state.selected);
    for (const id of [...state.pos.keys()]) if (!vis.ids.has(id)) state.pos.delete(id);
    seedPositions(graph, vis, state.pos, { focus: state.focus, width: W, height: H });
    drawElements();
    drawPanel();
    run(state.pos.size > 60 ? 260 : 200);
  }

  // focus switch: same place and look as the sub-navigation of the other tabs
  function focusSeg() {
    const el = seg(FOCUS.map(([k, l]) => [k, t(l)]), state.focus, (v) => { state.focus = v; state.selected = null; state.userView = false; rebuild(); }, t("Centre On"));
    el.classList.add("m-subnav");
    return el;
  }

  function page() {
    const book = app.book;
    const counts = [[Object.values(book.guns).filter((g) => !g.archived).length, "{n} gun", "{n} guns"], [Object.keys(book.accessories).length, "{n} accessory", "{n} accessories"], [Object.values(book.ammo).filter((m) => !m.archived).length, "{n} ammunition type", "{n} ammunition types"]];
    focusEl = focusSeg();
    wrap = h("div", { class: "m-subnavwrap gn-homewrap" }, h("div", { class: "gn-page gn-home" },
      h("div", { class: "m-pagehead gn-pagehead" },
        h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h2" }, t("Overview")), h("span", { class: "gn-meta" }, counts.map(([n, a, b]) => tn(n, a, b)).join(" · ")))),
      Object.keys(book.guns).length ? layout
        : h("div", { class: "gn-empty" }, icon("share", { cls: "gn-emptyico" }), h("b", {}, t("No guns yet")), h("p", {}, t("Add a gun: the graph shows it with its accessories, ammunition, disciplines and drills.")),
          btn(t("Go to Guns"), () => app.go("guns"), { iconName: "gun" })),
      h("p", { class: "m-hint" }, t("Tap a node to see its connections; drag to move, scroll or use the buttons to zoom. Disciplines are the BDS classes that probably fit (help only)."))));
    placeFocus();
    return wrap;
  }

  // ── drawing ──
  function nodeEl(n) {
    const r = R[n.type];
    const g = sv("g", { class: "gn-gnode", "data-type": n.type, tabindex: 0, role: "button", "aria-label": `${t(TYPE_LABEL[n.type])}: ${n.label}` });
    const circle = sv("circle", { class: "gn-gdisc", r });
    g.append(circle);
    const ic = n.type === "accessory" ? ACC_ICON[n.kind] || "tag" : TYPE_ICON[n.type];
    const glyph = icon(ic, { cls: "gn-gicon" });
    const s = r * 1.0;
    glyph.setAttribute("x", -s / 2); glyph.setAttribute("y", -s / 2); glyph.setAttribute("width", s); glyph.setAttribute("height", s);
    g.append(glyph);
    if (n.photo) photoUrl(app, n.photo).then(async (url) => {
      const back = url && await photoBackdrop(url);
      if (!url || !alive) return;
      const img = sv("image", { href: url, x: -r, y: -r, width: 2 * r, height: 2 * r, preserveAspectRatio: "xMidYMid meet", "clip-path": "url(#gn-gclip)", class: "gn-gimg" });
      // photo below the ring, on a disc in the photo's own background colour
      const disc = sv("circle", { class: "gn-gback", r });
      if (back) disc.style.fill = back;
      glyph.remove(); circle.before(disc, img); circle.setAttribute("data-photo", "");
    });
    const label = n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label;
    g.append(sv("text", { class: "gn-glabel", y: r + 15, "text-anchor": "middle" }, label));
    if (n.type === "gun" && n.sub) g.append(sv("text", { class: "gn-gsub", y: r + 29, "text-anchor": "middle" }, n.sub));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(n.id); } });
    dragNode(g, n.id);
    return g;
  }

  // category names at the outer edge of each cluster (only when there is more than one cluster of a ring)
  function clusterName(c) {
    if (c.type === "gun") return kindLabel(c.group, GUN_KINDS);
    if (c.type === "accessory") return accKindLabel(c.group);
    if (c.type === "ammo") return c.first.sub || c.group;
    if (c.type === "drill") return t(data.drills?.categories.find((x) => x.id === c.group)?.name || c.group);
    return c.group;
  }
  function drawClusterLabels() {
    clear(labelLayer);
    for (const c of clusterLabels(vis)) {
      if (c.type === CENTER[state.focus] && c.n < 2 && state.focus === "guns") continue;   // a single gun needs no "Pistol" above it
      const el = sv("text", { class: "gn-gcluster", "data-type": c.type }, clusterName(c).toUpperCase());
      el._c = c;
      labelLayer.append(el);
    }
  }
  // each name sits just outside its cluster's outermost node, in the direction of the cluster (follows the layout)
  function placeClusterLabels() {
    for (const el of labelLayer.children) {
      const c = el._c;
      let x = 0, y = 0, far = 0, n = 0;
      for (const id of c.ids) { const p = state.pos.get(id); if (!p) continue; x += p.x; y += p.y; n++; }
      if (!n) continue;
      x /= n; y /= n;
      const a = Math.atan2(y - H / 2, x - W / 2), ux = Math.cos(a), uy = Math.sin(a);
      for (const id of c.ids) { const p = state.pos.get(id); if (p) far = Math.max(far, (p.x - W / 2) * ux + (p.y - H / 2) * uy); }
      const d = far + NODE_R[c.type] + 26;
      el.setAttribute("x", (W / 2 + ux * d).toFixed(1));
      el.setAttribute("y", (H / 2 + uy * d + 4).toFixed(1));
      el.setAttribute("text-anchor", Math.abs(ux) < 0.35 ? "middle" : ux > 0 ? "start" : "end");
    }
  }

  function drawElements() {
    clear(edgeLayer); clear(nodeLayer); els.clear();
    drawClusterLabels();
    const nb = state.selected ? new Set([state.selected, ...[...neighbours(graph, state.selected).values()].flat()]) : null;
    for (const e of vis.edges) {
      const line = sv("line", { class: "gn-gedge", "data-kind": e.kind, "data-hot": nb && (e.a === state.selected || e.b === state.selected) ? "" : null, "data-dim": nb && !(e.a === state.selected || e.b === state.selected) ? "" : null });
      edgeLayer.append(line);
      els.set(`${e.a}|${e.b}`, line);
    }
    const ordered = [...vis.ids].sort((a, b) => R[graph.nodes.get(a).type] - R[graph.nodes.get(b).type]);
    for (const id of ordered) {
      const n = graph.nodes.get(id);
      const g = nodeEl(n);
      if (id === state.selected) g.setAttribute("data-selected", "");
      else if (nb && !nb.has(id)) g.setAttribute("data-dim", "");
      if (n.type === CENTER[state.focus]) g.setAttribute("data-centre", "");
      nodeLayer.append(g);
      els.set(id, g);
    }
    place();
    applyView();
  }

  function place() {
    for (const e of vis.edges) {
      const l = els.get(`${e.a}|${e.b}`), p = state.pos.get(e.a), q = state.pos.get(e.b);
      if (l && p && q) { l.setAttribute("x1", p.x.toFixed(1)); l.setAttribute("y1", p.y.toFixed(1)); l.setAttribute("x2", q.x.toFixed(1)); l.setAttribute("y2", q.y.toFixed(1)); }
    }
    for (const id of vis.ids) { const p = state.pos.get(id), g = els.get(id); if (p && g) g.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`); }
    placeClusterLabels();
  }

  let first = true;                   // the first layout of the page fits at once, later ones glide
  function run(ticks) {
    cancelAnimationFrame(raf);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let i = 0;
    if (reduce) { for (; i < ticks; i++) layoutStep(graph, vis, state.pos, { focus: state.focus, alpha: 1 - i / ticks, width: W, height: H }); place(); fit(); return; }
    // most of the settling happens before the first frame, the rest is shown
    for (; i < ticks * 0.6; i++) layoutStep(graph, vis, state.pos, { focus: state.focus, alpha: 1 - i / ticks, width: W, height: H });
    fit(first);                       // positions are mostly settled: start the glide together with the last ticks
    first = false;
    const frame = () => {
      if (!alive) return;
      for (let k = 0; k < 2 && i < ticks; k++, i++) layoutStep(graph, vis, state.pos, { focus: state.focus, alpha: 1 - i / ticks, width: W, height: H });
      place();
      if (i < ticks) raf = requestAnimationFrame(frame);
      else fit();
    };
    place();
    raf = requestAnimationFrame(frame);
  }

  // fit the graph into the canvas, unless the person has zoomed or panned themselves
  function targetView() {
    const lab = W < 800 ? 120 : 80;   // room for the labels left and right
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of vis.ids) { const p = state.pos.get(id); if (!p) continue; const r = R[graph.nodes.get(id).type] + 10; x0 = Math.min(x0, p.x - r - lab); x1 = Math.max(x1, p.x + r + lab); y0 = Math.min(y0, p.y - r - 28); y1 = Math.max(y1, p.y + r + 40); }
    const k = Math.min(1.8, Math.max(0.35, Math.min(W / (x1 - x0), H / (y1 - y0))));
    return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };       // scale and the world point in the middle
  }
  const viewOf = (t) => ({ k: t.k, x: W / 2 - t.cx * t.k, y: H / 2 - t.cy * t.k });
  // one glide at a time: ease in and out (slow start, slow end), zoom interpolated on a log scale so it feels
  // even, and the target is re-read every frame, so a layout that still moves never restarts the glide
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
  let zoomRaf = 0, glide = null;
  function fit(instant = false) {
    if (state.userView || !vis || !vis.ids.size) return;
    if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) { cancelAnimationFrame(zoomRaf); glide = null; state.view = viewOf(targetView()); applyView(); return; }
    if (glide) return;                                         // already gliding towards the live target
    const v = state.view;
    glide = { k: v.k, cx: (W / 2 - v.x) / v.k, cy: (H / 2 - v.y) / v.k, t0: performance.now(), dur: 800 };
    const step = (now) => {
      if (!alive || state.userView || !glide) { glide = null; return; }
      const to = targetView(), u = Math.min(1, (now - glide.t0) / glide.dur), e = ease(u);
      state.view = viewOf({ k: glide.k * (to.k / glide.k) ** e, cx: glide.cx + (to.cx - glide.cx) * e, cy: glide.cy + (to.cy - glide.cy) * e });
      applyView();
      if (u < 1) zoomRaf = requestAnimationFrame(step);
      else glide = null;
    };
    zoomRaf = requestAnimationFrame(step);
  }
  function applyView() { const v = state.view; world.setAttribute("transform", `translate(${v.x} ${v.y}) scale(${v.k})`); }
  function zoom(f, cx = W / 2, cy = H / 2) {
    state.userView = true;
    const v = state.view, k = Math.min(3, Math.max(0.35, v.k * f));
    v.x = cx - ((cx - v.x) * k) / v.k; v.y = cy - ((cy - v.y) * k) / v.k; v.k = k;
    applyView();
  }
  const toSvg = (e) => { const r = svg.getBoundingClientRect(); const s = Math.max(W / r.width, H / r.height); const ox = (r.width * s - W) / 2, oy = (r.height * s - H) / 2; return { x: (e.clientX - r.left) * s - ox, y: (e.clientY - r.top) * s - oy }; };
  const toWorld = (p) => ({ x: (p.x - state.view.x) / state.view.k, y: (p.y - state.view.y) / state.view.k });

  function dragNode(g, id) {
    g.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      const start = toSvg(e), p = state.pos.get(id);
      let moved = false;
      g.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const cur = toSvg(ev);
        if (!moved && Math.hypot(cur.x - start.x, cur.y - start.y) < 6) return;
        moved = true; p.fixed = true;
        const w = toWorld(cur); p.x = w.x; p.y = w.y; place();
      };
      const up = () => {
        g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
        if (!moved) select(id);
      };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
    });
  }
  if (matchMedia("(min-width: 901px)").matches) app.hero?.fill(svg);   // there Home fills the window
  svg.addEventListener("pointerdown", (e) => {
    const start = toSvg(e), v0 = { ...state.view };
    let moved = false;
    svg.setPointerCapture(e.pointerId);
    const move = (ev) => { const cur = toSvg(ev); if (!moved && Math.hypot(cur.x - start.x, cur.y - start.y) < 6) return; moved = true; state.userView = true; state.view.x = v0.x + cur.x - start.x; state.view.y = v0.y + cur.y - start.y; applyView(); };
    const up = () => { svg.removeEventListener("pointermove", move); svg.removeEventListener("pointerup", up); svg.removeEventListener("pointercancel", up); if (!moved && state.selected) select(null); };
    svg.addEventListener("pointermove", move); svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
  });
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const p = toSvg(e); zoom(e.deltaY < 0 ? 1.12 : 0.89, p.x, p.y); }, { passive: false });

  function select(id) {
    state.selected = id === state.selected ? null : id;
    const before = new Set(vis.ids);
    vis = visibleGraph(graph, state.focus, state.selected);
    for (const k of [...state.pos.keys()]) if (!vis.ids.has(k)) state.pos.delete(k);
    seedPositions(graph, vis, state.pos, { focus: state.focus, width: W, height: H });
    drawElements();
    drawPanel();
    const grew = [...vis.ids].some((k) => !before.has(k)) || vis.ids.size !== before.size;
    if (grew) run(120);
    if (id && els.get(id)) els.get(id).focus({ preventScroll: true });
  }

  // ── panel ──
  function openNode(n) {
    if (n.type === "discipline") {
      const d = data.disciplines?.disciplines.find((x) => `disc:${x.code}:${x.cls}` === n.id);
      if (d) openDiscipline(app, data.disciplines, d, data.types || new Map());
      return;
    }
    if (n.type === "drill") {
      const d = data.drills?.drills.find((x) => `drill:${x.id}` === n.id);
      if (d) openDrill(app, data.drills, d, data.types || new Map());
      return;
    }
    leaveFull();
    app.go(n.ref.section, n.ref.view);
  }
  function drawPanel() {
    if (!graph) return;
    const n = state.selected && graph.nodes.get(state.selected);
    if (!n) {
      const centre = CENTER[state.focus];
      const list = [...graph.nodes.values()].filter((x) => x.type === centre);
      clear(panel,
        h("h3", { class: "m-section-title" }, t(TYPE_LABEL[centre]), h("span", { class: "gn-meta" }, String(list.length))),
        list.length ? h("ul", { class: "gn-glist" }, list.slice(0, 40).map((x) => linkRow(x))) : h("p", { class: "m-hint" }, loadingFor(centre) ? t("Loading…") : t("Nothing here yet")),
        list.length > 40 ? h("p", { class: "gn-meta" }, t("{n} more", { n: list.length - 40 })) : null,
        h("p", { class: "m-hint" }, t("Tap a node to see what is linked to it.")));
      return;
    }
    const nb = neighbours(graph, n.id);
    const thumbBox = h("span", { class: "gn-gpthumb", "data-type": n.type }, icon(n.type === "accessory" ? ACC_ICON[n.kind] || "tag" : TYPE_ICON[n.type]));
    if (n.photo) photoUrl(app, n.photo).then((url) => {
      if (!url) return;
      thumbBox.replaceChildren();
      fitPhoto(thumbBox, url);
    });
    const order = ["gun", "accessory", "ammo", "discipline", "drill"];
    clear(panel,
      h("div", { class: "gn-gphead" }, thumbBox,
        h("div", { class: "gn-litext" }, h("span", { class: "gn-caliber" }, t(TYPE_LABEL[n.type])), h("b", {}, n.label), h("span", { class: "gn-meta" }, subOf(n)))),
      h("div", { class: "gn-acts" },
        btn(t("Open"), () => openNode(n), { iconName: "right", cls: "gn-small" }),
        btn(t("Clear Selection"), () => select(null), { variant: "ghost", cls: "gn-small" })),
      order.filter((ty) => nb.has(ty)).map((ty) => h("section", { class: "gn-gpsec" },
        h("h4", { class: "gn-gptitle" }, t(TYPE_LABEL[ty]), h("span", { class: "gn-meta" }, String(nb.get(ty).length))),
        h("ul", { class: "gn-glist" }, nb.get(ty).slice(0, 30).map((id) => linkRow(graph.nodes.get(id)))),
        nb.get(ty).length > 30 ? h("p", { class: "gn-meta" }, t("{n} more", { n: nb.get(ty).length - 30 })) : null)),
      !nb.size ? h("p", { class: "m-hint" }, t("No connections yet.")) : null);
  }
  const loadingFor = (type) => (type === "discipline" && !data.disciplines) || (type === "drill" && !data.drills);
  const subOf = (n) => (n.type === "accessory" ? accKindLabel(n.kind) : n.type === "drill" ? t(catName(n.cat)) : n.sub);
  const catName = (id) => data.drills?.categories.find((c) => c.id === id)?.name || id;
  function linkRow(x) {
    return h("li", {}, h("button", { type: "button", class: "gn-glink", onclick: () => (vis.ids.has(x.id) || x.type !== "discipline" ? select(x.id) : openNode(x)), ondblclick: () => openNode(x) },
      h("span", { class: "gn-gdot", "data-type": x.type, "aria-hidden": "true" }), h("span", { class: "gn-litext" }, h("b", {}, x.label), h("span", { class: "gn-meta" }, subOf(x))),
      icon("right", { cls: "gn-ico gn-chev" })));
  }

  // ── mount ──
  const draw = () => { clear(root, page()); mute(); if (Object.keys(app.book.guns).length) rebuild(); };
  draw();
  loadDisciplines().then((d) => { data.disciplines = d; if (alive && graph) rebuild(); }, () => {});
  loadDrills().then((d) => { data.drills = d; if (alive && graph) rebuild(); }, () => {});
  loadTypes().then((m) => { data.types = m; }, () => {});
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("role")) draw(); });
  return { destroy() {
    alive = false;
    leaveFull();
    document.removeEventListener("fullscreenchange", onFullChange);
    document.removeEventListener("keydown", onFullKey);
    cancelAnimationFrame(raf); cancelAnimationFrame(zoomRaf); unsub();
  } };
}
