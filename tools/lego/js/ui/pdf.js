// pdf.js (Apache-2.0, vendor/pdfjs, same build as Mace PDF): opens one booklet and draws its pages. LEGO's booklets are
// big, so only the parts needed for the current page are loaded where the server allows it (Range).
import { leavesOf } from "../model/pages.js";

const base = new URL("../../vendor/pdfjs/", import.meta.url).href;
let lib = null;
const load = () => (lib ||= import("../../vendor/pdfjs/pdf.min.mjs").then((m) => { m.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`; return m; }));
const MAX_PIXELS = 8e6;

/** source: { url, httpHeaders } | { data: Uint8Array }; split: "" (find out) | "1" (cut) | "0" (never). */
export async function openBooklet(source, { split = "", onProgress } = {}) {
  const pdfjs = await load();
  const task = pdfjs.getDocument({ ...source, standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`, isEvalSupported: false, enableXfa: false, disableAutoFetch: true, rangeChunkSize: 524288 });
  task.onProgress = ({ loaded, total }) => { if (total) onProgress?.(Math.min(1, loaded / total)); };
  const doc = await task.promise;
  const ratio = async (n) => { const v = (await doc.getPage(n)).getViewport({ scale: 1 }); return v.width / v.height; };
  const n = doc.numPages;
  const ratios = { cover: await ratio(1), inner: await ratio(Math.min(n, Math.max(2, Math.ceil(n / 2)))), last: await ratio(n) };
  let leaves = leavesOf(n, ratios, split);

  /** Draws a leaf into a new canvas that fits w × h CSS pixels (zoom enlarges it). */
  async function draw(i, w, h, zoom = 1) {
    const leaf = leaves[i];
    const page = await doc.getPage(leaf.page);
    const one = page.getViewport({ scale: 1 });
    const part = leaf.half ? one.width / 2 : one.width;
    const css = Math.min(w / part, h / one.height) * zoom;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(MAX_PIXELS / (part * one.height)) / css);
    const vp = page.getViewport({ scale: css * dpr, offsetX: leaf.half === "R" ? -part * css * dpr : 0 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(part * css * dpr); canvas.height = Math.round(one.height * css * dpr);
    canvas.style.width = `${Math.round(part * css)}px`; canvas.style.height = `${Math.round(one.height * css)}px`;
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
    page.cleanup();
    return canvas;
  }
  return {
    get count() { return leaves.length; },
    get split() { return leaves.some((l) => l.half); },
    /** Cut or join the pages; returns the leaf showing the same page as leaf i before. */
    setSplit(v, i) { const { page } = leaves[i]; leaves = leavesOf(n, ratios, v); return Math.max(0, leaves.findIndex((l) => l.page === page)); },
    draw, close: () => task.destroy().catch(() => {}),
  };
}

/** The first page of a booklet as a small picture (Blob), for its preview. */
export async function firstPage(source) {
  const doc = await openBooklet(source);
  try {
    const canvas = await doc.draw(0, 480, 360);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/jpeg", 0.85));
  } finally { doc.close(); }
}
