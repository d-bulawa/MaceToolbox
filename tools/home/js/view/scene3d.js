// 3D view with three.js (vendor/three, MIT). Renders only on change (camera move, data, resize, theme),
// never in a loop (a 90° turn animates for a moment); pixel ratio capped so phones stay smooth.
// The 3D mode is an isometric 3/4 view (orthographic, fixed tilt) that turns in 90° steps to all four
// sides; drag pans, wheel/pinch zooms. Light walls, thick floor slabs and soft shadows (the look of
// Xiaomi Home 3D, Dennis 2026-12-10). Device buttons and room names are HTML
// overlays (view/overlay.js) placed with project(); this module only draws the house.
// World axes: plan x → x, plan y → z, height → y (see toWorld).

import * as THREE from "../../vendor/three/three.module.min.js";
import { OrbitControls } from "../../vendor/three/OrbitControls.min.js";
import { wallFrame, cutWall, bounds, project, pointInPolygon, polyDist } from "../model/geometry.js";
import { wallHeightOf, openingsOf, houseBounds, roomAt, ceilingAt, outerWalls, wallReach, under } from "../model/house.js";
import { roofBodies, roofTop, carriesRoof, roofTriangles, outline, ROOF_THICK } from "../model/roof.js";
import { palette, roomColor } from "./colors.js";
import { MOOD_LIGHT } from "./moods.js";
import { furnitureGroup } from "./furniture.js";

export const MAX_PIXEL_RATIO = 1.75;
// cutaway: outer walls that face the camera are cut to this height on the top shown floor (a doll's
// house look: the rooms stay visible, the back walls keep their full height)
export const CUT_H = 0.9;
const SLOPE_STEP = 0.2;   // m: wall pieces under a sloped ceiling
// room names sit this far outside the house (main.js LABEL_MARGIN plus half a label); the view fits it
export const NAME_RING = 1.6;
// the start view fills the screen with the floor plus this much room for the names (labels may reach a bit further)
const FILL_RING = 1.1;
export const ISO_TILT = 50 * Math.PI / 180;            // 3/4 view from above: steeper than true isometric (35.26°), so walls hide less of the rooms
const TURN_MS = 420, SLAB = 0.18;
export const toWorld = (floor, [x, y], z = 0) => [x, floor.elevation + z, y];

/** Can this browser make a WebGL context? (no renderer is kept) */
export function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

/**
 * createScene3D(host, { onFrame(view), onLost(), insets() }) → api or null (no WebGL).
 * insets() → { left, right, top, bottom } in px: screen edges covered by buttons; the start view fills the rest.
 * view passed to onFrame: { mode, width, height, project(world) → { x, y, depth, visible } }.
 */
export function createScene3D(host, { onFrame, onLost, insets } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power", preserveDrawingBuffer: false });
  } catch { return null; }
  if (!renderer.getContext()) return null;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.className = "hm-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);

  const scene = new THREE.Scene();
  // soft daylight: sky fill plus one sun that casts soft shadows (follows the house, not the camera)
  const hemi = new THREE.HemisphereLight(0xfffaf3, 0xe2d8cc, 2.5);   // lint-ok warm daylight (light colours, not UI colours)
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.25);            // lint-ok
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  const fill = new THREE.AmbientLight(0xfff4e6, 0.45);                // lint-ok lifts the wall sides
  scene.add(hemi, fill, sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.13 }));
  // light mood (moods.js) and the lamps that are on: pools of light on their room's floor plus a glow
  let mood = "day", lamps = [], glassMats = [], sunBox = null;
  const lampGroup = new THREE.Group();
  scene.add(lampGroup);
  ground.rotateX(-Math.PI / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  const camera = ortho;
  let mode = "3d", quarter = 0, turnAnim = 0;   // quarter: which of the four sides faces the viewer
  let controls = null;

  const houseGroup = new THREE.Group();
  let shades = new Map(), tempMode = false;
  scene.add(houseGroup);
  let house = null, vis = new Map(), showRoof = false, colors = palette(), focus = null;
  let solids = [];          // meshes used for the "behind a wall" test
  let fitBox = null;        // bounds + height of what is shown, for reset()
  let fitted = false;       // still the start view (not panned or zoomed by hand): turns and resizes re-fill it

  let lost = false;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; onLost?.(); });

  // ── render on demand ──
  let queued = false;
  function requestRender() {
    if (queued || lost) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; renderNow(); });
  }
  function renderNow() {
    if (lost) return;
    controls?.update();
    renderer.render(scene, camera);
    camera.updateMatrixWorld();
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const width = host.clientWidth, height = host.clientHeight, el = m.elements;
    onFrame?.({ mode, width, height, project: (w) => project(w, el, width, height) });
  }

  function makeControls() {
    controls?.dispose();
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;           // damping needs a render loop
    controls.screenSpacePanning = true;
    controls.zoomToCursor = true;
    controls.minZoom = 0.4; controls.maxZoom = 10;
    // no free orbit: the view turns only in 90° steps (turn()); drag pans in both modes
    controls.enableRotate = false;
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.addEventListener("change", requestRender);
    controls.addEventListener("start", () => { fitted = false; host.toggleAttribute("data-moving", true); });
    controls.addEventListener("end", () => { host.toggleAttribute("data-moving", false); requestRender(); });
  }

  // ── geometry ──
  function disposeGroup(g) {
    g.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    g.clear();
  }

  /** Outer walls of a floor whose outside faces the camera (they get cut down in the cutaway). */
  function frontWalls(floor) {
    const az = azimuth(quarter), cam = [Math.sin(az), Math.cos(az)];
    return new Set([...outerWalls(floor)].filter(([, n]) => n[0] * cam[0] + n[1] * cam[1] > 0.2).map(([w]) => w.id));
  }

  /**
   * Height of a wall's top above its floor: top(along, x, z) with the places where it jumps or bends.
   * Outer walls close up to the storey above, or (roof shown) to the underside of the roof, so there are
   * no gaps between the floors and the gables are filled; nothing sticks out through the roof. Otherwise
   * the wall height, lowered by sloped ceilings.
   */
  function wallTop(floor, wall, normal, { upper, bodies, underRoof }) {
    const { length, dir } = wallFrame(wall), H = wallHeightOf(floor, wall);
    const roofAt = (x, z) => { const y = bodies ? roofTop(bodies, x, z) : null; return y == null ? null : y - ROOF_THICK - floor.elevation; };
    const fixed = wall.height != null;
    const covered = (along) => !!normal && !!upper && under(upper, [wall.a[0] + dir[0] * along, wall.a[1] + dir[1] * along], normal);
    // right beside a wall of the storey above it is that wall which goes on up to the roof
    const beside = (along) => !!normal && !!upper && upper.walls.some((w) => {
      const f = wallFrame(w), rx = wall.a[0] + dir[0] * along - w.a[0], ry = wall.a[1] + dir[1] * along - w.a[1];
      const t = rx * f.dir[0] + ry * f.dir[1], reach = w.thickness / 2 + 0.1;
      return t > -reach && t < f.length + reach && Math.abs(rx * f.normal[0] + ry * f.normal[1]) < reach;
    });
    const top = (along, x, z) => {
      if (fixed) return H;
      let r = roofAt(x, z);
      // a slope often ends on the wall's axis: its outer face and the corner beyond its end follow the axis
      const on = Math.max(0.0015, Math.min(length - 0.0015, along));
      if (!normal && r != null) {
        // an inner wall may stand half under a dormer: the lower face counts, or its top would pierce the cheek
        const ax = wall.a[0] + dir[0] * along, az = wall.a[1] + dir[1] * along, o = wall.thickness / 2;
        r = Math.min(r, roofAt(ax - dir[1] * o, az + dir[0] * o) ?? r, roofAt(ax + dir[1] * o, az - dir[0] * o) ?? r);
      }
      if (normal && covered(on)) {
        // beside the knee walls of the storey above, this wall also closes the little gap up to the roof
        const up = upper.elevation - floor.elevation;
        return r != null && r < up + 1 ? r : up;
      }
      if (normal && r != null && underRoof && carriesRoof(bodies, x, z) && (!beside(along) || r < upper.elevation - floor.elevation + 1)) return Math.max(0.02, r);
      return Math.max(0.02, Math.min(H, ceilingAt(floor, x, z), ceilingAt(floor, wall.a[0] + dir[0] * on, wall.a[1] + dir[1] * on), r ?? Infinity));
    };
    const breaks = [];
    if (!fixed && (floor.slopes?.length || bodies || upper)) {
      for (let k = SLOPE_STEP; k < length; k += SLOPE_STEP) breaks.push(k);
      const cross = (px, py, nx, ny) => { const den = dir[0] * nx + dir[1] * ny; if (Math.abs(den) > 0.1) breaks.push(((px - wall.a[0]) * nx + (py - wall.a[1]) * ny) / den); };
      for (const sl of floor.slopes || []) { const u = [sl.b[0] - sl.a[0], sl.b[1] - sl.a[1]], L = Math.hypot(...u); for (const e of [sl.a, sl.b]) cross(e[0], e[1], u[0] / L, u[1] / L); }
      for (const b of bodies || []) for (const f of b.facets) f.cover.forEach((p, i) => { const q = f.cover[(i + 1) % f.cover.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; cross(p[0], p[1], (q[1] - p[1]) / L, (p[0] - q[0]) / L); });
      for (const b of bodies || []) { const [x0, y0, x1, y1] = b.carry; cross(x0, y0, 1, 0); cross(x1, y0, 1, 0); cross(x0, y0, 0, 1); cross(x0, y1, 0, 1); }
      // where the storey above ends
      if (normal && upper) for (let k = 0; k < length; k += SLOPE_STEP) {
        let lo = k, hi = Math.min(length, k + SLOPE_STEP);
        const state = (k) => covered(k) * 2 + beside(k), c = state(lo);
        if (state(hi) === c) continue;
        for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (state(m) === c) lo = m; else hi = m; }
        breaks.push((lo + hi) / 2);
      }
    }
    return { top, covered, breaks: breaks.filter((k) => k > 0.01 && k < length - 0.01), shaped: breaks.length > 0 };
  }

  const patterns = {};

  /** One merged, vertex-coloured mesh for all wall boxes of a floor (few draw calls). closed: only the
   * outside of the house (a shell, or a facade floor under the chosen one). */
  function wallMesh(floor, ghost, cut = null, { closed = false, ...above } = {}) {
    const pos = [], nor = [], col = [];
    // a shell floor (not lived in) is the plain outside of the house: wall colour, no dark cut on top
    const side = new THREE.Color(colors.wall), top = new THREE.Color(closed ? colors.wall : colors.wallTop);
    const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    const bp = box.getAttribute("position"), bn = box.getAttribute("normal");
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    const painted = ghost || closed ? [] : floor.rooms.filter((r) => r.wallColor);
    let lowered = 0;
    const paints = new Map(), paint = (hex) => paints.get(hex) || paints.set(hex, new THREE.Color(hex)).get(hex);
    const outer = outerWalls(floor);
    const coat = (w) => w.outside || house?.outside?.wall || null, coated = !ghost && [...outer.keys()].some(coat);
    // outside paint of a wall face at [x, z] with normal n; null: the face looks into a room. Where walls meet,
    // the end of one lies in the outer face of the other and takes its paint (an inner wall's end too).
    const inRoom = (x, z) => floor.rooms.some((r) => pointInPolygon([x, z], r.polygon));
    const coatAt = (wall, x, z, n) => {
      const out = outer.get(wall), own = out ? n.x * out[0] + n.z * out[1] : 0;
      if (own < -0.5 || inRoom(x + n.x * 0.06, z + n.z * 0.06)) return null;
      if (own > 0.5) return coat(wall);
      for (const [o, on] of outer) {
        if (o === wall || n.x * on[0] + n.z * on[1] < 0.9) continue;
        const f = wallFrame(o), rx = x - o.a[0], rz = z - o.a[1], t = rx * f.dir[0] + rz * f.dir[1];
        if (Math.abs(rx * on[0] + rz * on[1] - o.thickness / 2) < 0.08 && t > -0.6 && t < f.length + 0.6) return coat(o);
      }
      return out ? coat(wall) : null;                                     // the reveals of its windows and doors
    };
    // tops hidden under the next storey or the roof: dark ones would show as hairlines in a light wall
    const hiddenTop = closed || !!above.upper || !!above.bodies;
    for (const wall of floor.walls) {
      if (closed && !floor.shell && !outer.has(wall)) continue;
      const { length, dir, angle } = wallFrame(wall), T = wall.thickness;
      const low = cut?.has(wall.id) ? CUT_H : Infinity;
      const shape = wallTop(floor, wall, outer.get(wall), ghost ? {} : above);
      const out = outer.get(wall), holes = openingsOf(floor, wall.id);
      // an inner wall ends inside the outer wall it meets: its dark edge must not touch the facade
      const [reachA, reachB] = ["a", "b"].map((e) => {
        const reach = wallReach(floor, wall, e);
        return out || ![...outer.keys()].some((o) => polyDist(wall[e], [o.a, o.b]) < o.thickness / 2 + 0.05) ? reach : Math.max(0, reach - 0.06);
      });
      // painted rooms: split the wall's boxes where a room's corner meets the wall, so each piece faces one room
      const cuts = [];
      for (const r of painted) for (const [x, y] of r.polygon) {
        const rx = x - wall.a[0], ry = y - wall.a[1], along = rx * dir[0] + ry * dir[1], off = Math.abs(rx * -dir[1] + ry * dir[0]);
        if (off <= T && along > 0.01 && along < length - 0.01) cuts.push(along);
      }
      // sloped ceilings, storeys above and the roof: the wall's top follows them, so the wall is cut into short pieces
      const sloped = shape.shaped;
      if (sloped) cuts.push(...shape.breaks);
      // top at a point of a piece, looked up just inside the piece (the height may jump at its end)
      const topAt = (along, x, z, mid) => { const k = Math.sign(mid - along) * 0.0015; return Math.min(low, shape.top(along + k, x + dir[0] * k, z + dir[1] * k)); };
      const onAxis = (along, mid) => topAt(along, wall.a[0] + dir[0] * along, wall.a[1] + dir[1] * along, mid);
      let H = Math.min(low, wallHeightOf(floor, wall));
      if (sloped) {
        const at = [0, ...shape.breaks, length].sort((x, y) => x - y);
        H = Math.max(0.05, ...at.slice(1).flatMap((to, k) => [onAxis(at[k], (at[k] + to) / 2), onAxis(to, (at[k] + to) / 2)])) + (low < Infinity ? 0 : 0.5);   // the faces of a thick wall reach a bit higher than its axis
      }
      const boxes = cutWall(length, H, holes).flatMap((b) => {
        const at = [...new Set(cuts.filter((c) => c > b.from + 0.01 && c < b.to - 0.01))].sort((x, y) => x - y);
        if (!at.length) return [b];
        const edges = [b.from, ...at, b.to];
        // inner joints get no end faces (they would flicker against the neighbour's)
        return edges.slice(1).map((to, k) => ({ ...b, from: edges[k], to, joinFrom: k > 0, joinTo: k < edges.length - 2 }));
      }).filter((b) => !sloped || Math.max(onAxis(b.from, (b.from + b.to) / 2), onAxis(b.to, (b.from + b.to) / 2)) > b.bottom + 0.02);
      // close corners: extra pieces reach to the outside of the wall they meet (wallReach)
      for (const b of [...boxes]) {
        if (reachA > 0.01 && b.from <= 1e-6) { boxes.push({ ...b, from: -reachA, to: b.from, corner: true, joinTo: true }); b.joinFrom = true; }
        if (reachB > 0.01 && b.to >= length - 1e-6) { boxes.push({ ...b, from: b.to, to: length + reachB, corner: true, joinFrom: true, joinTo: false }); b.joinTo = true; }
      }
      for (const b of boxes) {
        const { from, to } = b;
        const mid = (from + to) / 2;
        const cx = wall.a[0] + dir[0] * mid, cz = wall.a[1] + dir[1] * mid;
        s.set(to - from, b.top - b.bottom, T);
        p.set(cx, floor.elevation + (b.bottom + b.top) / 2, cz);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
        m.compose(p, q, s);
        nm.getNormalMatrix(m);
        for (let i = 0; i < bp.count; i += 3) {
          const lx = bn.getX(i);
          if ((lx > 0.9 && b.joinTo) || (lx < -0.9 && b.joinFrom)) continue;
          // the end at a window or door shows only within the opening; elsewhere it lies against the next piece
          const hole = Math.abs(lx) > 0.9 && !b.corner ? holes.find((o) => Math.abs(lx > 0 ? o.offset - o.width / 2 - to : o.offset + o.width / 2 - from) < 1e-4) : null;
          if (!hole && Math.abs(lx) > 0.9 && !b.corner && holes.some((o) => from > o.offset - o.width / 2 - 1e-4 && to < o.offset + o.width / 2 + 1e-4)) continue;
          // one triangle: a side face takes the paint of the room it faces (room.wallColor), if any
          const tri = [0, 1, 2].map((k) => {
            const w = v.fromBufferAttribute(bp, i + k).applyMatrix4(m).clone();
            // under a slope the top corners drop to the ceiling there (never below the piece's bottom)
            if (sloped && w.y > floor.elevation + b.top - 1e-4) {
              const along = (w.x - wall.a[0]) * dir[0] + (w.z - wall.a[1]) * dir[1];
              const y = floor.elevation + Math.max(b.bottom + 0.02, Math.min(b.top, topAt(along, w.x, w.z, mid)));
              if (y < w.y - 0.05) lowered++;
              w.y = y;
            }
            if (hole) w.y = Math.max(floor.elevation + hole.sill, Math.min(w.y, floor.elevation + hole.sill + hole.height));
            return w;
          });
          n.fromBufferAttribute(bn, i).applyMatrix3(nm).normalize();
          let c = n.y > 0.9 && b.top >= H - 1e-6 ? top : side;
          if (painted.length && Math.abs(n.y) < 0.5) {
            const cx = (tri[0].x + tri[1].x + tri[2].x) / 3 + n.x * 0.06, cz = (tri[0].z + tri[1].z + tri[2].z) / 3 + n.z * 0.06;
            const r = painted.find((x) => pointInPolygon([cx, cz], x.polygon));
            if (r) c = paint(r.wallColor);
          }
          if (coated && (c === side || (c === top && hiddenTop))) {
            const x = (tri[0].x + tri[1].x + tri[2].x) / 3, z = (tri[0].z + tri[1].z + tri[2].z) / 3;
            const hexOut = Math.abs(n.y) < 0.5 ? coatAt(wall, x, z, n) : outer.has(wall) && ((c === side && openingsOf(floor, wall.id).find((o) => o.surround)?.surround) || coat(wall));   // sills like the surround
            if (hexOut) c = paint(hexOut);
            // inside the wall it meets: no dark edge may touch that wall's face
            else if (b.corner && out && !cut?.size && Math.abs(n.y) < 0.5) c = paint(coat(wall) || colors.wall);
          }
          // a top under the next storey is lit and painted like the facade, or it shows as a line there
          if (n.y > 0.5 && b.top >= H - 1e-6 && out && hiddenTop && shape.covered(Math.max(0.0015, Math.min(length - 0.0015, mid)))) { n.set(out[0], 0, out[1]); if (c === top) c = side; }
          for (const t of tri) { pos.push(t.x, t.y, t.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
        }
      }
    }
    box.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: ghost, opacity: ghost ? 0.16 : 1, depthWrite: !ghost });
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData.floor = floor.id;
    mesh.userData.lowered = lowered;
    mesh.castShadow = !ghost;   // shadows fall on the ground only: inside, they would grey out the room colours
    return mesh;
  }

  function glassMesh(floor, cut = null, bodies = null) {
    const geos = [];
    for (const o of floor.openings) {
      if (o.kind !== "window" || cut?.has(o.wall)) continue;
      const wall = floor.walls.find((w) => w.id === o.wall);
      const { dir, angle } = wallFrame(wall);
      const cx = wall.a[0] + dir[0] * o.offset, cz = wall.a[1] + dir[1] * o.offset;
      const top = Math.min(o.sill + o.height, ceilingAt(floor, cx, cz) - 0.02, ((bodies && roofTop(bodies, cx, cz)) ?? Infinity) - ROOF_THICK - floor.elevation);   // a window under a slope ends at the ceiling
      if (top < o.sill + 0.1) continue;
      const g = new THREE.BoxGeometry(o.width, top - o.sill, 0.03);
      g.rotateY(-angle);
      g.translate(cx, floor.elevation + (o.sill + top) / 2, cz);
      geos.push(g.toNonIndexed());
      g.dispose();
    }
    if (!geos.length) return null;
    const merged = mergeGeos(geos);
    const m = new THREE.MeshLambertMaterial({ color: colors.glass, transparent: true, opacity: 0.35, depthWrite: false });
    glassMats.push(m);
    return new THREE.Mesh(merged, m);
  }

  /** Painted window surrounds (opening.surround) and mouldings (wall.band) on the outside of the walls. */
  function trimMesh(floor, cut = null) {
    const outer = outerWalls(floor), geos = [], W = 0.16, OUT = 0.035;
    for (const [wall, n] of outer) {
      const { length, dir, angle } = wallFrame(wall), T = wall.thickness;
      const strip = (from, to, y0, y1, color, deep = false) => {      // deep: lines the opening through the wall
        const off = deep ? 0 : T / 2 + OUT / 2 - 0.005;
        const g = new THREE.BoxGeometry(to - from, y1 - y0, deep ? T : OUT).toNonIndexed(), mid = (from + to) / 2, c = new THREE.Color(color);
        g.rotateY(-angle);
        g.translate(wall.a[0] + dir[0] * mid + n[0] * off, floor.elevation + (y0 + y1) / 2, wall.a[1] + dir[1] * mid + n[1] * off);
        g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute("position").count }, () => [c.r, c.g, c.b]).flat(), 3));
        geos.push(g);
      };
      const low = cut?.has(wall.id) ? CUT_H : Infinity;
      if (wall.band && wall.band.z + wall.band.h <= low) strip(0, length, wall.band.z, wall.band.z + wall.band.h, wall.band.color);
      if (low < Infinity) continue;
      for (const o of openingsOf(floor, wall.id)) {
        if (!o.surround) continue;
        const a = o.offset - o.width / 2, b = o.offset + o.width / 2, y0 = o.sill, y1 = o.sill + o.height;
        strip(a - W, a, y0, y1, o.surround); strip(b, b + W, y0, y1, o.surround);
        strip(a - W, b + W, y1, y1 + W, o.surround);
        if (y0 > 0.02) strip(a - W, b + W, Math.max(0, y0 - W), y0, o.surround);
        strip(a, a + 0.01, y0, y1, o.surround, true); strip(b - 0.01, b, y0, y1, o.surround, true); strip(a, b, y0, y0 + 0.01, o.surround, true);
      }
    }
    if (!geos.length) return null;
    return new THREE.Mesh(mergeGeos(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
  }

  function floorMeshes(floor, ghost, closed) {
    const out = [];
    const mat = (color, kind) => new THREE.MeshLambertMaterial({ color, map: !ghost && kind ? pattern(kind) : null, transparent: ghost, opacity: ghost ? 0.12 : 1, depthWrite: !ghost });
    // a thick slab: the room polygons (they tile the floor) or, without rooms, the outline of the walls
    const slab = (poly, color, kind = null, top = floor.elevation + 0.002) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y))), { depth: SLAB, bevelEnabled: false });
      g.rotateX(Math.PI / 2);              // shape xy → world xz (plan y → +z), extruded downwards
      g.translate(0, top, 0);
      const m = new THREE.Mesh(g, mat(color, kind));
      m.castShadow = !ghost;
      return m;
    };
    const rooms = closed ? [] : floor.rooms;
    if (!rooms.length) {
      const loop = outline(floor);
      const b = bounds([...floor.walls.flatMap((w) => [w.a, w.b])]);
      if (loop) out.push(slab(loop, closed ? colors.shell : colors.floor));
      // a shell floor is closed on top (flat roof of a wing that has no floor above it)
      if (loop && closed && !ghost) out.push(slab(loop, house?.outside?.roof || colors.roof, null, floor.elevation + floor.wallHeight + 0.002));
      else if (b.w && b.h) out.push(slab([[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]], colors.floor));
    }
    for (const r of rooms) {
      const color = roomColor(colors, r, shades.get(`${floor.id}:${r.id}`), tempMode);
      const mesh = slab(r.polygon, color, r.floor);
      mesh.userData.room = r.id;
      mesh.userData.key = `${floor.id}:${r.id}`;
      mesh.userData.r = r;
      out.push(mesh);
    }
    return out;
  }

  /** Grey pattern of a floor covering (multiplied with the room colour), one texture per kind, kept for
   * the life of the view: planks for wood, square tiles for tile, large slabs for stone, a diagonal chequerboard for checker. 256 px = SIZE m. */
  function pattern(kind) {
    if (patterns[kind]) return patterns[kind];
    const SIZE = { wood: 1.2, boards: 1.32, tile: 0.6, stone: 1.2, checker: 0.85 }[kind] || 1;
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";                                            // lint-ok neutral base of a grey mask
    x.fillRect(0, 0, 256, 256);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const shade = (a) => `rgba(0,0,0,${a})`;                         // lint-ok mask shades, not UI colours
    if (kind === "wood") {
      const rows = 8, hgt = 256 / rows;                              // planks 15 cm wide
      for (let r = 0; r < rows; r++) {
        let at = -rnd() * 256;
        while (at < 256) {
          const len = 140 + rnd() * 120;
          x.fillStyle = shade(rnd() * 0.07);
          x.fillRect(at, r * hgt, len, hgt);
          x.fillStyle = shade(0.16);
          x.fillRect(at, r * hgt, 1.5, hgt);                         // end joint
          at += len;
        }
        x.fillStyle = shade(0.2);
        x.fillRect(0, r * hgt, 256, 1.5);                            // long joint
      }
    } else if (kind === "boards") {
      // old floorboards (Dennis's photo): 22 cm wide, running through the room, grain and knots
      const rows = 6, hgt = 256 / rows;
      for (let r = 0; r < rows; r++) {
        x.fillStyle = shade(rnd() * 0.08);
        x.fillRect(0, r * hgt, 256, hgt);
        for (let k = 0; k < 7; k++) { x.fillStyle = shade(0.03 + rnd() * 0.04); x.fillRect(rnd() * 256, r * hgt + 3 + rnd() * (hgt - 6), 40 + rnd() * 120, 1); }
        for (let k = 0; k < 2; k++) { x.fillStyle = shade(0.22); x.beginPath(); x.ellipse(rnd() * 256, r * hgt + 6 + rnd() * (hgt - 12), 2.5, 1.6, 0, 0, Math.PI * 2); x.fill(); }
        x.fillStyle = shade(0.3);
        x.fillRect(0, r * hgt, 256, 2);                              // gap between boards
      }
    } else if (kind === "checker") {
      // diagonal chequerboard (Dennis's DG bath): every second tile nearly black, grout lines between
      const img = x.getImageData(0, 0, 256, 256), px = img.data, s2 = 128;
      for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) {
        const a = u + v, b = u - v + 256, dark = (Math.floor(a / s2) + Math.floor(b / s2)) % 2 === 1;
        const edge = Math.min(a % s2, s2 - (a % s2), b % s2, s2 - (b % s2)) < 1.2;
        const g = edge ? 170 : dark ? 34 : 250, i = (v * 256 + u) * 4;
        px[i] = px[i + 1] = px[i + 2] = g;
      }
      x.putImageData(img, 0, 0);
    } else {
      const n = kind === "tile" ? 2 : 3;
      const step = 256 / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = shade(rnd() * (kind === "tile" ? 0.03 : 0.06)); x.fillRect(i * step, j * step, step, step); }
      x.fillStyle = shade(kind === "tile" ? 0.18 : 0.12);
      for (let i = 0; i < n; i++) { x.fillRect(i * step, 0, 2, 256); x.fillRect(0, i * step, 256, 2); }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1 / SIZE, 1 / SIZE);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return (patterns[kind] = tex);
  }

  /** The whole roof (model/roof.js): one mesh for the surfaces, one in the wall colour for dormer cheeks. */
  function roofMesh(floor) {
    const g = new THREE.Group();
    const { roof, cheek } = roofTriangles(floor);
    for (const [tri, color] of [[roof, house?.outside?.roof || colors.roof], [cheek, house?.outside?.cladding || house?.outside?.wall || colors.wall]]) {
      if (!tri.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
      m.castShadow = true;
      g.add(m);
    }
    return g;
  }

  function build() {
    disposeGroup(houseGroup);
    solids = [];
    glassMats = [];
    if (!house) return;
    const shown = [];
    // the cutaway applies to the top solid floor in 3D, unless the roof closes the house
    const solidTop = [...house.floors].reverse().find((f) => (vis.get(f.id) || "solid") === "solid");
    const roofed = showRoof ? roofFloor() : null, roofOn = !!roofed;
    const bodies = roofed ? roofBodies(roofed) : null;
    for (const f of house.floors) {
      const how = vis.get(f.id) || "solid";
      if (how === "hidden") continue;
      const ghost = how === "ghost";
      const g = new THREE.Group();
      g.name = f.id;
      // a facade floor under a chosen upper floor is closed like a shell
      const closed = f.shell || (!ghost && !!f.facade && f !== solidTop);
      for (const m of floorMeshes(f, ghost, closed)) g.add(m);
      const cut = !ghost && mode === "3d" && !roofOn && f === solidTop && !f.shell ? frontWalls(f) : null;
      // the storey on top of this one (an attic under the roof does not close the gables)
      const upper = ghost || (roofed && f.elevation >= roofed.elevation) ? null : house.floors.filter((x) => x.elevation > f.elevation).slice(0, 1).find((x) => (vis.get(x.id) || "solid") === "solid") || null;
      const underRoof = !!roofed && f.elevation <= roofed.elevation;
      const walls = wallMesh(f, ghost, cut, { closed, upper, bodies: underRoof ? bodies : null, underRoof });
      g.add(walls);
      if (!ghost) { solids.push(walls); const glass = glassMesh(f, cut, underRoof ? bodies : null); if (glass) g.add(glass); const trim = trimMesh(f, cut); if (trim) g.add(trim); shown.push(f); }
      if (!ghost && f.furniture?.length) { const fu = furnitureGroup(closed && !f.shell ? { ...f, furniture: f.furniture.filter((x) => !f.rooms.some((r) => pointInPolygon(x.at, r.polygon))) } : f, { cut, cutH: CUT_H }); fu.position.y = f.elevation; g.add(fu); }
      if (showRoof && f.roof && !ghost && f === roofFloor()) g.add(roofMesh(f));
      houseGroup.add(g);
    }
    const ids = shown.map((f) => f.id);
    const hb = houseBounds(house, ids.length ? ids : null);
    const lo = shown.length ? Math.min(...shown.map((f) => f.elevation)) : 0;
    const hi = shown.length ? Math.max(...shown.map((f) => f.elevation + f.wallHeight)) : 3;
    // room names sit around the house (LABEL_MARGIN in main.js): fit that ring too
    // the start view fills the screen with the chosen floor (lower floors may run off the bottom edge)
    const ff = shown.find((f) => f.id === focus);
    const fill = ff ? { ...houseBounds(house, [ff.id]), lo: ff.elevation, hi: ff.elevation + ff.wallHeight } : { ...hb, lo, hi };
    fitBox = { ...hb, w: hb.w + 2 * NAME_RING, h: hb.h + 2 * NAME_RING, lo, hi, fill };
    // ground shadow catcher and the sun's shadow box follow the house
    const size = Math.max(hb.w, hb.h, 4) * 3;
    ground.scale.set(size, size, 1);
    // below the lowest floor or the lowest outdoor piece (a garden that lies lower than the house)
    const low = Math.min(0, house.floors[0]?.elevation ?? 0, ...house.floors.flatMap((f) => (f.furniture || []).map((x) => f.elevation + Math.min(0, x.z || 0) + SLAB)));
    ground.position.set(hb.cx, low - SLAB - 0.01, hb.cy);
    sunBox = { cx: hb.cx, cy: hb.cy, lo, hi, r: Math.max(hb.w, hb.h, hi - lo) * 0.9 + 2 };
    applyMood();
    buildLamps();
  }

  /** Sun (or moon) at the mood's elevation, always from the same side; a low sun gets a bigger shadow box. */
  function placeSun() {
    if (!sunBox) return;
    const { cx, cy, lo, hi, r } = sunBox;
    const e = MOOD_LIGHT[mood].sun[2] * Math.PI / 180, hx = -0.55, hz = -0.83;
    const d = r * 1.7;
    sun.position.set(cx + hx * Math.cos(e) * d, hi + Math.sin(e) * d, cy + hz * Math.cos(e) * d);
    sun.target.position.set(cx, lo, cy);
    const k = 1.3 / Math.max(Math.sin(e), 0.4);
    Object.assign(sun.shadow.camera, { left: -r * k, right: r * k, top: r * k, bottom: -r * k, near: 0.5, far: r * 6 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  /** Room floors: colour (tint, temperature, glow) and, in the evening, a warm glow of rooms with a light on. */
  function paintRooms() {
    const k = MOOD_LIGHT[mood].lamp * 0.32;
    houseGroup.traverse((o) => {
      if (!o.userData.key) return;
      const sh = shades.get(o.userData.key);
      o.material.color.set(roomColor(colors, o.userData.r, sh, tempMode));
      o.material.emissive.setHex(sh?.glow ? 0xffb066 : 0x000000);   // lint-ok lamp light
      o.material.emissiveIntensity = sh?.glow ? k : 0;
    });
  }
  function applyMood() {
    paintRooms();
    const m = MOOD_LIGHT[mood];
    hemi.color.setHex(m.sky); hemi.groundColor.setHex(m.ground); hemi.intensity = m.hemi;
    fill.color.setHex(m.amb[0]); fill.intensity = m.amb[1];
    sun.color.setHex(m.sun[0]); sun.intensity = m.sun[1];
    ground.material.opacity = m.shadow;
    for (const g of glassMats) { g.emissive.setHex(0xffc98a); g.emissiveIntensity = m.glass * 0.9; g.opacity = 0.35 + m.glass * 0.45; }   // lint-ok lit windows
    placeSun();
  }

  // one soft round texture for the lamp pools and glows, made once
  let poolTex = null;
  function softTexture() {
    if (poolTex) return poolTex;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)");   // lint-ok alpha mask
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    poolTex = new THREE.CanvasTexture(c);
    return poolTex;
  }
  function clearLamps() {
    for (const o of lampGroup.children) { if (!o.isSprite) o.geometry.dispose(); o.material.dispose(); }   // sprites share one geometry
    lampGroup.clear();
  }
  /** Lamps that are on (from main): a pool of light clipped to the lamp's room and a glow at the lamp. */
  function buildLamps() {
    clearLamps();
    if (!house) return;
    const strength = MOOD_LIGHT[mood].lamp;
    for (const l of lamps) {
      const f = house.floors.find((x) => x.id === l.floor);
      if (!f || (vis.get(f.id) || "solid") !== "solid" || f.shell) continue;
      const k = Math.min(1, strength * l.level);
      if (k <= 0) continue;
      const R = 3 + 0.8 * l.level, y = f.elevation + 0.012;
      const room = roomAt(f, l.at, pointInPolygon);
      const poly = room ? room.polygon : [[l.at[0] - R, l.at[1] - R], [l.at[0] + R, l.at[1] - R], [l.at[0] + R, l.at[1] + R], [l.at[0] - R, l.at[1] + R]];
      const geo = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([px, py]) => new THREE.Vector2(px, py))));
      // shape xy → world xz; UVs centre the soft texture on the lamp
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i);
        uv.setXY(i, (px - l.at[0]) / (2 * R) + 0.5, (py - l.at[1]) / (2 * R) + 0.5);
        pos.setXYZ(i, px, y, py);
      }
      pos.needsUpdate = true; uv.needsUpdate = true;
      geo.computeBoundingSphere();
      const tex = softTexture();
      const pool = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: l.color, transparent: true, opacity: 0.95 * k, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      pool.renderOrder = 2;
      lampGroup.add(pool);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: l.color, transparent: true, opacity: 0.9 * k, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.position.set(l.at[0], f.elevation + l.z, l.at[1]);
      glow.scale.setScalar(0.5 + 0.5 * l.level);
      glow.renderOrder = 3;
      lampGroup.add(glow);
    }
  }
  // the roof sits on the highest solid floor that has one; a floor above it (an attic) stays under it
  const roofFloor = () => [...house.floors].reverse().find((f) => f.roof && (vis.get(f.id) || "solid") === "solid") || null;

  // ── camera ──
  function resize() {
    if (fitted) { reset(); return; }
    fit(false);
    requestRender();
  }

  const azimuth = (q) => Math.PI / 4 + q * (Math.PI / 2);
  /** camera direction (from the target) for an azimuth; the top view looks straight down */
  function dirFor(az) {
    if (mode === "top") return new THREE.Vector3(0, 1, 0.0001);
    return new THREE.Vector3(Math.cos(ISO_TILT) * Math.sin(az), Math.sin(ISO_TILT), Math.cos(ISO_TILT) * Math.cos(az));
  }
  /** Frustum that fits the shown floors from every one of the four sides (so a turn never clips). */
  function fit(resetZoom) {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    const b = fitBox || { cx: 0, cy: 0, w: 10, h: 10, lo: 0, hi: 3, minX: -5, maxX: 5, minY: -5, maxY: 5 };
    let ex = 1, ey = 1;
    const corners = [];
    for (const x of [b.cx - b.w / 2, b.cx + b.w / 2]) for (const z of [b.cy - b.h / 2, b.cy + b.h / 2]) for (const y of [b.lo - SLAB, b.hi]) corners.push(new THREE.Vector3(x, y, z));
    const c = new THREE.Vector3(b.cx, (b.lo + b.hi) / 2, b.cy);
    for (const q of mode === "top" ? [0] : [0, 1, 2, 3]) {
      const d = dirFor(azimuth(q)).normalize();
      const right = new THREE.Vector3(0, 1, 0).cross(d).normalize();
      if (mode === "top") right.set(1, 0, 0);
      const up = d.clone().cross(right).normalize();
      for (const p of corners) { const v = p.clone().sub(c); ex = Math.max(ex, Math.abs(v.dot(right))); ey = Math.max(ey, Math.abs(v.dot(up))); }
    }
    const margin = w < 760 ? 1.12 : 1.18;
    const half = Math.max(ex, ey * (w / h)) * margin;
    ortho.left = -half; ortho.right = half; ortho.top = half * (h / w); ortho.bottom = -half * (h / w);
    if (resetZoom) ortho.zoom = 1;
    ortho.updateProjectionMatrix();
  }

  function placeCamera(target, az) {
    const d = dirFor(az).normalize().multiplyScalar(80);
    ortho.position.copy(target).add(d);
    ortho.up.set(0, 1, 0);
    ortho.lookAt(target);
  }

  /**
   * Start view (Dennis): zoomed in so the shown floor fills the free part of the screen (between the
   * button columns), seen from azimuth az. The frustum itself (fit) still covers every side at zoom 1.
   */
  function fillView(az, box = null, ring = FILL_RING) {
    const hb = box || fitBox?.fill || { cx: 0, cy: 0, w: 10, h: 10, lo: 0, hi: 3 }, b = hb;
    const w = Math.max(1, host.clientWidth), hgt = Math.max(1, host.clientHeight);
    const c = new THREE.Vector3(hb.cx, mode === "top" ? b.lo : (b.lo + b.hi) / 2, hb.cy);
    const d = dirFor(az).normalize();
    const right = mode === "top" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(d).normalize();
    const up = d.clone().cross(right).normalize();
    // the house plus a little room for the names around it (they sit LABEL_MARGIN outside)
    const ys = mode === "top" ? [b.lo] : [b.lo - SLAB, b.hi];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [hb.cx - hb.w / 2 - ring, hb.cx + hb.w / 2 + ring]) for (const z of [hb.cy - hb.h / 2 - ring, hb.cy + hb.h / 2 + ring]) for (const y of ys) {
      const v = new THREE.Vector3(x, y, z).sub(c);
      const px = v.dot(right), py = v.dot(up);
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const ins = { left: 0, right: 0, top: 0, bottom: 0, ...(insets?.() || {}) };
    // padding for the name labels, which stick out of the ring by half their size
    const px = w < 760 ? 44 : 60, py = w < 760 ? 18 : 28;
    const fw = Math.max(40, w - ins.left - ins.right - 2 * px), fh = Math.max(40, hgt - ins.top - ins.bottom - 2 * py);
    // world units per px at zoom 1 are (right - left) / w
    const zx = fw / ((x1 - x0) * w / (ortho.right - ortho.left));
    const zy = fh / ((y1 - y0) * hgt / (ortho.top - ortho.bottom));
    const zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, Math.min(zx, zy)));
    // the box centre goes to the middle of the free area
    const perPx = (ortho.right - ortho.left) / w / zoom;
    const dx = (ins.left + px + fw / 2 - w / 2) * perPx, dy = (hgt / 2 - (ins.top + py + fh / 2)) * perPx;
    const target = c.clone().addScaledVector(right, (x0 + x1) / 2 - dx).addScaledVector(up, (y0 + y1) / 2 - dy);
    return { target, zoom };
  }

  /** Zoom into a room (its cluster button was tapped): the room fills the free area, animated. */
  function focusRoom(poly, floor) {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const box = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY, lo: floor.elevation, hi: floor.elevation + Math.min(floor.wallHeight, 1.2) };
    const end = fillView(azimuth(quarter), box, 0.6);
    end.zoom = Math.max(end.zoom, ortho.zoom);           // never zoom out on a tap
    const t0 = performance.now(), z0 = ortho.zoom, s0 = controls.target.clone(), az = azimuth(quarter);
    fitted = false;
    cancelAnimationFrame(turnAnim);
    const step = (now) => {
      const k = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (now - t0) / TURN_MS), e = 1 - Math.pow(1 - k, 3);
      ortho.zoom = z0 + (end.zoom - z0) * e; ortho.updateProjectionMatrix();
      controls.target.copy(s0).lerp(end.target, e);
      placeCamera(controls.target, az);
      host.toggleAttribute("data-moving", k < 1);
      renderNow();
      if (k < 1) turnAnim = requestAnimationFrame(step); else { controls.update(); requestRender(); }
    };
    turnAnim = requestAnimationFrame(step);
  }

  /** Default camera for the current mode and what is shown. */
  function reset() {
    fit(true);
    const az = azimuth(quarter);
    const { target, zoom } = fillView(az);
    ortho.zoom = zoom;
    ortho.updateProjectionMatrix();
    placeCamera(target, az);
    controls.target.copy(target);
    controls.update();
    fitted = true;
    requestRender();
  }

  function setMode(m) {
    mode = m === "top" ? "top" : "3d";
    makeControls();
    build();          // the cutaway exists only in 3D
    reset();
  }

  /** Turn the iso view by 90° (dir +1 = clockwise seen from above), animated unless reduced motion. */
  function turn(dir) {
    if (mode === "top") return;
    const from = azimuth(quarter);
    quarter = (quarter + (dir > 0 ? 1 : 3)) % 4;
    const to = from + (dir > 0 ? 1 : -1) * (Math.PI / 2);
    cancelAnimationFrame(turnAnim);
    // pivot: the centre of the building (Dennis), not the point in the middle of the screen. A panned view
    // keeps its offset, turned with the house, so the building stays where it is on screen.
    const b = fitBox || { cx: 0, cy: 0 };
    const start = controls.target.clone();
    const pivot = new THREE.Vector3(b.cx, start.y, b.cy);
    const offset = start.clone().sub(pivot);
    const Y = new THREE.Vector3(0, 1, 0);
    const turned = (az) => pivot.clone().add(offset.clone().applyAxisAngle(Y, az - from));
    // the start view stays filled: the other side of the house may be wider, so zoom and centre follow
    const z0 = ortho.zoom, end = fitted ? fillView(to) : null;
    const fix = end ? end.target.clone().sub(turned(to)) : new THREE.Vector3();
    const targetAt = (az, e = 1) => turned(az).addScaledVector(fix, e);
    const zoomAt = (e) => { if (end) { ortho.zoom = z0 + (end.zoom - z0) * e; ortho.updateProjectionMatrix(); } };
    const finish = () => { zoomAt(1); controls.target.copy(targetAt(to)); placeCamera(controls.target, to); controls.update(); requestRender(); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { build(); finish(); return; }
    host.toggleAttribute("data-moving", true);
    const t0 = performance.now();
    let rebuilt = false;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / TURN_MS), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      if (k >= 0.5 && !rebuilt) { rebuilt = true; build(); }   // the cutaway follows the new front
      const az = from + (to - from) * e;
      zoomAt(e);
      controls.target.copy(targetAt(az, e));
      placeCamera(controls.target, az);
      renderNow();
      if (k < 1) turnAnim = requestAnimationFrame(step);
      else { host.toggleAttribute("data-moving", false); finish(); }
    };
    turnAnim = requestAnimationFrame(step);
  }


  /** Keyboard: left/right turn the iso view by 90° (3D), arrows pan (top view, or with Shift), +/- zoom. */
  function key(e) {
    const panPx = 40;
    const pan = mode === "top" || e.shiftKey;
    switch (e.key) {
      case "ArrowLeft": pan ? controls.pan(panPx, 0) : turn(-1); break;
      case "ArrowRight": pan ? controls.pan(-panPx, 0) : turn(1); break;
      case "ArrowUp": controls.pan(0, panPx); break;
      case "ArrowDown": controls.pan(0, -panPx); break;
      case "+": case "=": zoom(1.2); break;
      case "-": case "_": zoom(1 / 1.2); break;
      default: return false;
    }
    if (pan || e.key === "ArrowUp" || e.key === "ArrowDown") fitted = false;
    controls.update();
    requestRender();
    return true;
  }
  function zoom(f) { fitted = false; ortho.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, ortho.zoom * f)); ortho.updateProjectionMatrix(); controls.update(); requestRender(); }

  // ── occlusion: is a world point hidden behind a solid wall? ──
  const ray = new THREE.Raycaster();
  function occluded(world) {
    if (!solids.length) return false;
    const target = new THREE.Vector3(...world);
    // orthographic: rays are parallel to the view direction, so start far back along it
    const from = camera.isOrthographicCamera
      ? camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(-100).add(target)
      : camera.position.clone();
    const dir = target.clone().sub(from);
    const d = dir.length();
    ray.set(from, dir.normalize());
    ray.far = d - 0.15;                 // a point on the wall surface itself is not behind it
    return ray.intersectObjects(solids, false).length > 0;
  }

  const ro = new ResizeObserver(() => { resize(); renderNow(); });   // at once: a new size empties the canvas (the hero image scrolls away)
  ro.observe(host);

  makeControls();
  return {
    canvas,
    setHouse(h, visibility, { roof = false, keepCamera = false, focus: f = null } = {}) {
      house = h; vis = visibility; showRoof = roof; focus = f;
      build();
      if (!keepCamera) reset(); else requestRender();
    },
    setMode, reset, key, zoom, turn, occluded, requestRender, focusRoom,
    /** light mood: day | golden | blue | night (moods.js) */
    setMood(m) { if (!MOOD_LIGHT[m] || m === mood) return; mood = m; applyMood(); buildLamps(); requestRender(); },
    get mood() { return mood; },
    /** lamps that are on: [{ floor, at: [x, y], z, level 0–1, color 0xRRGGBB }] */
    setLamps(list) { lamps = list || []; buildLamps(); requestRender(); },
    get lampCount() { return lampGroup.children.length / 2; },
    /** pieces of furniture drawn (tests) */
    get furnitureCount() { let n = 0; houseGroup.traverse((o) => { n += o.userData.furnitureCount || 0; }); return n; },
    /** wall corners lowered by a sloped ceiling on a floor (tests) */
    sloped(id) { return houseGroup.getObjectByName(id)?.children.find((c) => c.userData.floor === id)?.userData.lowered ?? null; },
    /** the button columns changed size: the start view (if still untouched) fills the new free area */
    refill() { if (fitted && !host.hasAttribute("data-moving")) reset(); },
    get quarter() { return quarter; },
    /** screen position of the building centre at floor level (tests: the turn pivot stays put) */
    get centreOnScreen() { const b = fitBox || { cx: 0, cy: 0, lo: 0 }; ortho.updateMatrixWorld(); const v = new THREE.Vector3(b.cx, controls.target.y, b.cy).project(ortho); return [Math.round((v.x + 1) / 2 * host.clientWidth), Math.round((1 - v.y) / 2 * host.clientHeight)]; },
    /** room floors: lights on glow, temperature bands in the temperature view (recoloured in place) */
    shade(next, temp) {
      shades = next; tempMode = temp;
      paintRooms();
      requestRender();
    },
    recolor() { colors = palette(); build(); requestRender(); },
    get mode() { return mode; },
    get info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio() }; },
    loseContext() { renderer.getContext().getExtension("WEBGL_lose_context")?.loseContext(); },
    dispose() { ro.disconnect(); controls?.dispose(); disposeGroup(houseGroup); clearLamps(); poolTex?.dispose(); Object.values(patterns).forEach((p) => p.dispose()); renderer.dispose(); canvas.remove(); },
  };
}

function mergeGeos(geos) {
  const pos = [], nor = [], col = [];
  for (const g of geos) { pos.push(...g.getAttribute("position").array); nor.push(...g.getAttribute("normal").array); col.push(...(g.getAttribute("color")?.array || [])); g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  if (col.length) out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
