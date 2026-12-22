// Document viewer: opens a document at a page. PDFs show the original page (pdf.js) and below it the page's text
// with the search words marked; text and Markdown documents show the text. Arrow keys turn pages.
import { h, btn, clear, seg, icon } from "../../ui/dom.js";
import { marks } from "../../search/engine.js";
import { words, stemDe, stemEn } from "../../search/text.js";
import { openPdf } from "../../import/pdf-text.js";
import { t } from "../../i18n.js";
import { kb } from "./kb.js";
import { Q } from "./search.js";

let mode = "original"; // remembered while the page is open

export function mountViewer(app, root, docId, page) {
  const base = kb(app);
  let pdf = null, pdfFor = "", text = null, alive = true, cur = { docId, page };
  const keyHandler = (e) => {
    if (e.target.closest?.("input, select, textarea")) return;
    if (e.key === "ArrowRight") turn(1);
    if (e.key === "ArrowLeft") turn(-1);
  };
  document.addEventListener("keydown", keyHandler);

  const doc = () => app.kit.docs?.[cur.docId];
  const total = () => doc()?.pages || text?.pages?.length || 1;
  const turn = (d) => { const p = Math.min(total(), Math.max(1, cur.page + d)); if (p !== cur.page) app.go(`knowledge/view/${cur.docId}/${p}`); };

  // the words of the last search, as the index keys they matched in this document (typos and abbreviations included)
  const keys = () => {
    const out = new Set();
    if (!Q.q.trim()) return [];
    for (const { f } of words(Q.q)) { out.add(f); out.add(stemDe(f)); out.add(stemEn(f)); }
    try {
      const { hits } = base.ix.search(Q.q, { abbr: { ...(app.defaults.abbreviations || {}) }, docs: new Set([cur.docId]) });
      for (const x of hits) for (const k of x.keys) out.add(k);
    } catch { /* index not ready: plain words only */ }
    return [...out];
  };

  async function load() {
    const d = doc();
    if (!d) return draw();
    if (!text || text.id !== d.textId) {
      try { text = { id: d.textId, ...(await base.textOf(d)) }; } catch { text = { id: d.textId, pages: [], error: true }; }
    }
    if (d.kind === "pdf" && d.fileId && mode === "original" && pdfFor !== d.fileId) {
      try {
        pdf?.destroy();
        pdf = await openPdf(await app.transport.fileBytes(d.fileId));
        pdfFor = d.fileId;
      } catch { pdf = null; pdfFor = ""; }
    }
    if (alive) draw();
  }

  function draw() {
    const d = doc();
    const back = h("div", { class: "mi-back" }, btn(t("Knowledge"), () => app.go("knowledge"), { iconName: "left", variant: "ghost" }));
    if (!d) return clear(root, h("div", { class: "mi-page" }, back, h("div", { class: "mi-empty" }, h("p", {}, t("This document is not there (any more).")))));
    const n = total();
    const pageText = text?.pages?.[cur.page - 1] || "";
    const canOriginal = d.kind === "pdf" && d.fileId;
    const nav = h("div", { class: "mi-kpager" },
      btn(t("Previous"), () => turn(-1), { iconName: "left", variant: "ghost", disabled: cur.page <= 1 }),
      h("span", { class: "mi-meta", role: "status" }, t("Page {n} of {total}", { n: cur.page, total: n })),
      h("button", { type: "button", class: "m-btn", "data-variant": "ghost", disabled: cur.page >= n || null, onclick: () => turn(1) }, h("span", {}, t("Next")), icon("right", { cls: "" })));
    const canvas = h("canvas", { class: "mi-kcanvas", "aria-label": t("Page {n}", { n: cur.page }) });
    const view = canOriginal && mode === "original"
      ? (pdf ? h("div", { class: "mi-kpaper" }, canvas) : h("p", { class: "m-hint", role: "status" }, h("span", { class: "mi-spinner", "aria-hidden": "true" }), " ", t("Loading the document…")))
      : null;
    clear(root, h("div", { class: "mi-page mi-kviewer" }, back,
      h("div", { class: "m-pagehead mi-pagehead" }, h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, d.title), h("span", { class: "mi-meta" }, d.name)),
        canOriginal ? h("div", { class: "mi-acts" }, seg([["original", t("Original")], ["text", t("Text")]], mode, (v) => { mode = v; load(); draw(); }, t("View"))) : null),
      nav, view,
      text?.error ? h("div", { class: "m-notice", "data-level": "warn" }, h("div", {}, t("The text of this document could not be loaded (no connection?)."))) : null,
      pageText ? h("section", { class: "mi-card mi-ktext", "aria-label": t("Text of the page") },
        canOriginal && mode === "original" ? h("h3", { class: "mi-sectionlabel" }, t("Text of the page")) : null,
        h("p", {}, marks(pageText, keys(), d.lang || "de").map((s) => (s.mark ? h("mark", { class: "mi-mark" }, s.text) : s.text))))
        : (text && !text.error ? h("p", { class: "m-hint" }, t("This page has no text (scan).")) : null)));
    if (pdf && view) {
      const width = Math.min(900, root.querySelector(".mi-kviewer")?.clientWidth || 800);
      pdf.render(Math.min(cur.page, pdf.pages), canvas, width);
    }
  }

  draw();
  load();
  return {
    route(id, p) { const same = id === cur.docId; cur = { docId: id, page: p }; if (!same) { text = null; } draw(); load(); window.scrollTo(0, 0); },
    destroy() { alive = false; document.removeEventListener("keydown", keyHandler); pdf?.destroy(); },
  };
}
