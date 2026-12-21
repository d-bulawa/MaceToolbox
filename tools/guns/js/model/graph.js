// Home graph: the book as a net of nodes like Obsidian's graph view. Pure data and layout, no DOM;
// tests/graph.test.mjs. ui/home.js draws it.
//
// Nodes: gun, accessory, ammo, discipline (BDS codes that probably fit an active gun), drill (drills for the
// gun group). Edges: gun–accessory (accessory.gunId; general gear like ear protection links to every active gun
// as "general"), gun–ammo (same caliber), gun–discipline (fitOf yes), gun–drill (drill gun group).
// A focus (guns, accessories, ammo, disciplines, drills) decides which node types form the base graph; the
// neighbours of a selected node are added on top (expandFor).
import { canon, fitOf } from "./disciplines.js";
import { DRILL_GUN, drillSessions } from "./drills.js";

export const FOCI = ["guns", "accessories", "ammo", "disciplines", "drills"];
export const NODE_TYPES = { gun: "guns", accessory: "accessories", ammo: "ammo", discipline: "disciplines", drill: "drills" };
const BASE = {
  guns: ["gun", "accessory", "ammo"],
  accessories: ["accessory", "gun"],
  ammo: ["ammo", "gun"],
  disciplines: ["discipline", "gun"],
  drills: ["drill", "gun"],
};
/** The node type in the centre of each focus. */
export const CENTER = { guns: "gun", accessories: "accessory", ammo: "ammo", disciplines: "discipline", drills: "drill" };
export const sameCaliber = (a, b) => !!a && !!b && canon(a) === canon(b);
const gunLabel = (g) => [g.maker, g.model].filter(Boolean).join(" ") || "?";

/**
 * Full graph of the book. data = { disciplines: bds.json | null, drills: drills.json | null }.
 * → { nodes: Map id → node, edges: [{a, b, kind}] }; node = {id, type, label, sub, ref: {section, view}, photo, kind,
 * group (category for the clusters), recent (sortable: newer = larger; "" = never used)}.
 */
export function buildGraph(book, data = {}, { lang = "en" } = {}) {
  const nodes = new Map();
  const edges = [];
  const add = (n) => { nodes.set(n.id, n); return n; };
  const guns = Object.values(book.guns || {}).filter((g) => !g.archived);
  const sessions = Object.values(book.sessions || {});
  const latest = (dates) => dates.filter(Boolean).reduce((a, b) => (b > a ? b : a), "");
  for (const g of guns) add({ id: `gun:${g.id}`, type: "gun", label: gunLabel(g), sub: g.caliber || "", kind: g.kind, group: g.kind || "other", photo: g.photos?.[0] || "", ref: { section: "guns", view: g.id },
    recent: latest([g.acquired, ...sessions.filter((s) => s.gunId === g.id).map((s) => s.date), ...(g.services || []).map((v) => v.date)]) });
  // accessories carry no date: the order of entry stands in (later = newer)
  Object.values(book.accessories || {}).forEach((a, i) => {
    if (a.gunId && !nodes.has(`gun:${a.gunId}`)) return;            // belongs to an archived gun
    add({ id: `acc:${a.id}`, type: "accessory", label: a.name || a.kind, sub: a.kind, kind: a.kind, group: a.kind || "other", photo: a.photos?.[0] || "", ref: { section: "accessories", view: a.id }, recent: String(i).padStart(5, "0") });
    if (a.gunId) edges.push({ a: `gun:${a.gunId}`, b: `acc:${a.id}`, kind: "fitted" });
    else for (const g of guns) edges.push({ a: `gun:${g.id}`, b: `acc:${a.id}`, kind: "general" });
  });
  const bookings = Object.values(book.bookings || {});
  for (const m of Object.values(book.ammo || {}).filter((x) => !x.archived)) {
    add({ id: `ammo:${m.id}`, type: "ammo", label: [m.maker, m.bullet, m.weight ? `${m.weight} gr` : ""].filter(Boolean).join(" ") || m.caliber, sub: m.caliber, group: m.caliber ? canon(m.caliber) : "other", photo: m.photos?.[0] || "", ref: { section: "ammo", view: m.id },
      recent: latest(bookings.filter((b) => b.ammoId === m.id).map((b) => b.date)) });
    for (const g of guns) if (sameCaliber(g.caliber, m.caliber)) edges.push({ a: `gun:${g.id}`, b: `ammo:${m.id}`, kind: "caliber" });
  }
  if (data.disciplines) {
    const carts = data.disciplines.cartridges || {};
    for (const d of data.disciplines.disciplines || []) {
      const fits = guns.filter((g) => fitOf(d, g, carts).fit === "yes");
      if (!fits.length) continue;
      const id = `disc:${d.code}:${d.cls}`;
      const code = new RegExp(`(^|\\D)${d.code}(\\D|$)`);
      add({ id, type: "discipline", label: `${d.code} ${d.cls}`, sub: `${d.discipline} · ${d.distance}`, code: d.code, group: d.discipline || d.distance || "other", ref: { section: "disciplines", view: null, code: d.code },
        recent: latest(sessions.filter((s) => code.test(String(s.discipline || ""))).map((s) => s.date)) });
      for (const g of fits) edges.push({ a: `gun:${g.id}`, b: id, kind: "fits" });
    }
  }
  if (data.drills) {
    for (const dr of data.drills.drills || []) {
      const fits = guns.filter((g) => dr.guns.includes(DRILL_GUN[g.kind]));
      if (!fits.length) continue;
      const id = `drill:${dr.id}`;
      add({ id, type: "drill", label: lang === "de" && dr.nameDe ? dr.nameDe : dr.name, sub: dr.cat, cat: dr.cat, group: dr.cat, ref: { section: "drills", view: null, drill: dr.id },
        recent: drillSessions(book, dr)[0]?.date || "" });
      for (const g of fits) edges.push({ a: `gun:${g.id}`, b: id, kind: "drill" });
    }
  }
  return { nodes, edges };
}

/** Neighbour ids of a node, by type. */
export function neighbours(graph, id) {
  const out = new Map();
  for (const e of graph.edges) {
    const other = e.a === id ? e.b : e.b === id ? e.a : null;
    if (!other || !graph.nodes.has(other)) continue;
    const n = graph.nodes.get(other);
    if (!out.has(n.type)) out.set(n.type, []);
    if (!out.get(n.type).includes(other)) out.get(n.type).push(other);
  }
  return out;
}

/**
 * The visible part: base node types of the focus, plus the neighbours of the selected node (at most `cap` per
 * type; the panel lists all). → { ids: Set, edges: [...] } (edges between visible nodes only).
 */
export function visibleGraph(graph, focus, selected = null, { cap = 12 } = {}) {
  const types = BASE[focus] || BASE.guns;
  const ids = new Set([...graph.nodes.values()].filter((n) => types.includes(n.type)).map((n) => n.id));
  if (selected && graph.nodes.has(selected)) {
    ids.add(selected);
    for (const list of neighbours(graph, selected).values()) for (const id of list.slice(0, cap)) ids.add(id);
  }
  // in a non-gun focus, guns only show when linked to a visible centre node
  if (focus !== "guns") {
    const centre = CENTER[focus];
    for (const id of [...ids]) {
      const n = graph.nodes.get(id);
      if (n.type !== "gun" || id === selected) continue;
      const linked = graph.edges.some((e) => (e.a === id || e.b === id) && graph.nodes.get(e.a === id ? e.b : e.a)?.type === centre);
      if (!linked) ids.delete(id);
    }
  }
  const edges = graph.edges.filter((e) => ids.has(e.a) && ids.has(e.b));
  return { ids, edges };
}

// Clusters: every node has a home point (anchor). The centre type of the focus fills the inner rings, all other
// types the outer ones; each category (type + group: gun kind, accessory kind, caliber, discipline, drill
// category) gets its own sector, sized by its number of nodes, and within a sector the most recent entries sit
// nearest the centre. The force layout pulls each node towards its anchor, springs and collisions do the rest.
const TYPE_ORDER = ["gun", "accessory", "ammo", "discipline", "drill"];
const GAP = { gun: 120, accessory: 96, ammo: 96, discipline: 76, drill: 76 };   // space per node on a ring (with label)

function ringFill(list, r0, a0, w, cx, cy, out) {
  // list sorted newest first; fill rings from r0 outwards inside the sector [a0, a0 + w]
  let r = r0, i = 0;
  while (i < list.length) {
    const gap = GAP[list[i].type];
    const cap = r < 1 ? 1 : Math.max(1, Math.floor((r * w) / gap));
    const row = list.slice(i, i + cap);
    row.forEach((n, k) => {
      const a = a0 + (w * (k + 0.5)) / row.length;
      out.set(n.id, { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    });
    i += row.length;
    r = r < 1 ? gap * 0.8 : r + gap * 0.75;
  }
  return r;                                                      // first free radius
}

function clusters(nodes) {
  const by = new Map();
  for (const n of nodes) { const k = `${TYPE_ORDER.indexOf(n.type)}|${n.group || ""}`; if (!by.has(k)) by.set(k, []); by.get(k).push(n); }
  const byRecent = (a, b) => String(b.recent || "").localeCompare(String(a.recent || "")) || a.label.localeCompare(b.label);
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([, list]) => list.sort(byRecent));
}

function sectors(groups, r0, cx, cy, out, labels, start = null) {
  const total = groups.reduce((s, g) => s + g.length, 0);
  // first cluster centred at `start` (default: the top)
  let a = (start ?? -Math.PI / 2) - (Math.PI * groups[0].length) / Math.max(1, total);
  let rMax = r0;
  for (const list of groups) {
    const w = (2 * Math.PI * list.length) / total;
    const pad = groups.length > 1 ? Math.min(0.22, w * 0.18) : 0;     // a visible gap between clusters
    const end = ringFill(list, r0, a + pad, w - 2 * pad, cx, cy, out);
    rMax = Math.max(rMax, end);
    if (groups.length > 1) labels.push({ type: list[0].type, group: list[0].group || "", first: list[0], ids: list.map((n) => n.id), angle: a + w / 2, r: end, n: list.length });
    a += w;
  }
  return rMax;
}

// outer clusters follow the centre nodes they belong to (a CZ optic next to the CZ), by the mean angle of
// their linked centre anchors; general gear has no say
function orderByLinks(groups, graph, inner, out, cx, cy) {
  const angleOf = (list) => {
    let x = 0, y = 0;
    const ids = new Set(list.map((n) => n.id));
    for (const e of graph.edges) {
      if (e.kind === "general") continue;
      const other = ids.has(e.a) ? e.b : ids.has(e.b) ? e.a : null;
      const p = other && inner.has(other) ? out.get(other) : null;
      if (p) { const a = Math.atan2(p.y - cy, p.x - cx); x += Math.cos(a); y += Math.sin(a); }
    }
    return x || y ? Math.atan2(y, x) : null;
  };
  const withA = groups.map((g) => ({ g, a: angleOf(g) }));
  const norm = (a) => (a + Math.PI * 2.5) % (Math.PI * 2);        // 0 = top, clockwise
  withA.sort((p, q) => (p.a == null) - (q.a == null) || (p.a != null && norm(p.a) - norm(q.a)) || 0);
  return { groups: withA.map((x) => x.g), start: withA[0].a };
}

/** Cluster labels of the last anchorsFor call: [{type, group, angle, r, n}] (centre cx, cy of the canvas). */
export const clusterLabels = (vis) => vis._anchors?.labels || [];

/** Anchor point per visible node (Map id → {x, y}); cached on vis. */
export function anchorsFor(graph, vis, { focus = "guns", width = 800, height = 600 } = {}) {
  const key = `${focus}|${width}|${height}`;
  if (vis._anchors?.key === key) return vis._anchors.map;
  const labels = [];
  const centre = CENTER[focus];
  const cx = width / 2, cy = height / 2, out = new Map();
  const nodes = [...vis.ids].map((id) => graph.nodes.get(id));
  const inner = nodes.filter((n) => n.type === centre), outer = nodes.filter((n) => n.type !== centre);
  let r = 0;
  if (inner.length) {
    const groups = clusters(inner);
    // several clusters: start on a ring that holds them all side by side (capped for big catalogues)
    const r0 = inner.length === 1 || groups.length < 2 ? 0 : Math.min(170, Math.max(GAP[centre] * 0.6, (inner.length * GAP[centre]) / (2 * Math.PI)));
    r = sectors(groups, r0, cx, cy, out, labels);
  }
  if (outer.length) {
    const o = orderByLinks(clusters(outer), graph, new Set(inner.map((n) => n.id)), out, cx, cy);
    sectors(o.groups, Math.max(r, 0) + 80, cx, cy, out, labels, o.start);
  }
  vis._anchors = { key, map: out, labels };
  return out;
}

/**
 * Force layout step (in place): pos Map id → {x, y, vx, vy, fixed}. Repulsion between all nodes, springs on
 * edges, a pull to each node's cluster anchor (anchorsFor; stronger for centre-type nodes), then collisions.
 * Returns the summed movement.
 */
/** Drawn node radius per type (the page uses the same values), used for collisions. */
export const NODE_R = { gun: 40, accessory: 26, ammo: 26, discipline: 17, drill: 17 };

export function layoutStep(graph, vis, pos, { focus = "guns", alpha = 1, width = 800, height = 600 } = {}) {
  const ids = [...vis.ids];
  const centre = CENTER[focus];
  const cx = width / 2, cy = height / 2;
  const anchors = anchorsFor(graph, vis, { focus, width, height });
  const f = new Map(ids.map((id) => [id, { x: 0, y: 0 }]));
  for (let i = 0; i < ids.length; i++) {
    const p = pos.get(ids[i]);
    for (let j = i + 1; j < ids.length; j++) {
      const q = pos.get(ids[j]);
      let dx = p.x - q.x, dy = p.y - q.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) { dx = (i - j) * 0.5 || 0.5; dy = 0.5; d2 = 1; }
      const d = Math.sqrt(d2);
      const rep = Math.min(3000 / d2, 20) + (d < 70 ? (70 - d) * 0.4 : 0);
      f.get(ids[i]).x += (dx / d) * rep; f.get(ids[i]).y += (dy / d) * rep;
      f.get(ids[j]).x -= (dx / d) * rep; f.get(ids[j]).y -= (dy / d) * rep;
    }
  }
  for (const e of vis.edges) {
    const p = pos.get(e.a), q = pos.get(e.b);
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.max(1, Math.hypot(dx, dy));
    const len = e.kind === "general" ? 200 : e.kind === "fitted" || e.kind === "caliber" ? 120 : 150;
    // only the gun focus lets edges pull (an accessory leans to its gun); elsewhere the clusters hold the shape
    const k = focus !== "guns" ? 0 : e.kind === "general" ? 0.002 : 0.012;
    if (!k) continue;
    const s = (d - len) * k;
    f.get(e.a).x += (dx / d) * s; f.get(e.a).y += (dy / d) * s;
    f.get(e.b).x -= (dx / d) * s; f.get(e.b).y -= (dy / d) * s;
  }
  let moved = 0;
  for (const id of ids) {
    const p = pos.get(id), n = graph.nodes.get(id), home = anchors.get(id) || { x: cx, y: cy };
    const g = n.type === centre ? 0.08 : 0.05;
    const fx = f.get(id).x + (home.x - p.x) * g, fy = f.get(id).y + (home.y - p.y) * g;
    if (p.fixed) { p.vx = p.vy = 0; continue; }
    p.vx = (p.vx + fx * alpha) * 0.6; p.vy = (p.vy + fy * alpha) * 0.6;
    const v = Math.hypot(p.vx, p.vy), max = 30;
    if (v > max) { p.vx *= max / v; p.vy *= max / v; }
    p.x += p.vx; p.y += p.vy;
    moved += Math.abs(p.vx) + Math.abs(p.vy);
  }
  // collisions: nodes (with room for their labels) never overlap, however strong the pull to the centre
  for (let i = 0; i < ids.length; i++) {
    const p = pos.get(ids[i]), rp = NODE_R[graph.nodes.get(ids[i]).type] || 20;
    for (let j = i + 1; j < ids.length; j++) {
      const q = pos.get(ids[j]), rq = NODE_R[graph.nodes.get(ids[j]).type] || 20;
      let dx = q.x - p.x, dy = q.y - p.y;
      let d = Math.hypot(dx, dy);
      const min = rp + rq + 18;
      if (d >= min) continue;
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      const push = (min - d) / 2, ux = dx / d, uy = dy / d;
      const wp = p.fixed ? 0 : q.fixed ? 2 : 1, wq = q.fixed ? 0 : p.fixed ? 2 : 1;
      p.x -= ux * push * wp; p.y -= uy * push * wp;
      q.x += ux * push * wq; q.y += uy * push * wq;
    }
  }
  return moved;
}

/** Start positions for nodes without one. */
export function seedPositions(graph, vis, pos, { focus = "guns", width = 800, height = 600, rnd = Math.random } = {}) {
  const anchors = anchorsFor(graph, vis, { focus, width, height });
  const first = pos.size === 0;
  for (const id of [...vis.ids].filter((x) => !pos.has(x))) {
    // first build: start at the anchor; nodes revealed later grow out of the node they are linked to
    const e = first ? null : vis.edges.find((x) => (x.a === id && pos.has(x.b)) || (x.b === id && pos.has(x.a)));
    const from = e ? pos.get(e.a === id ? e.b : e.a) : anchors.get(id) || { x: width / 2, y: height / 2 };
    const a = rnd() * Math.PI * 2, r = e ? 20 + rnd() * 20 : rnd() * 8;
    pos.set(id, { x: from.x + Math.cos(a) * r, y: from.y + Math.sin(a) * r, vx: 0, vy: 0 });
  }
}
