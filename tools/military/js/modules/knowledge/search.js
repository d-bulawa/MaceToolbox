// Search and the list of documents. The query and filters survive switching tabs while the page is open.
import { h, icon, btn, seg, clear } from "../../ui/dom.js";
import { keepFocus, armedButton } from "../../ui/forms.js";
import { openSheet, closeSheet, field, input } from "../../ui/sheet.js";
import { live } from "../../model/kit.js";
import { snippet } from "../../search/engine.js";
import { t, tn, date } from "../../i18n.js";
import { kb } from "./kb.js";
import { searchBar, activeChips, openFilters, option } from "../../ui/filters.js";
import { tagPicker } from "../../../../shared/controls.js";
import * as settings from "../../settings.js";

export const Q = { q: "", doc: "", cat: "", tag: "", lang: "" };

// grouping of the library (Notion task "Knowledge Tab"): none, by category or by tag; per device, like the
// collapsed groups ("cat:<name>" / "tag:<name>")
const GROUPS = ["none", "category", "tag"];
const groupBy = () => (GROUPS.includes(settings.get("kgroup", "")) ? settings.get("kgroup", "") : "category");
const setGroupBy = (v) => settings.set("kgroup", v === "category" ? "" : v);
const collapsed = new Set((() => { try { return JSON.parse(settings.get("kcollapsed", "[]")); } catch { return []; } })());
const saveCollapsed = () => settings.set("kcollapsed", collapsed.size ? JSON.stringify([...collapsed]) : "");

/** Every category and tag used so far, for the pickers (sorted, without duplicates). */
export function usedLabels(app) {
  const docs = live(app.kit.docs || {});
  const sort = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y));
  return { categories: sort(docs.map((d) => d.category)), tags: sort(docs.flatMap((d) => d.tags)) };
}
/** The Mace multiselect for tags (earlier tags in the list, new ones can be typed and join the list). */
export const tagsPicker = (app, values, onChange) => tagPicker({ values, options: usedLabels(app).tags, label: t("Tags"),
  placeholder: t("Choose or type a tag"), normalize: (v) => v.trim().toLowerCase().slice(0, 40), onChange });
/** The same control with one value for the category. */
export const categoryPicker = (app, value, onChange) => tagPicker({ values: value ? [value] : [], options: usedLabels(app).categories, multiple: false,
  label: t("Category"), placeholder: t("Choose or type a category"), normalize: (v) => v.trim().slice(0, 60), onChange });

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
  const { tags, categories } = usedLabels(app);
  const st = base.st;

  // the search sits in the header (shared headerSearch); the Knowledge page binds it to its full-text query
  app.search?.bind({ label: t("Search"), placeholder: t("Search documents"), value: Q.q, onQuery: (q) => { Q.q = q; redraw(); } });
  const search = null;
  const options = () => [
    option(t("Document"), h("select", { class: "m-select", "aria-label": t("Document"), onchange: (e) => { Q.doc = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Documents")), docs.map((d) => h("option", { value: d.id, selected: Q.doc === d.id || null }, d.title)))),
    categories.length ? option(t("Category"), h("select", { class: "m-select", "aria-label": t("Category"), onchange: (e) => { Q.cat = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Categories")), categories.map((x) => h("option", { value: x, selected: Q.cat === x || null }, x)))) : null,
    tags.length ? option(t("Tag"), h("select", { class: "m-select", "aria-label": t("Tag"), onchange: (e) => { Q.tag = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Tags")), tags.map((x) => h("option", { value: x, selected: Q.tag === x || null }, x)))) : null,
    option(t("Language"), seg([["", t("All")], ["de", t("German")], ["en", t("English")]], Q.lang, (v) => { Q.lang = v; redraw(); }, t("Language"))),
    option(t("Group By"), seg([["category", t("Category")], ["tag", t("Tag")], ["none", t("No Grouping")]], groupBy(), (v) => { setGroupBy(v); redraw(); }, t("Group By"))),
  ].filter(Boolean);
  const active = [
    Q.doc && byId.has(Q.doc) ? [byId.get(Q.doc).title, () => { Q.doc = ""; redraw(); }] : null,
    Q.cat ? [Q.cat, () => { Q.cat = ""; redraw(); }] : null,
    Q.tag ? [Q.tag, () => { Q.tag = ""; redraw(); }] : null,
    Q.lang ? [t(LANG[Q.lang]), () => { Q.lang = ""; redraw(); }] : null,
  ];
  const bar = searchBar({
    search: h("div", { class: "mi-ksearchrow" }, h("span", { class: "mi-ksearchico", "aria-hidden": "true" }, icon("search", { cls: "" })), search),
    count: docs.length ? active.filter(Boolean).length : 0,
    open: () => openFilters({ title: t("Filter and Group"), build: options, onReset: () => { Object.assign(Q, { doc: "", cat: "", tag: "", lang: "" }); setGroupBy("category"); redraw(); } }),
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
    Q.q.trim() ? results(app, base, byId) : library(app, docs.filter(shownDoc), redraw),
  ),
  h("button", { type: "button", class: "mi-fab", onclick: () => app.go("knowledge/add") }, icon("plus", { cls: "" }), h("span", {}, t("Add Documents"))));
}

/** The category, tag and document filters also apply to the library list. */
const shownDoc = (d) => (!Q.doc || d.id === Q.doc) && (!Q.cat || d.category === Q.cat) && (!Q.tag || d.tags.includes(Q.tag)) && (!Q.lang || d.lang === Q.lang);

function results(app, base, byId) {
  const only = Q.cat ? [...byId.values()].filter((d) => d.category === Q.cat && (!Q.doc || d.id === Q.doc)).map((d) => d.id) : Q.doc ? [Q.doc] : null;
  const { hits, partial } = base.ix.search(Q.q, {
    abbr: abbrOf(app), docs: only ? new Set(only) : null, tags: Q.tag ? new Set([Q.tag]) : null, lang: Q.lang,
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

function library(app, docs, redraw) {
  if (!live(app.kit.docs || {}).length) {
    return h("div", { class: "mi-card mi-empty" }, icon("book", { cls: "mi-emptyico" }), h("p", {}, h("b", {}, t("No documents yet"))),
      h("p", { class: "m-hint" }, t("Add PDFs, text or Markdown files: manuals, notes, your own summaries. Never classified documents.")),
      btn(t("Add Documents"), () => app.go("knowledge/add"), { iconName: "plus" }));
  }
  if (!docs.length) return h("div", { class: "mi-empty" }, h("p", {}, t("No document matches the filters.")));
  const by = groupBy();
  // grouping only helps once something is labelled: without any category (or tag) it stays one plain list
  const keysOf = (d) => (by === "tag" ? (d.tags.length ? d.tags : [""]) : [d.category || ""]);
  if (by === "none" || docs.every((d) => keysOf(d).every((k) => !k))) {
    return h("section", {}, h("h3", { class: "mi-sectionlabel" }, t("Documents")), docList(app, docs));
  }
  const map = new Map();
  for (const d of docs) for (const k of keysOf(d)) { if (!map.has(k)) map.set(k, []); map.get(k).push(d); }
  const order = [...map.keys()].sort((a, b) => (a ? a : "\uffff").localeCompare(b ? b : "\uffff"));
  const ck = (key) => `${by}:${key}`;
  const allClosed = order.every((key) => collapsed.has(ck(key)));
  const toggleAll = () => { for (const key of order) allClosed ? collapsed.delete(ck(key)) : collapsed.add(ck(key)); saveCollapsed(); redraw(); };
  return h("div", { class: "mi-groups mi-kgroups" },
    h("div", { class: "mi-grouptools" },
      btn(allClosed ? t("Expand All") : t("Collapse All"), toggleAll, { iconName: "down", variant: "ghost", cls: `mi-small mi-allbtn${allClosed ? "" : " mi-up"}` })),
    order.map((key) => {
      const list = map.get(key);
      const title = key || t(by === "tag" ? "No Tags" : "No Category");
      const open = !collapsed.has(ck(key));
      const toggle = () => { collapsed.has(ck(key)) ? collapsed.delete(ck(key)) : collapsed.add(ck(key)); saveCollapsed(); redraw(); };
      return h("section", { class: "mi-card mi-group mi-kgroup", "data-open": open ? "true" : "false" },
        h("h3", { class: "m-section-title mi-grouptitle" },
          h("button", { type: "button", class: "mi-grouptoggle", "aria-expanded": String(open), "data-fk": `kgrp-${ck(key)}`, onclick: toggle },
            icon("down", { cls: "mi-chev" }), h("span", { class: "mi-gname" }, title), h("span", { class: "mi-count" }, String(list.length)))),
        open ? docList(app, list) : null);
    }));
}

function docList(app, docs) {
  return h("ul", { class: "mi-docs" }, docs.map((d) => h("li", { class: "mi-doc" },
    h("a", { class: "mi-docmain", href: `#/knowledge/view/${d.id}/1` }, icon("book", { cls: "mi-docico" }),
      h("span", { class: "mi-doctext" }, h("b", {}, d.title),
        h("span", { class: "mi-meta" }, [d.category, KIND[d.kind], tn(d.pages, "{n} page", "{n} pages"), d.lang ? t(LANG[d.lang]) : "", t("added {date}", { date: date(new Date(d.addedAt || Date.now()).toISOString().slice(0, 10)) })].filter(Boolean).join(" · ")),
        d.emptyPages ? h("span", { class: "mi-meta mi-unsure" }, tn(d.emptyPages, "{n} page without text (scan), not searchable", "{n} pages without text (scan), not searchable")) : null,
        d.tags.length ? h("span", { class: "mi-tags" }, d.tags.map((x) => h("span", { class: "m-tag" }, x))) : null)),
    btn(t("Edit"), () => editDoc(app, d), { iconName: "edit", variant: "ghost", cls: "mi-docedit" }))));
}

/** Field for a picker: a div, not a label (a label would pass a tap on a chip to its first remove button). */
const pickField = (label, control, hint) => h("div", { class: "m-field mi-field", role: "group", "aria-label": label },
  h("span", { class: "m-label" }, label), control, hint ? h("span", { class: "m-hint" }, hint) : null);

function editDoc(app, d) {
  const title = input(d.title, { "aria-label": t("Title") });
  const cat = categoryPicker(app, d.category);
  const tags = tagsPicker(app, d.tags);
  const save = () => app.act(async () => {
    await app.repo.change((k) => { k.docs[d.id] = { ...k.docs[d.id], title: title.value.trim() || d.title, category: cat.values[0] || "", tags: tags.values }; return k; }, "Document edited");
    closeSheet();
  });
  openSheet({
    title: t("Edit Document"),
    body: h("div", { class: "mi-form" }, field(t("Title"), title), pickField(t("Category"), cat, t("Pick an earlier category or type a new one.")),
      pickField(t("Tags"), tags, t("Pick earlier tags or type new ones; Enter or a comma adds one.")),
      h("div", { class: "mi-endrow" },
        armedButton(t("Delete"), t("Tap Again to Delete"), async () => { closeSheet(); await app.remove("docs", [d.id], t("Document deleted."), "Document deleted"); }),
        btn(t("Save"), save, { iconName: "check" }))),
  });
}
