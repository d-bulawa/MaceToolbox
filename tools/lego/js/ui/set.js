// One set: big picture, one big button that opens the instructions where the child stopped, the booklets as numbered
// covers, heart and star. A set that is not in the collection yet shows a big plus instead of heart and star.
import { h, icon, iconButton, clear } from "./dom.js";
import { picture } from "./picture.js";
import { toggles, tagName, noBooklets } from "./collection.js";
import { resultCard } from "./add.js";
import { TAGS, tagOf, tagId } from "../model/tags.js";
import { openSheet } from "./sheet.js";
import { tagPicker } from "../../../shared/controls.js";
import { nameIn } from "../model/view.js";
import { progressOf } from "../model/pages.js";
import { t, num, getLang } from "../i18n.js";

export const legoPage = (id) => `https://www.lego.com/${getLang() === "de" ? "de-de" : "en-us"}/service/building-instructions/${id}`;

function booklet(app, set, i) {
  const no = i + 1, p = progressOf(app.progress(set.id, no));
  return h("button", { type: "button", class: "lg-book", "data-done": p >= 1 ? "" : null, "data-fk": `book-${no}`, "aria-label": t("Booklet {n}", { n: no }) + (p > 0 ? `, ${Math.round(p * 100)}%` : ""), onclick: () => app.go({ view: "build", id: set.id, book: no }) },
    coverOf(app, set, no), p >= 1 ? h("span", { class: "lg-bookdone" }, icon("check")) : h("span", { class: "lg-bar" }, h("i", { style: { width: `${p * 100}%` } })));
}

/** LEGO's picture of a booklet, on top of its number as soon as it has loaded; without one the first page of the file a grown-up chose. */
export function coverOf(app, set, no) {
  const el = h("span", { class: "lg-cover" }, h("b", {}, String(no))), id = set.books[no - 1];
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

/** LEGO's booklets are not known here: a grown-up downloads them there and keeps them on this device. */
function fileButton(app, id, no) {
  const pick = h("input", { type: "file", accept: "application/pdf,.pdf", class: "lg-hidden", tabindex: "-1", "aria-hidden": "true" });
  pick.addEventListener("change", async () => { const f = pick.files?.[0]; if (f) await app.keepPdf(id, no, f); });
  return h("div", { class: "lg-forgrown lg-keep" }, h("p", {}, t("For grown-ups: download the booklet at LEGO and choose the file here. It then opens page by page and stays on this device.")),
    h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => pick.click() }, icon("file", ""), no > 1 ? t("Choose Booklet {n}", { n: no }) : t("Choose the Booklet")), pick);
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
  const count = app.booklets(set), books = Array.from({ length: count });

  const label = t("BUILD");   // one word for all states (Dennis 2026-12-29)
  const build = count
    ? h("button", { type: "button", class: "lg-build", "data-fk": "build", "aria-label": label, onclick: () => app.go({ view: "build", id, book: nextBook(app, set) }) }, icon("book"), h("span", {}, label), icon("next"))
    : app.looking.has(id) ? h("div", { class: "lg-wait", role: "status", "aria-label": t("Searching…") }, icon("book"), icon("book"), icon("book"))
      : h("a", { class: "lg-build", href: legoPage(id), target: "_blank", rel: "noopener noreferrer" }, icon("book"), h("span", {}, t("Open at LEGO")), icon("external"));

  let grown = null;
  if (app.grown && mine) {
    grown = h("section", { class: "m-card lg-grown", "aria-label": t("For Grown-Ups") }, h("h3", { class: "m-section-title" }, t("For Grown-Ups")),
      !set.books.length && !app.looking.has(id) ? fileButton(app, id, count + 1) : null,
      h("div", { class: "lg-endrow" },
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", "data-fk": "tags", onclick: () => editTags(app, id) }, icon("tag", ""), t("Change Tags")),
        h("a", { class: "m-btn", "data-variant": "ghost", href: legoPage(id), target: "_blank", rel: "noopener noreferrer" }, icon("external", ""), t("Open at LEGO")),
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => app.remove(id) }, icon("trash", ""), t("Remove Set"))));
  }
  const more = app.similar(set);
  clear(root, top,
    h("div", { class: "lg-set" },
      h("div", { class: "lg-setpic" }, picture(app, set, { cls: "lg-hugepic" })),
      h("div", { class: "lg-setside" },
        h("h2", { class: "m-heading lg-setname" }, name),
        h("div", { class: "lg-bigfacts" }, fact("hash", id, t("Number")), set.tags.map((id) => fact(tagOf(id).icon, tagName(id), t("Tag"))), set.pieces ? fact("brick", num(set.pieces), t("Pieces")) : null, set.age ? fact("age", `${set.age}+`, t("Age")) : null, set.year ? fact("year", String(set.year), t("Year")) : null,
          mine && noBooklets(app, set) ? h("span", { class: "lg-bigfact lg-nobook" }, icon("nobook"), t("No Instructions")) : null),
        mine ? build : h("button", { type: "button", class: "lg-build", "data-fk": "build", onclick: () => app.add(set) }, icon("plus"), h("span", {}, t("Add to My Sets"))),
        mine ? h("div", { class: "lg-settoggles" }, toggles(app, set)) : null)),
    count ? h("section", { class: "lg-books", "aria-label": t("Booklets") }, books.map((_, i) => booklet(app, set, i))) : null,
    grown,
    more.length ? h("section", {}, h("h3", { class: "m-section-title lg-moretitle" }, t("More Like This")), h("div", { class: "lg-grid" }, more.map((s) => resultCard(app, s)))) : null);
}
