// The plain background of a product photo (white, gray, any flat colour), read from the pixels along its edge.
// The Home graph fills a round node with it, so a photo that is not square does not end in a hard line.
const TOLERANCE = 24;       // per channel: JPEG noise and a soft shadow still count as the same colour
const MIN_SHARE = 0.7;      // the item itself may touch the edge (a barrel, a stock)

const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];

/** RGBA pixels ({data, width, height}) → [r, g, b], or null for a cut-out (transparent) or a busy background. */
export function backdropOf({ data, width, height }) {
  const edge = [];
  let total = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (x && y && x < width - 1 && y < height - 1) continue;
    total++;
    const i = (y * width + x) * 4;
    if (data[i + 3] >= 250) edge.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!total || edge.length < total * MIN_SHARE) return null;
  const mid = [0, 1, 2].map((c) => median(edge.map((p) => p[c])));
  const same = edge.filter((p) => p.every((v, c) => Math.abs(v - mid[c]) <= TOLERANCE)).length;
  return same >= total * MIN_SHARE ? mid : null;
}
