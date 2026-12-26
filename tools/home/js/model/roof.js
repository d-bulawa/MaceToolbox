// Roof geometry (pure, unit tested in tests/roof.test.mjs). A roof is a set of bodies: the main gable plus
// roof.parts. Every body is a few plane facets { poly (convex, plan metres), cover (where the roof really
// covers the house: without a dormer's own eaves), a, b, c (height above ground = a·x + b·y + c) }.
// The visible roof is the upper envelope of all facets: where another body is higher, a facet is cut away.
// So a dormer opens the main roof, and a lower wing runs into it, without anybody drawing the seams.
//   gable    ridge along axis; eave = height of the roof surface at the box edge, rise up to the ridge.
//            The overhang continues the slope outside the box (so it hangs lower than eave).
//   hip      four slopes of one pitch
//   lean     slopes only up from the named sides ("se" = eaves south and east, walls on the others); pitch in degrees
//   dormer   flat top at eave over its box, side = where its window looks (n|s|e|w); its cheeks reach down
//            to the roof below
//   flat     a slab on top of eave
import { wallLoop, outerWalls } from "./house.js";

const EPS = 1e-6;
export const ROOF_THICK = 0.18;                    // edge of the roof (fascia)
const val = (f, x, y) => f.a * x + f.b * y + f.c;

/** Part of a convex polygon where g(x, y) = a·x + b·y + c >= 0. */
export function clipHalf(poly, [a, b, c]) {
  const out = [], g = (p) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], gp = g(p), gq = g(q);
    if (gp >= -EPS) out.push(p);
    if ((gp > EPS && gq < -EPS) || (gp < -EPS && gq > EPS)) { const t = gp / (gp - gq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out.length >= 3 && polyArea(out) > 1e-5 ? out : null;
}
const polyArea = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);

/** Inner half planes of a convex polygon (either winding). */
function halves(poly) {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], n = [q[1] - p[1], p[0] - q[0]], L = Math.hypot(...n) || 1;
    const h = [n[0] / L, n[1] / L, -(n[0] * p[0] + n[1] * p[1]) / L];
    return h[0] * cx + h[1] * cy + h[2] >= 0 ? h : h.map((v) => -v);
  });
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Slopes rising with k from the given sides of box: each facet is where its own plane is the lowest. */
function slopes(box, sides, k, eave, o, verge) {
  const [x0, y0, x1, y1] = box, has = (s) => sides.includes(s);
  const planes = [];
  if (has("n")) planes.push({ a: 0, b: k, c: eave - k * y0 });
  if (has("s")) planes.push({ a: 0, b: -k, c: eave + k * y1 });
  if (has("w")) planes.push({ a: k, b: 0, c: eave - k * x0 });
  if (has("e")) planes.push({ a: -k, b: 0, c: eave + k * x1 });
  const whole = rect(x0 - (has("w") ? o : verge), y0 - (has("n") ? o : verge), x1 + (has("e") ? o : verge), y1 + (has("s") ? o : verge));
  return planes.map((p) => {
    let poly = whole;
    for (const q of planes) if (q !== p && poly) poly = clipHalf(poly, [q.a - p.a, q.b - p.b, q.c - p.c]);
    return poly && { ...p, poly, cover: poly, rim: whole };
  }).filter(Boolean);
}

/** The bodies of a floor's roof: [{ kind, facets, cheeks: [[p, q]…], carry: [x0, y0, x1, y1] }]. */
export function roofBodies(floor) {
  const r = floor.roof;
  if (!r) return [];
  const xs = floor.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = floor.walls.flatMap((w) => [w.a[1], w.b[1]]);
  const main = { ...r, kind: "gable", box: r.box || [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], eave: floor.elevation + (r.eave ?? floor.wallHeight) };
  return [main, ...(r.parts || [])].map((p) => {
    // the walls that carry this body stand in its box (a default box runs along the wall axes)
    const tol = p === main && !r.box ? 0.35 : 0.005, [bx, by, bx1, by1] = p.box;
    return { ...bodyOf(p), carry: [bx - tol, by - tol, bx1 + tol, by1 + tol] };
  });
}
function bodyOf(p) {
  const [x0, y0, x1, y1] = p.box, o = p.overhang, w = x1 - x0, d = y1 - y0;
  if (p.kind === "gable") {
    const half = (p.axis === "x" ? d : w) / 2;
    return { kind: p.kind, facets: slopes(p.box, p.axis === "x" ? "ns" : "we", p.rise / half, p.eave, o, p.verge ?? o), cheeks: [] };
  }
  if (p.kind === "hip") return { kind: p.kind, facets: slopes(p.box, "nswe", p.rise / (Math.min(w, d) / 2), p.eave, o, o), cheeks: [] };
  if (p.kind === "lean") return { kind: p.kind, facets: slopes(p.box, p.sides, Math.tan(p.pitch * Math.PI / 180), p.eave, o, p.verge ?? 0), cheeks: [] };
  const top = p.kind === "flat" ? p.eave + 0.15 : p.eave;
  if (p.kind === "flat") { const poly = rect(x0 - o, y0 - o, x1 + o, y1 + o); return { kind: p.kind, facets: [{ a: 0, b: 0, c: top, poly, cover: poly, rim: poly }], cheeks: [] }; }
  // dormer: eaves at the front and along the cheeks, none at the back (there it meets the roof)
  const e = (s) => ({ n: "s", s: "n", e: "w", w: "e" }[p.side] === s ? 0 : o);
  const poly = rect(x0 - e("w"), y0 - e("n"), x1 + e("e"), y1 + e("s"));
  const edges = { n: [[x0, y0], [x1, y0]], s: [[x0, y1], [x1, y1]], w: [[x0, y0], [x0, y1]], e: [[x1, y0], [x1, y1]] };
  const cheeks = ["n", "s", "w", "e"].filter((s) => s !== p.side && e(s)).map((s) => edges[s]);
  return { kind: p.kind, top, facets: [{ a: 0, b: 0, c: top, poly, cover: rect(...p.box), rim: poly }], cheeks };
}

const inside = (poly, x, y) => halves(poly).every(([a, b, c]) => a * x + b * y + c >= -1e-4);

/** Height above ground of the roof surface over a plan point (null: no roof there); skip leaves one body out. */
export function roofTop(bodies, x, y, skip = null) {
  let top = null;
  for (const b of bodies) if (b !== skip) for (const f of b.facets) if (inside(f.cover, x, y)) { const h = val(f, x, y); if (top == null || h > top) top = h; }
  return top;
}

/** Does a wall at this point carry a roof (not just stand under somebody's overhang)? */
export const carriesRoof = (bodies, x, y) => bodies.some(({ carry: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1);

/** What one sees: [{ poly, a, b, c, rim: [[p, q]…] (outer edges that get a fascia) }]. */
export function roofFacets(bodies) {
  const out = [];
  for (const body of bodies) for (const f of body.facets) {
    let pieces = [f.poly];
    for (const other of bodies) if (other !== body) for (const g of other.facets) {
      // cut away: inside the other's cover and below its surface
      const cut = [...halves(g.cover), [g.a - f.a, g.b - f.b, g.c - f.c - 1e-4]];
      pieces = pieces.flatMap((p) => {
        const keep = [];
        let rest = p;
        for (const h of cut) {
          if (!rest) break;
          const o = clipHalf(rest, h.map((v) => -v));
          if (o) keep.push(o);
          rest = clipHalf(rest, h);
        }
        return rest ? keep : [p];                      // no overlap: leave the piece whole
      });
    }
    const lines = halves(f.rim), on = (p) => lines.some(([a, b, c]) => Math.abs(a * p[0] + b * p[1] + c) < 1e-4);
    const same = (p, q) => lines.some(([a, b, c]) => Math.abs(a * p[0] + b * p[1] + c) < 1e-4 && Math.abs(a * q[0] + b * q[1] + c) < 1e-4);
    for (const poly of pieces) out.push({ poly, a: f.a, b: f.b, c: f.c, rim: poly.map((p, i) => [p, poly[(i + 1) % poly.length]]).filter(([p, q]) => on(p) && same(p, q)) });
  }
  return out;
}

/** Triangles of the roof (flat xyz lists, y up): the surface with its edges, and the dormer cheeks. */
export function roofTriangles(floor) {
  const bodies = roofBodies(floor), roof = [], cheek = [];
  const quad = (to, a, b, c, d) => to.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const f of roofFacets(bodies)) {
    const P = ([x, y], drop = 0) => [x, val(f, x, y) - drop, y];
    for (let i = 1; i < f.poly.length - 1; i++) roof.push(...P(f.poly[0]), ...P(f.poly[i]), ...P(f.poly[i + 1]));
    for (const [p, q] of f.rim) quad(roof, P(p), P(q), P(q, ROOF_THICK), P(p, ROOF_THICK));
  }
  for (const b of bodies) for (const [p, q] of b.cheeks) {
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.05)), top = b.top - 0.01;
    const at = (i) => { const x = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n; return [x, Math.min(top, roofTop(bodies, x, y, b) ?? top), y]; };
    for (let i = 0; i < n; i++) { const s = at(i), e = at(i + 1); if (s[1] < top || e[1] < top) quad(cheek, s, e, [e[0], top, e[2]], [s[0], top, s[2]]); }
  }
  return { roof, cheek };
}

/** Outline of the storey for its closed lid: the loop of its outer walls (null when they do not close). */
export const outline = (floor) => wallLoop(floor) || wallLoop({ walls: [...outerWalls(floor).keys()] });
