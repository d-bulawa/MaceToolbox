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

/** opts: onPage(done, total) for progress, signal (AbortSignal) to cancel (throws PdfError "cancelled"). */
export async function pdfPages(bytes, { onPage, signal } = {}) {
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
      if (signal?.aborted) throw new PdfError("cancelled", "Cancelled.");
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = tc.items.filter((i) => typeof i.str === "string" && i.str.trim() !== "").map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height }));
      pages.push({ width: vp.width, height: vp.height, items, text: items.map((i) => i.str).join(" ") });
      onPage?.(n, doc.numPages);
      page.cleanup?.();
    }
    return pages;
  } finally { try { await doc.destroy(); } catch { /* gone */ } }
}

/** An open PDF for the viewer: { pages, render(n, canvas, width) , destroy() }. */
export async function openPdf(bytes) {
  const pdfjs = await load();
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useSystemFonts: false, standardFontDataUrl: `${base}standard_fonts/` }).promise;
  } catch { throw new PdfError("pdf-broken", "The PDF could not be read."); }
  let task = null;
  return {
    pages: doc.numPages,
    async render(n, canvas, width) {
      task?.cancel?.();
      const page = await doc.getPage(n);
      const v1 = page.getViewport({ scale: 1 });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale: (width / v1.width) * ratio });
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      canvas.style.width = `${Math.floor(vp.width / ratio)}px`; canvas.style.height = `${Math.floor(vp.height / ratio)}px`;
      task = page.render({ canvasContext: canvas.getContext("2d"), viewport: vp });
      try { await task.promise; } catch { /* cancelled by the next page */ }
    },
    destroy() { task?.cancel?.(); doc.destroy(); },
  };
}
