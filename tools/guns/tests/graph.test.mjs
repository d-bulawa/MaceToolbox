// Home graph: nodes and edges from the sample book plus the discipline and drill catalogues, the visible part
// per focus and selection, and a layout that settles without overlapping nodes.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildGraph, visibleGraph, neighbours, layoutStep, seedPositions, anchorsFor, clusterLabels, NODE_R, CENTER, FOCI } from "../js/model/graph.js";
import { sampleBook } from "../js/data/sample.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const data = { disciplines: read("../disciplines/bds.json"), drills: read("../drills/drills.json") };
const book = sampleBook();
const graph = buildGraph(book, data);
const gunId = (model) => `gun:${Object.values(book.guns).find((g) => g.model.includes(model)).id}`;
const accId = (name) => `acc:${Object.values(book.accessories).find((a) => a.name.includes(name)).id}`;
const edge = (a, b) => graph.edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));

test("every node has a type, a label and a way into its section", () => {
  assert.ok(graph.nodes.size > 10);
  for (const n of graph.nodes.values()) {
    assert.ok(NODE_R[n.type], n.id);
    assert.ok(n.label, n.id);
    assert.ok(["guns", "accessories", "ammo", "disciplines", "drills"].includes(n.ref.section), n.id);
  }
  for (const e of graph.edges) assert.ok(graph.nodes.has(e.a) && graph.nodes.has(e.b), `${e.a}–${e.b}`);
});

test("accessories, ammunition, disciplines and drills link to the right guns", () => {
  const cz = gunId("Shadow"), ar = gunId("AR15");
  assert.equal(edge(cz, accId("Venom"))?.kind, "fitted");
  assert.equal(edge(ar, accId("Venom")), undefined);
  assert.equal(edge(cz, accId("Impact Sport"))?.kind, "general");      // general gear: every gun
  assert.equal(edge(ar, accId("Impact Sport"))?.kind, "general");
  const ammo9 = [...neighbours(graph, cz).get("ammo")].map((id) => graph.nodes.get(id).sub);
  assert.ok(ammo9.length && ammo9.every((c) => /9/.test(c)), ammo9.join());
  assert.ok(neighbours(graph, cz).get("discipline").length > 5);
  assert.ok(neighbours(graph, ar).get("drill").length > 5);
});

test("each focus shows its centre type; guns only when linked", () => {
  for (const f of FOCI) {
    const vis = visibleGraph(graph, f);
    assert.ok([...vis.ids].some((id) => graph.nodes.get(id).type === CENTER[f]), f);
    for (const e of vis.edges) assert.ok(vis.ids.has(e.a) && vis.ids.has(e.b));
  }
  const g = visibleGraph(graph, "guns");
  assert.ok(![...g.ids].some((id) => graph.nodes.get(id).type === "discipline"), "disciplines only after a tap");
  const sel = visibleGraph(graph, "guns", gunId("Shadow"), { cap: 5 });
  const discs = [...sel.ids].filter((id) => graph.nodes.get(id).type === "discipline");
  assert.equal(discs.length, 5);
});

test("layout settles and nodes do not overlap", () => {
  const vis = visibleGraph(graph, "guns");
  const pos = new Map();
  let i = 0;
  const rnd = () => ((i = (i * 9301 + 49297) % 233280) / 233280);
  seedPositions(graph, vis, pos, { width: 1000, height: 700, rnd });
  for (let k = 0; k < 200; k++) layoutStep(graph, vis, pos, { alpha: 1 - k / 200, width: 1000, height: 700 });
  const ids = [...vis.ids];
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
    const p = pos.get(ids[a]), q = pos.get(ids[b]);
    const min = NODE_R[graph.nodes.get(ids[a]).type] + NODE_R[graph.nodes.get(ids[b]).type];
    assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= min, `${ids[a]} overlaps ${ids[b]}`);
  }
  for (const p of pos.values()) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
});

test("clusters by category; the most recently used sit nearest the centre", () => {
  const b = sampleBook();
  const wall = data.drills.drills.find((d) => d.name === "Wall Drill");
  b.sessions.s_wall = { id: "s_wall", date: "2026-12-20", kind: "training", gunId: Object.keys(b.guns)[0], ammoId: "", discipline: wall.name, shots: 0, series: [] };
  const g = buildGraph(b, data);
  assert.equal(g.nodes.get(`drill:${wall.id}`).recent, "2026-12-20");
  const vis = visibleGraph(g, "drills");
  const a = anchorsFor(g, vis, { focus: "drills", width: 1000, height: 700 });
  const dist = (id) => Math.hypot(a.get(id).x - 500, a.get(id).y - 350);
  const sameCat = [...vis.ids].filter((id) => g.nodes.get(id).group === wall.cat && id !== `drill:${wall.id}`);
  assert.ok(sameCat.length > 1);
  for (const id of sameCat) assert.ok(dist(`drill:${wall.id}`) <= dist(id) + 0.01, id);
  const labels = clusterLabels(vis).filter((c) => c.type === "drill");
  assert.equal(new Set(labels.map((c) => c.group)).size, data.drills.categories.filter((c) => data.drills.drills.some((d) => d.cat === c.id)).length);
  // one cluster = one contiguous sector: the angles of its nodes stay within its share of the circle
  for (const c of labels) {
    const share = (2 * Math.PI * c.n) / vis.ids.size + 0.01;
    for (const id of c.ids) {
      const ang = Math.atan2(a.get(id).y - 350, a.get(id).x - 500);
      const diff = Math.abs(((ang - c.angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      assert.ok(diff <= share / 2 + 0.01, `${id} outside its cluster`);
    }
  }
});
