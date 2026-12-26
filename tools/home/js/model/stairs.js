// Stairs with a quarter turn at the bottom (0.25.0), pure geometry. Local axes as in view/furniture.js:
// the straight flight rises from +z to −z, `d` is its length including the turn, `w` its width, `h` the rise.
// turn −1: you step in from local −x, 1: from +x; the inner corner (newel) is on that side.
// The step lines are drawn over from wedge to straight: every line cuts the walking line (middle of the
// flight) at the same distance, and its inner end moves away from the newel little by little.

const RISE = 0.19;

/** @returns {{ n, rise, lines: [{ inner, outer }], treads: [polygon], side: { inner: [], outer: [] } }}
 *  lines[k] is the front edge of step k + 1 (0 … n, the last one is the edge of the upper floor);
 *  side lists hold [x, z, k] along the inner and the outer edge, corners with a fractional k. */
export function turnedStairs({ w, d, h, turn }) {
  const s = turn < 0 ? 1 : -1;                                   // worked out for turn −1, mirrored for 1
  const n = Math.max(3, Math.round(h / RISE)), rise = h / n;
  const D = Math.max(d, w + 0.2), straight = D - w;
  const arc = Math.PI * w / 4, total = arc + straight;           // walking line: quarter circle, then straight
  const px = -w / 2, pz = d / 2 - w;                             // inner corner
  const blend = Math.min(arc, straight), end = arc + blend, pow = end / blend;
  // the step line at distance t along the walking line; o = [side of the outer edge, place on it]
  const lineAt = (t) => {
    const i = t >= end ? t - arc : blend * (Math.max(0, t) / end) ** pow;
    const a = Math.min(t, arc) / (w / 2);
    const m = t <= arc ? [Math.sin(a) * w / 2, Math.cos(a) * w / 2] : [w / 2, arc - t];
    // from the inner point (0, −i) through m to the outer edge x = w or z = w (seen from the inner corner)
    const dx = m[0], dz = m[1] + i;
    const kx = dx > 1e-9 ? w / dx : Infinity, kz = dz > 1e-9 ? (w + i) / dz : Infinity, k = Math.min(kx, kz);
    return { in: [0, -i], out: [dx * k, dz * k - i], front: kz < kx - 1e-9 };
  };
  const world = ([x, z]) => [s * (px + x), pz + z];
  const raw = Array.from({ length: n + 1 }, (_, k) => lineAt(k * total / n));
  const outer = [], inner = raw.map((l, k) => [...world(l.in), k]);
  raw.forEach((l, k) => {
    const b = raw[k - 1];
    if (b?.front && !l.front) {                                  // the outer corner lies within step k
      const before = w - b.out[0], after = w - l.out[1];
      outer.push([...world([w, w]), k - 1 + before / (before + after || 1)]);
    }
    outer.push([...world(l.out), k]);
  });
  const treads = raw.slice(0, n).map((_, k) => {                 // each with a nosing of 2 cm
    const a = lineAt(Math.max(0, k * total / n - 0.02)), b = raw[k + 1];
    return [a.in, a.out, ...(a.front && !b.front ? [[w, w]] : []), b.out, b.in].map(world);
  });
  return { n, rise, lines: raw.map((l) => ({ inner: world(l.in), outer: world(l.out) })), treads, side: { inner, outer } };
}

/** A straight flight in the same shape as turnedStairs(); the inner edge is the side of the handrail (rail 1: local +x, else −x). */
export function straightStairs({ w, d, h, rail }) {
  const s = rail === 1 ? 1 : -1, n = Math.max(2, Math.round(h / RISE)), rise = h / n;
  const at = (k) => d / 2 - k * d / n, xi = s * w / 2;
  const line = (z) => ({ inner: [xi, z], outer: [-xi, z] });
  const lines = Array.from({ length: n + 1 }, (_, k) => line(at(k)));
  const treads = lines.slice(0, n).map((_, k) => {
    const a = line(Math.min(d / 2, at(k) + 0.02)), b = lines[k + 1];
    return [a.inner, a.outer, b.outer, b.inner];
  });
  return { n, rise, lines, treads, side: { inner: lines.map((l, k) => [...l.inner, k]), outer: lines.map((l, k) => [...l.outer, k]) } };
}
