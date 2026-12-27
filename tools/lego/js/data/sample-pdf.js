// A self-drawn booklet for ?mock=1 and the tests (no LEGO material): a brick tower that grows by one brick per page.
// spread = true puts two printed pages on one PDF page, like some real booklets, to show that they are cut in half.
const COLORS = ["0.90 0.22 0.21", "0.98 0.75 0.18", "0.12 0.53 0.90", "0.26 0.63 0.28", "0.98 0.55 0.10", "0.56 0.35 0.75"];
const W = 420, H = 300;

function brick(x, y, w, c) {
  const studs = Array.from({ length: Math.round(w / 30) }, (_, i) => `${x + 7 + i * 30} ${y + 24} 16 7 re f`).join(" ");
  return `${c} rg ${studs} ${x} ${y} ${w} 24 re f 0 0 0 RG 0.8 w ${x} ${y} ${w} 24 re S`;
}
function leaf(step, dx, cover) {
  const out = [`${cover ? "1 0.95 0.85" : "0.93 0.96 0.99"} rg ${dx} 0 ${W} ${H} re f`];
  const n = cover ? 5 : step;
  for (let i = 0; i < n; i++) { const row = Math.floor(i / 2), w = i % 4 === 3 ? 60 : 90; out.push(brick(dx + 120 + (row % 2) * 30 + (i % 2) * 92, 40 + row * 24.5, w, COLORS[i % 6])); }
  if (!cover) { out.push(`1 1 1 rg ${dx + 14} ${H - 74} 110 60 re f 0.6 0.7 0.8 RG ${dx + 14} ${H - 74} 110 60 re S`, brick(dx + 32, H - 58, 60, COLORS[(step - 1) % 6]), `BT /F1 40 Tf 0.1 0.1 0.12 rg ${dx + W - 70} ${H - 50} Td (${step}) Tj ET`); }
  return out.join("\n");
}

export function samplePdf({ steps = 11, spread = false } = {}) {
  const pages = [{ w: W, body: leaf(0, 0, true) }];
  if (spread) for (let s = 1; s <= steps; s += 2) pages.push({ w: 2 * W, body: `${leaf(s, 0)}\n${leaf(s + 1, W)}` });
  else for (let s = 1; s <= steps; s++) pages.push({ w: W, body: leaf(s, 0) });
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  for (const [i, p] of pages.entries()) objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${p.body.length} >>\nstream\n${p.body}\nendstream`);
  let out = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}
