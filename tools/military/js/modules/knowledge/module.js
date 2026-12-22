// Module "Knowledge" (stage 2, first part): own documents (PDF, text, Markdown) with full-text search in the
// browser (stems in German and English, typos including swapped letters, abbreviations), hits with the text
// around them and their page, a viewer that opens the page. Every upload is checked for classification markings
// and needs the confirmation "Contains no classified information". Komga as a source and "Save for Offline"
// follow later (tools/military/CLAUDE.md).
// Routes: #/knowledge (search and documents), #/knowledge/add (upload), #/knowledge/view/<docId>/<page>.
import { DE } from "./i18n-de.js";
import { mountSearch } from "./search.js";
import { mountUpload } from "./upload.js";
import { mountViewer } from "./viewer.js";

export default {
  id: "knowledge",
  label: "Knowledge",
  icon: "book",
  dict: DE,
  mount(app, root, route) {
    let view = null, kind = "";
    const show = (r = "") => {
      const [a, b, c] = r.split("/");
      const next = a === "add" ? "add" : a === "view" && b ? "view" : "search";
      if (next === "view" && kind === "view" && view?.route) { view.route(b, Number(c) || 1); return; }
      view?.destroy?.();
      app.headAdd?.bind(null);
      root.replaceChildren();
      kind = next;
      view = next === "add" ? mountUpload(app, root) : next === "view" ? mountViewer(app, root, b, Number(c) || 1) : mountSearch(app, root);
    };
    show(route);
    return { route: show, destroy() { view?.destroy?.(); } };
  },
};
