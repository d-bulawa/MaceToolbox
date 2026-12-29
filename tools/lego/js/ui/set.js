// One set: big picture, one big button that opens the instructions where the child stopped, the booklets as numbered
// covers, heart and star. A set that is not in the collection yet shows a big plus instead of heart and star.
import { h, icon, iconButton, clear } from "./dom.js";
import { picture } from "./picture.js";
import { toggles, tagName } from "./collection.js";
import { resultCard } from "./add.js";
import { reorderable } from "./reorder.js";
import { isOwn } from "../model/book.js";
import { TAGS, tagOf, tagId } from "../model/tags.js";
import { openSheet } from "./sheet.js";
import { tagPicker } from "../../../shared/controls.js";
import { nameIn } from "../model/view.js";
import { progressOf } from "../model/pages.js";
import { t, num, getLang } from "../i18n.js";

export const legoPage = (id) => `https://www.lego.com/${getLang() === "de" ? "de-de" : "en-us"}/service/building-instructions/${id}`;

/** One booklet; edit: it can be moved, and one from a file taken away. */
function booklet(app, set, i, key, edit) {
  const no = i + 1, p = progressOf(app.progress(set.id, no));
  const open = h("button", { type: "button", class: "lg-book", "data-done": p >= 1 ? "" : null, "data-fk": `book-${key}`, "aria-label": t("Booklet {n}", { n: no }) + (p > 0 ? `, ${Math.round(p * 100)}%` : ""), onclick: () => app.go({ view: "build", id: set.id, book: no }) },
    coverOf(app, set, no), p >= 1 ? h("span", { class: "lg-bookdone" }, icon("check")) : h("span", { class: "lg-bar" }, h("i", { style: { width: `${p * 100}%` } })));
  return h("div", { class: "lg-bookbox", "data-key": key, title: edit ? t("Drag to change the order") : null }, open,
    edit && isOwn(key) ? iconButton("close", t("Remove Booklet {n}", { n: no }), () => app.removeBook(set.id, key), { class: "lg-bookdel", "data-size": "sm", "data-nodrag": "" }) : null);
}

/** Grown-Up Mode: a box like the booklets that takes files, one or more. */
function addBox(app, id) {
  const pick = h("input", { type: "file", accept: "application/pdf,.pdf", multiple: true, class: "lg-hidden", tabindex: "-1", "aria-hidden": "true" });
  pick.addEventListener("change", () => { if (pick.files?.length) app.addBooks(id, pick.files); });
  return h("div", { class: "lg-bookbox" }, h("button", { type: "button", class: "lg-book lg-bookadd", "data-fk": "book-add", "aria-label": t("Add Booklet"), title: t("Add a booklet (PDF). It stays on this device."), onclick: () => pick.click() },
    h("span", { class: "lg-cover" }, icon("plus")), h("span", { class: "lg-bar" })), pick);
}

function booklets(app, set) {
  const edit = app.grown && app.has(set.id), keys = app.books(set);
  if (!keys.length && !edit) return null;
  const box = h("section", { class: "lg-books", "aria-label": t("Booklets"), "data-edit": edit ? "" : null }, keys.map((key, i) => booklet(app, set, i, key, edit)), edit ? addBox(app, set.id) : null);
  if (edit && keys.length > 1) reorderable(box, { onBusy: (on) => app.setBusy(on), onDrop: (order) => app.orderBooks(set.id, order),
    onMove: () => box.querySelectorAll("[data-key] .lg-cover b").forEach((b, i) => { b.textContent = String(i + 1); }) });
  return box;
}

/** LEGO's picture of a booklet, on top of its number as soon as it has loaded; without one the first page of the file a grown-up chose. */
export function coverOf(app, set, no) {
  const el = h("span", { class: "lg-cover" }, h("b", {}, String(no))), id = app.legoBook(set.id, no);
  const show = (src, onerror) => { const img = h("img", { alt: "", referrerpolicy: "no-referrer", onerror: () => { img.remove(); onerror?.(); } }); img.src = src; el.prepend(img); };
  const own = () => { app.thumb(set.id, no).then((src) => show(src)).catch(() => {}); };
  if (id) app.transport.cover(set.id, id).then((src) => show(src, own)).catch(own); else own();
  return el;
}

/** The booklet to go on with: the first one started or not yet done. */
export function nextBook(app, set) {
  for (let n = 1; n <= app.booklets(set); n++) if (progressOf(app.progress(set.id, n)) < 1) return n;
  return 1;
}

/** The tags of a set, in a sheet of its own: every change is saved at once and redraws the page behind it. */
function editTags(app, id) {
  const shown = (x) => { const v = tagId(x); return v && tagName(v); };   // "police" and "Police" are the same tag
  const picker = tagPicker({ values: app.find(id).tags.map(tagName), options: [...TAGS.map((x) => x.id), ...app.sets().flatMap((s) => s.tags)].map(tagName), label: t("Tags"), placeholder: t("Add Tag"), normalize: shown,
    onChange: (list) => app.change(id, { tags: list.map(tagId) }, "Tags changed") });
  openSheet({ title: t("Tags"), body: (close) => h("div", { class: "lg-form lg-tagform" }, picker, h("p", { class: "m-hint" }, t("A set can have several tags. Type to add your own.")),
    h("div", { class: "lg-endrow" }, h("button", { type: "button", class: "m-btn", onclick: () => close() }, t("Done")))) });
}

export function renderSet(app, root) {
  const { id } = app.state.get(), set = app.find(id), mine = app.has(id);
  const top = h("div", { class: "lg-titlerow lg-settop" }, iconButton("back", t("Back"), () => app.back(), { class: "lg-back" }));
  if (!set) { clear(root, top, h("div", { class: "m-empty lg-empty" }, h("span", { class: "lg-emptyico" }, icon("sad")), h("p", {}, t("Set {n} is unknown.", { n: id })))); return; }
  const name = nameIn(set);
  const fact = (ic, text, label) => h("span", { class: "lg-bigfact", title: label, "aria-label": `${label}: ${text}` }, icon(ic), text);
  const count = app.booklets(set), edit = app.grown && mine;

  const label = t("BUILD");   // one word for all states (Dennis 2026-12-29)
  const build = count
    ? h("button", { type: "button", class: "lg-build", "data-fk": "build", "aria-label": label, onclick: () => app.go({ view: "build", id, book: nextBook(app, set) }) }, icon("book"), h("span", {}, label), icon("next"))
    : app.looking.has(id) ? h("div", { class: "lg-wait", role: "status", "aria-label": t("Searching…") }, icon("book"), icon("book"), icon("book"))
      : h("div", { class: "lg-nobuild" }, icon("nobook"), t("No Instructions"));

  const more = app.similar(set);
  clear(root, top,
    h("div", { class: "lg-set" },
      h("div", { class: "lg-setpic" }, picture(app, set, { cls: "lg-hugepic" })),
      h("div", { class: "lg-setside" },
        h("h2", { class: "m-heading lg-setname" }, name),
        h("div", { class: "lg-bigfacts" }, fact("hash", id, t("Number")), set.pieces ? fact("brick", num(set.pieces), t("Pieces")) : null, set.year ? fact("year", String(set.year), t("Year")) : null, set.age ? fact("age", `${set.age}+`, t("Age")) : null),
        set.tags.length || edit ? h("div", { class: "lg-bigfacts lg-settags" }, set.tags.map((id) => fact(tagOf(id).icon, tagName(id), t("Tag"))),
          edit ? h("button", { type: "button", class: "lg-bigfact lg-edittags", "data-fk": "tags", "aria-label": t("Change Tags"), title: t("Change Tags"), onclick: () => editTags(app, id) }, icon("pencil"), set.tags.length ? null : t("Tags")) : null) : null,
        mine ? build : h("button", { type: "button", class: "lg-build", "data-fk": "build", onclick: () => app.add(set) }, icon("plus"), h("span", {}, t("Add to My Sets"))),
        h("div", { class: "lg-settoggles" }, mine ? toggles(app, set) : null,
          h("a", { class: "lg-toggle lg-tolego", href: legoPage(id), target: "_blank", rel: "noopener noreferrer", "aria-label": t("Open at LEGO"), title: t("Open at LEGO") }, icon("external"), h("span", {}, t("Open at LEGO"))),
          edit ? h("button", { type: "button", class: "lg-toggle", "aria-label": t("Remove Set"), title: t("Remove Set"), onclick: () => app.remove(id) }, icon("trash")) : null))),
    booklets(app, set),
    more.length ? h("section", {}, h("h3", { class: "m-section-title lg-moretitle" }, t("More Like This")), h("div", { class: "lg-grid" }, more.map((s) => resultCard(app, s)))) : null);
}
