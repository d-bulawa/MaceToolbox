// Add a set: the child types the number on the box on big keys and sees the matching sets at once; words go through
// the header search. Sets already in the collection show a check mark, everything else a big plus.
import { h, icon, iconButton, clear } from "./dom.js";
import { picture } from "./picture.js";
import { nameIn } from "../model/view.js";
import { t, num } from "../i18n.js";

export function resultCard(app, set) {
  const mine = app.has(set.id), name = nameIn(set);
  return h("article", { class: "m-card lg-card", "data-mine": mine ? "" : null },
    h("button", { type: "button", class: "lg-open", "aria-label": `${name}, ${set.id}`, onclick: () => app.go({ view: "set", id: set.id }) }, picture(app, set),
      h("span", { class: "lg-cardtext" }, h("span", { class: "lg-name" }, name),
        h("span", { class: "lg-facts" }, h("span", { class: "lg-no" }, set.id), set.pieces ? h("span", { class: "lg-fact" }, icon("brick"), num(set.pieces)) : null))),
    h("div", { class: "lg-cardacts" }, mine ? h("span", { class: "lg-mine", role: "img", "aria-label": t("In My Sets") }, icon("check"))
      : iconButton("plus", t("Add {name}", { name }), () => app.add(set), { class: "lg-addbtn", "data-fk": `add-${set.id}` })));
}

const PAGE = 24;

// The number pad and the real keys do the same; the query is read when the key goes down, because drawing waits a frame.
const typeDigit = (app, d) => app.setAddQuery(/^\d*$/.test(app.addQuery) ? (app.addQuery + d).slice(0, 7) : d);
const eraseLast = (app) => app.setAddQuery(app.addQuery.slice(0, -1));

/** Number keys and numpad on "Add Set": digits, Backspace (last digit), Delete (all). Text fields and dialogs keep their keys. */
export function addKeys(app) {
  document.addEventListener("keydown", (e) => {
    if (app.state.get().view !== "add" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable]") || document.querySelector('[aria-modal="true"]')) return;
    const digit = /^[0-9]$/.test(e.key) ? e.key : /^Numpad([0-9])$/.exec(e.code)?.[1];   // the numpad also without Num Lock
    if (digit) { if (!e.repeat) typeDigit(app, digit); }
    else if (e.key === "Backspace") eraseLast(app);
    else if (e.key === "Delete") app.setAddQuery("");
    else return;
    e.preventDefault();
  });
}

export function renderAdd(app, root) {
  const q = app.addQuery;
  const key = (label, content, fn, cls = "") => h("button", { type: "button", class: `lg-key ${cls}`.trim(), "aria-label": label, "data-fk": `key-${label}`, onclick: fn }, content);
  const digits = /^\d+$/.test(q) ? q : "";
  const pad = h("section", { class: "m-card lg-pad", "aria-label": t("Number on the Box") },
    h("div", { class: "lg-display", role: "status", "aria-label": digits ? `${t("Number on the Box")}: ${digits}` : t("Number on the Box") },
      Array.from({ length: Math.max(5, digits.length) }, (_, i) => h("span", { class: "lg-digit", "data-on": digits[i] ? "" : null }, digits[i] || ""))),
    h("div", { class: "lg-keys" }, ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => key(d, d, () => typeDigit(app, d))),
      key(t("Clear"), icon("close"), () => app.setAddQuery(""), "lg-keyalt"), key("0", "0", () => typeDigit(app, "0")), key(t("Delete Last Digit"), icon("erase"), () => eraseLast(app), "lg-keyalt"),
      key(t("Search by Name"), [icon("abc"), icon("search")], () => { if (digits) app.setAddQuery(""); app.search.open(); }, "lg-keyalt lg-keyword")));
  const found = app.results(q);
  let list;
  if (!found.sets.length && found.loading) list = h("div", { class: "lg-wait", role: "status", "aria-label": t("Searching…") }, icon("brick"), icon("brick"), icon("brick"));
  else if (!found.sets.length) {
    const unknown = /^\d{4,7}$/.test(q);
    list = h("div", { class: "m-empty lg-empty" }, h("span", { class: "lg-emptyico" }, icon(unknown ? "brick" : "sad")),
      h("p", {}, unknown ? t("Set {n} is not in the list. Add it anyway?", { n: q }) : found.failed ? t("The set list cannot be reached.") : t("Nothing found.")),
      unknown ? iconButton("plus", t("Add {name}", { name: q }), () => app.add({ id: q }), { class: "lg-bigbtn lg-addbtn" }) : null);
  } else {
    const max = app.addMax || PAGE, more = found.sets.length > max;
    list = [h("div", { class: "lg-grid" }, found.sets.slice(0, max).map((s) => resultCard(app, s))),
      found.loading ? h("div", { class: "lg-wait", role: "status", "aria-label": t("Searching…") }, icon("brick"), icon("brick"), icon("brick")) : null,
      more ? h("div", { class: "lg-morerow" }, iconButton("bricks", t("Show More"), () => { app.addMax = max + PAGE; app.redraw(); }, { class: "lg-bigbtn", "data-fk": "more" })) : null];
  }
  clear(root,
    h("div", { class: "m-pagehead lg-pagehead" }, h("div", { class: "lg-titlerow" }, iconButton("back", t("Back"), () => app.back(), { class: "lg-back" }), h("h2", { class: "m-heading" }, q && !digits ? `“${q}”` : t("Add Set")))),
    h("div", { class: "lg-addwork" }, pad, h("section", { class: "lg-results", "aria-label": t("Sets"), "aria-live": "polite" }, list)));
}
