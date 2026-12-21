// Home graph: the book as a net of nodes like Obsidian's graph view. Pure data and layout, no DOM;
// tests/graph.test.mjs. ui/home.js draws it.
//
// Nodes: gun, accessory, ammo, discipline (BDS codes that probably fit an active gun), drill (drills for the
// gun group). Edges: gun–accessory (accessory.gunId; general gear like ear protection links to every active gun
// as "general"), gun–ammo (same caliber), gun–discipline (fitOf yes), gun–drill (drill gun group).
// A focus (guns, accessories, ammo, disciplines, drills) decides which node types form the base graph; the
// neighbours of a selected node are added on top (expandFor).
import { canon, fitOf } from "./disciplines.js";
import { DRILL_GUN } from "./drills.js";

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
 * → { nodes: Map id → node, edges: [{a, b, kind}] }; node = {id, type, label, sub, ref: {section, view}, photo, kind}.
 */
export function buildGraph(book, data = {}, { lang = "en" } = {}) {
  const nodes = new Map();
  const edges = [];
  const add = (n) => { nodes.set(n.id, n); return n; };
  const guns = Object.values(book.guns || {}).filter((g) => !g.archived);
  for (const g of guns) add({ id: `gun:${g.id}`, type: "gun", label: gunLabel(g), sub: g.caliber || "", kind: g.kind, photo: g.photos?.[0] || "", ref: { section: "guns", view: g.id } });
  for (const a of Object.values(book.accessories || {})) {
    if (a.gunId && !nodes.has(`gun:${a.gunId}`)) continue;            // belongs to an archived gun
    add({ id: `acc:${a.id}`, type: "accessory", label: a.name || a.kind, sub: a.kind, kind: a.kind, photo: a.photos?.[0] || "", ref: { section: "accessories", view: a.id } });
    if (a.gunId) edges.push({ a: `gun:${a.gunId}`, b: `acc:${a.id}`, kind: "fitted" });
    else for (const g of guns) edges.push({ a: `gun:${g.id}`, b: `acc:${a.id}`, kind: "general" });
  }
  for (const m of Object.values(book.ammo || {}).filter((x) => !x.archived)) {
    add({ id: `ammo:${m.id}`, type: "ammo", label: [m.maker, m.bullet, m.weight ? `${m.weight} gr` : ""].filter(Boolean).join(" ") || m.caliber, sub: m.caliber, photo: m.photos?.[0] || "", ref: { section: "ammo", view: m.id } });
    for (const g of guns) if (sameCaliber(g.caliber, m.caliber)) edges.push({ a: `gun:${g.id}`, b: `ammo:${m.id}`, kind: "caliber" });
  }
  if (data.disciplines) {
    const carts = data.disciplines.cartridges || {};
    for (const d of data.disciplines.disciplines || []) {
      const fits = guns.filter((g) => fitOf(d, g, carts).fit === "yes");
      if (!fits.length) continue;
      const id = `disc:${d.code}:${d.cls}`;
      add({ id, type: "discipline", label: `${d.code} ${d.cls}`, sub: `${d.discipline} · ${d.distance}`, code: d.code, ref: { section: "disciplines", view: null, code: d.code } });
      for (const g of fits) edges.push({ a: `gun:${g.id}`, b: id, kind: "fits" });
    }
  }
  if (data.drills) {
    for (const dr of data.drills.drills || []) {
      const fits = guns.filter((g) => dr.guns.includes(DRILL_GUN[g.kind]));
      if (!fits.length) continue;
      const id = `drill:${dr.id}`;
      add({ id, type: "drill", label: lang === "de" && dr.nameDe ? dr.nameDe : dr.name, sub: dr.cat, cat: dr.cat, ref: { section: "drills", view: null, drill: dr.id } });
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

/**
 * Force layout step (in place): pos Map id → {x, y, vx, vy, fixed}. Repulsion between all nodes, springs on
 * edges, a pull to the centre (stronger for centre-type nodes). Returns the summed movement.
 */
/** Drawn node radius per type (the page uses the same values), used for collisions. */
export const NODE_R = { gun: 40, accessory: 26, ammo: 26, discipline: 17, drill: 17 };

export function layoutStep(graph, vis, pos, { focus = "guns", alpha = 1, width = 800, height = 600 } = {}) {
  const ids = [...vis.ids];
  const centre = CENTER[focus];
  const cx = width / 2, cy = height / 2;
  const f = new Map(ids.map((id) => [id, { x: 0, y: 0 }]));
  for (let i = 0; i < ids.length; i++) {
    const p = pos.get(ids[i]);
    for (let j = i + 1; j < ids.length; j++) {
      const q = pos.get(ids[j]);
      let dx = p.x - q.x, dy = p.y - q.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) { dx = (i - j) * 0.5 || 0.5; dy = 0.5; d2 = 1; }
      const d = Math.sqrt(d2);
      const rep = Math.min(9000 / d2, 40) + (d < 70 ? (70 - d) * 0.4 : 0);
      f.get(ids[i]).x += (dx / d) * rep; f.get(ids[i]).y += (dy / d) * rep;
      f.get(ids[j]).x -= (dx / d) * rep; f.get(ids[j]).y -= (dy / d) * rep;
    }
  }
  for (const e of vis.edges) {
    const p = pos.get(e.a), q = pos.get(e.b);
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.max(1, Math.hypot(dx, dy));
    const len = e.kind === "general" ? 200 : e.kind === "fitted" || e.kind === "caliber" ? 120 : 150;
    const k = e.kind === "general" ? 0.004 : 0.02;
    const s = (d - len) * k;
    f.get(e.a).x += (dx / d) * s; f.get(e.a).y += (dy / d) * s;
    f.get(e.b).x -= (dx / d) * s; f.get(e.b).y -= (dy / d) * s;
  }
  let moved = 0;
  for (const id of ids) {
    const p = pos.get(id), n = graph.nodes.get(id);
    const g = n.type === centre ? 0.04 : 0.008;
    const fx = f.get(id).x + (cx - p.x) * g, fy = f.get(id).y + (cy - p.y) * g;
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

/** Start positions for nodes without one: centre types on a small ring, others around their first neighbour. */
export function seedPositions(graph, vis, pos, { focus = "guns", width = 800, height = 600, rnd = Math.random } = {}) {
  const centre = CENTER[focus];
  const fresh = [...vis.ids].filter((id) => !pos.has(id));
  const centres = fresh.filter((id) => graph.nodes.get(id).type === centre);
  centres.forEach((id, i) => {
    const a = (i / Math.max(1, centres.length)) * Math.PI * 2;
    const r = centres.length > 1 ? 60 + centres.length * 6 : 0;
    pos.set(id, { x: width / 2 + Math.cos(a) * r, y: height / 2 + Math.sin(a) * r, vx: 0, vy: 0 });
  });
  for (const id of fresh) {
    if (pos.has(id)) continue;
    const e = vis.edges.find((x) => (x.a === id && pos.has(x.b)) || (x.b === id && pos.has(x.a)));
    const anchor = e ? pos.get(e.a === id ? e.b : e.a) : { x: width / 2, y: height / 2 };
    const a = rnd() * Math.PI * 2, r = 80 + rnd() * 60;
    pos.set(id, { x: anchor.x + Math.cos(a) * r, y: anchor.y + Math.sin(a) * r, vx: 0, vy: 0 });
  }
}
