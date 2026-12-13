// Text of a PDF with positions, read in the browser with pdf.js (Apache-2.0, vendor/pdfjs, same build as Mace
// Money). The file never leaves the device: it is read from the file chooser and dropped after parsing.
// Result: [{ width, height, text, items: [{ str, x, y, w, h }] }] (y counts up from the page bottom, like PDF).
let lib = null;
const base = new URL("../../vendor/pdfjs/", import.meta.url).href;

export class PdfError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

async function load() {
  lib ||= import("../../vendor/pdfjs/pdf.min.mjs").then((m) => { m.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`; return m; });
  return lib;
}

export async function pdfPages(bytes) {
  const pdfjs = await load();
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, useSystemFonts: false, standardFontDataUrl: `${base}standard_fonts/` }).promise;
  } catch (err) {
    if (err?.name === "PasswordException") throw new PdfError("pdf-encrypted", "The PDF is password protected. Save an unprotected copy and import that.");
    throw new PdfError("pdf-broken", "The PDF could not be read.");
  }
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = tc.items.filter((i) => typeof i.str === "string" && i.str.trim() !== "").map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height }));
      pages.push({ width: vp.width, height: vp.height, items, text: items.map((i) => i.str).join(" ") });
    }
    return pages;
  } finally { try { await doc.destroy(); } catch { /* gone */ } }
}
