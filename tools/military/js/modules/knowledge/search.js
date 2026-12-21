// Search and the list of documents. The query and filters survive switching tabs while the page is open.
import { h, icon, btn, seg, clear } from "../../ui/dom.js";
import { keepFocus, armedButton } from "../../ui/forms.js";
import { openSheet, closeSheet, field, input } from "../../ui/sheet.js";
import { live } from "../../model/kit.js";
import { snippet } from "../../search/engine.js";
import { t, tn, date } from "../../i18n.js";
import { kb } from "./kb.js";
import { searchBar, activeChips, openFilters, option } from "../../ui/filters.js";

export const Q = { q: "", doc: "", tag: "", lang: "" };

const LANG = { de: "German", en: "English" };
const KIND = { pdf: "PDF", text: "Text", md: "Markdown" };

export function mountSearch(app, root) {
  const base = kb(app);
  const draw = () => keepFocus(root, () => render(app, root, base, draw));
  draw();
  const u1 = app.repo.subscribe(draw), u2 = base.subscribe(draw);
  return { destroy() { u1(); u2(); }, route: draw };
}

/** All abbreviations for the search: defaults.json plus the user's own (later). */
const abbrOf = (app) => ({ ...(app.defaults.abbreviations || {}) });

function render(app, root, base, redraw) {
  const docs = live(app.kit.docs || {}).sort((a, b) => a.title.localeCompare(b.title));
  const byId = new Map(docs.map((d) => [d.id, d]));
  const tags = [...new Set(docs.flatMap((d) => d.tags))].sort();
  const st = base.st;

  // the search sits in the header (shared headerSearch); the Knowledge page binds it to its full-text query
  app.search?.bind({ label: t("Search"), placeholder: t("Search documents"), value: Q.q, onQuery: (q) => { Q.q = q; redraw(); } });
  const search = null;
  const options = () => [
    option(t("Document"), h("select", { class: "m-select", "aria-label": t("Document"), onchange: (e) => { Q.doc = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Documents")), docs.map((d) => h("option", { value: d.id, selected: Q.doc === d.id || null }, d.title)))),
    tags.length ? option(t("Tag"), h("select", { class: "m-select", "aria-label": t("Tag"), onchange: (e) => { Q.tag = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Tags")), tags.map((x) => h("option", { value: x, selected: Q.tag === x || null }, x)))) : null,
    option(t("Language"), seg([["", t("All")], ["de", t("German")], ["en", t("English")]], Q.lang, (v) => { Q.lang = v; redraw(); }, t("Language"))),
  ].filter(Boolean);
  const active = [
    Q.doc && byId.has(Q.doc) ? [byId.get(Q.doc).title, () => { Q.doc = ""; redraw(); }] : null,
    Q.tag ? [Q.tag, () => { Q.tag = ""; redraw(); }] : null,
    Q.lang ? [t(LANG[Q.lang]), () => { Q.lang = ""; redraw(); }] : null,
  ];
  const bar = searchBar({
    search: h("div", { class: "mi-ksearchrow" }, h("span", { class: "mi-ksearchico", "aria-hidden": "true" }, icon("search", { cls: "" })), search),
    count: docs.length ? active.filter(Boolean).length : 0,
    open: () => openFilters({ title: t("Filter"), build: options, onReset: () => { Object.assign(Q, { doc: "", tag: "", lang: "" }); redraw(); } }),
  });

  const status = st.building ? h("p", { class: "m-hint", role: "status" }, h("span", { class: "mi-spinner", "aria-hidden": "true" }), " ", t("Building the search index… {done} of {total}", { done: st.done, total: st.total }))
    : st.errors.size ? h("div", { class: "m-notice", "data-level": "warn" }, h("div", {}, tn(st.errors.size, "The text of {n} document could not be loaded (no connection?). It is left out of the search.", "The texts of {n} documents could not be loaded (no connection?). They are left out of the search."))) : null;

  clear(root, h("div", { class: "mi-page mi-knowledge" },
    h("div", { class: "mi-pagehead" },
      h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Knowledge")),
        h("span", { class: "mi-meta" }, tn(docs.length, "{n} document", "{n} documents"), " · ", tn(base.ix.size(), "{n} section", "{n} sections"))),
      h("div", { class: "mi-acts" }, btn(t("Add Documents"), () => app.go("knowledge/add"), { iconName: "plus", cls: "mi-addbtn" }))),
    bar, activeChips(active),
    status,
    Q.q.trim() ? results(app, base, byId) : library(app, docs),
  ),
  h("button", { type: "button", class: "mi-fab", onclick: () => app.go("knowledge/add") }, icon("plus", { cls: "" }), h("span", {}, t("Add Documents"))));
}

function results(app, base, byId) {
  const { hits, partial } = base.ix.search(Q.q, {
    abbr: abbrOf(app), docs: Q.doc ? new Set([Q.doc]) : null, tags: Q.tag ? new Set([Q.tag]) : null, lang: Q.lang,
  });
  const shown = hits.filter((x) => byId.has(x.docId));
  return h("section", { class: "mi-kresults", "aria-live": "polite" },
    h("p", { class: "mi-meta" }, tn(shown.length, "{n} hit", "{n} hits")),
    partial ? h("p", { class: "m-hint" }, t("No section holds all words. These hold some of them.")) : null,
    shown.length ? h("ul", { class: "mi-hits" }, shown.map((x) => {
      const d = byId.get(x.docId);
      return h("li", {}, h("a", { class: "mi-hit", href: `#/knowledge/view/${x.docId}/${x.page}` },
        h("span", { class: "mi-hittitle" }, h("b", {}, d.title), h("span", { class: "mi-meta" }, ` · ${t("Page {n}", { n: x.page })}`)),
        h("span", { class: "mi-hittext" }, snippet(x.text, x.keys, x.lang).map((s) => (s.mark ? h("mark", { class: "mi-mark" }, s.text) : s.text)))));
    })) : h("div", { class: "mi-empty" }, h("p", {}, t("Nothing found.")), h("p", { class: "m-hint" }, t("Try fewer or other words, or clear the filters."))));
}

function library(app, docs) {
  if (!docs.length) {
    return h("div", { class: "mi-card mi-empty" }, icon("book", { cls: "mi-emptyico" }), h("p", {}, h("b", {}, t("No documents yet"))),
      h("p", { class: "m-hint" }, t("Add PDFs, text or Markdown files: manuals, notes, your own summaries. Never classified documents.")),
      btn(t("Add Documents"), () => app.go("knowledge/add"), { iconName: "plus" }));
  }
  return h("section", {},
    h("h3", { class: "mi-sectionlabel" }, t("Documents")),
    h("ul", { class: "mi-docs" }, docs.map((d) => h("li", { class: "mi-doc" },
      h("a", { class: "mi-docmain", href: `#/knowledge/view/${d.id}/1` }, icon("book", { cls: "mi-docico" }),
        h("span", { class: "mi-doctext" }, h("b", {}, d.title),
          h("span", { class: "mi-meta" }, [KIND[d.kind], tn(d.pages, "{n} page", "{n} pages"), d.lang ? t(LANG[d.lang]) : "", t("added {date}", { date: date(new Date(d.addedAt || Date.now()).toISOString().slice(0, 10)) })].filter(Boolean).join(" · ")),
          d.emptyPages ? h("span", { class: "mi-meta mi-unsure" }, tn(d.emptyPages, "{n} page without text (scan), not searchable", "{n} pages without text (scan), not searchable")) : null,
          d.tags.length ? h("span", { class: "mi-tags" }, d.tags.map((x) => h("span", { class: "m-tag" }, x))) : null)),
      btn(t("Edit"), () => editDoc(app, d), { iconName: "edit", variant: "ghost", cls: "mi-docedit" })))));
}

function editDoc(app, d) {
  const title = input(d.title, { "aria-label": t("Title") });
  const tags = input(d.tags.join(", "), { "aria-label": t("Tags"), placeholder: t("e.g. biwak, navigation") });
  const save = () => app.act(async () => {
    const tl = tags.value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    await app.repo.change((k) => { k.docs[d.id] = { ...k.docs[d.id], title: title.value.trim() || d.title, tags: tl }; return k; }, "Document edited");
    closeSheet();
  });
  openSheet({
    title: t("Edit Document"),
    body: h("div", { class: "mi-form" }, field(t("Title"), title), field(t("Tags"), tags, t("Separate with commas.")),
      h("div", { class: "mi-endrow" },
        armedButton(t("Delete"), t("Tap Again to Delete"), async () => { closeSheet(); await app.remove("docs", [d.id], t("Document deleted."), "Document deleted"); }),
        btn(t("Save"), save, { iconName: "check" }))),
  });
}
