// Zoom and pan of the hit editor, pure functions. A view is { k, x, y }: zoom factor and the middle of the view
// in SVG units (mm, y down) of a square target that reaches from −half to +half.
export const ZOOM_MAX = 12;

/** Keep the view inside the target. */
export function clampView({ k, x, y }, half) {
  const z = Math.min(ZOOM_MAX, Math.max(1, k)), m = half * (1 - 1 / z);
  const lim = (v) => Math.min(m, Math.max(-m, v)) || 0;
  return { k: z, x: lim(x), y: lim(y) };
}

/** Zoom by a factor; the point `at` (default: the middle) stays where it is on the screen. */
export function zoomAt(view, factor, at, half) {
  const p = at || view, k = Math.min(ZOOM_MAX, Math.max(1, view.k * factor)), f = view.k / k;
  return clampView({ k, x: p.x + (view.x - p.x) * f, y: p.y + (view.y - p.y) * f }, half);
}

export const panBy = (view, dx, dy, half) => clampView({ k: view.k, x: view.x + dx, y: view.y + dy }, half);

export function viewBoxOf({ k, x, y }, half) {
  const r = half / k;
  return `${x - r} ${y - r} ${2 * r} ${2 * r}`;
}

/** Index of the nearest point within `tol`, −1 if none. The selected one wins while the finger is on its half. */
export function pickHit(points, p, tol, selected = -1) {
  let best = -1, dist = Infinity;
  points.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= tol && d < dist) { dist = d; best = i; } });
  const s = points[selected];
  return s && Math.hypot(s.x - p.x, s.y - p.y) <= tol / 2 ? selected : best;
}
