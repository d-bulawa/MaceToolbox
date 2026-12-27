// The collection: big category pictures to tap, then the sets as cards, grouped, sorted and filtered.
import { h, icon, iconButton, iconSeg, clear } from "./dom.js";
import { picture } from "./picture.js";
import { openSheet, closeSheet } from "./sheet.js";
import { CATS, catOf } from "../model/categories.js";
import { filterSets, sortSets, groupSets, nameIn } from "../model/view.js";
import { progressOf } from "../model/pages.js";
import { viewBar, filterOption, filterChips, foldGroup } from "../../../shared/viewbar.js";
import { VIEWS } from "./header.js";
import { t, tn, num, getLang } from "../i18n.js";

const SIZES = [["small", "Small", "small"], ["medium", "Medium", "medium"], ["big", "Big", "big"]];
export const sizeName = (s) => t({ small: "Small", medium: "Medium", big: "Big" }[s] || "Unknown");
const ic = (name) => () => icon(name, "");

/** Heart and star of a set, on the card and on the set's page. */
export function toggles(app, set) {
  const one = (key, name, on, off) => h("button", { type: "button", class: `lg-toggle lg-${name}`, "aria-pressed": String(!!set[key]), "aria-label": t(set[key] ? on : off), title: t(set[key] ? on : off), "data-fk": `${name}-${set.id}`,
    onclick: (e) => { e.stopPropagation(); app.toggle(set.id, key); } }, icon(name));
  return [one("fav", "heart", "Remove From Favorites", "Add to Favorites"), one("built", "star", "Not Built Yet", "Built")];
}

/** How far the child is in all booklets of a set, 0 … 1. */
export const setProgress = (app, set) => (app.booklets(set) ? Array.from({ length: app.booklets(set) }).reduce((s, _, i) => s + progressOf(app.progress(set.id, i + 1)), 0) / set.books.length : 0);

export function setCard(app, set) {
  const name = nameIn(set, getLang()), p = setProgress(app, set);
  return h("article", { class: "m-card lg-card" },
    h("button", { type: "button", class: "lg-open", "data-fk": `set-${set.id}`, "aria-label": `${name}, ${set.id}`, onclick: () => app.go({ view: "set", id: set.id }) },
      picture(app, set),
      h("span", { class: "lg-cardtext" },
        h("span", { class: "lg-name" }, name),
        h("span", { class: "lg-facts" }, h("span", { class: "lg-no" }, set.id), set.pieces ? h("span", { class: "lg-fact", title: t("Pieces") }, icon("brick"), num(set.pieces)) : null, set.age ? h("span", { class: "lg-fact", title: t("Age") }, icon("age"), `${set.age}+`) : null))),
    h("div", { class: "lg-cardacts" }, toggles(app, set)),
    p > 0 && !set.built ? h("div", { class: "lg-bar", role: "img", "aria-label": t("{p}% built", { p: Math.round(p * 100) }) }, h("i", { style: { width: `${Math.max(4, p * 100)}%` } })) : null);
}

function catBar(app, inView, f) {
  const used = CATS.filter((c) => inView.some((s) => s.cat === c.id));
  if (used.length < 2) return null;
  const btn = (id, label, name, n) => h("button", { type: "button", class: "lg-cat", "aria-pressed": String(f.cat === id), "data-fk": `cat-${id}`, "aria-label": `${label}, ${tn(n, "{n} set", "{n} sets")}`,
    onclick: () => app.setFilter({ cat: f.cat === id ? "" : id }) }, h("span", { class: "lg-catico" }, icon(name)), h("span", { class: "lg-catname" }, label));
  const bar = h("div", { class: "lg-cats", role: "group", "aria-label": t("Category") }, btn("", t("All"), "all", inView.length));
  for (const c of used) { const b = btn(c.id, t(c.label), c.id, inView.filter((s) => s.cat === c.id).length); b.style.setProperty("--cat", `var(--chart-${c.color})`); bar.append(b); }
  return bar;
}

function groupTitle(by, key) {
  if (by === "cat") { const c = catOf(key), e = h("span", { class: "lg-gtitle" }, h("span", { class: "lg-gico" }, icon(c.id)), t(c.label)); e.style.setProperty("--cat", `var(--chart-${c.color})`); return e; }
  const [name, text] = by === "size" ? [key === "unknown" ? "brick" : key, sizeName(key)] : by === "age" ? ["age", key === "0" ? t("Unknown") : `${key}+`] : ["year", key === "0" ? t("Unknown") : key];
  return h("span", { class: "lg-gtitle" }, h("span", { class: "lg-gico" }, icon(name)), text);
}

export function renderCollection(app, root) {
  const { view } = app.state.get(), f = app.filter, lang = getLang();
  const labelOf = (c) => `${catOf(c).label} ${t(catOf(c).label)}`;
  const inView = filterSets(app.sets(), { view });
  if (f.cat && !inView.some((s) => s.cat === f.cat)) f.cat = "";
  const shown = filterSets(inView, { ...f, view }, labelOf);
  const groups = groupSets(sortSets(shown, app.sort, lang), app.group);
  const active = [f.size, f.age, f.state].filter(Boolean).length;
  const title = VIEWS.find(([v]) => v === view)[1];
  const ages = [...new Set(app.sets().map((s) => s.age).filter(Boolean))].sort((a, b) => a - b);

  const bar = viewBar({
    filter: {
      count: active, openSheet, closeSheet, endrow: "lg-endrow", onReset: () => app.setFilter({ size: "", age: "", state: "" }),
      build: () => [
        filterOption(t("Size"), iconSeg([["", t("All"), "all"], ...SIZES.map(([v, l, i]) => [v, t(l), i])], f.size, (v) => app.setFilter({ size: v }), t("Size"))),
        filterOption(t("Stars"), iconSeg([["", t("All"), "all"], ["built", t("Built"), "star"], ["open", t("Not Built Yet"), "brick"]], f.state, (v) => app.setFilter({ state: v }), t("Stars"))),
        ages.length > 1 ? filterOption(t("My Age"), iconSeg([["", t("All"), "all"], ...ages.map((a) => [String(a), String(a), "age"])], f.age, (v) => app.setFilter({ age: v }), t("My Age"))) : null,
      ],
    },
    sort: { value: app.sort, onPick: (v) => app.setView("sort", v), options: [["added", t("Newest First"), ic("plus")], ["name", t("Name"), ic("abc")], ["number", t("Number"), ic("hash")], ["big", t("Biggest First"), ic("big")], ["small", t("Smallest First"), ic("small")], ["year", t("Year"), ic("year")]] },
    group: { value: app.group, onPick: (v) => app.setView("group", v), options: [["cat", t("Category"), ic("all")], ["size", t("Size"), ic("bricks")], ["age", t("Age"), ic("age")], ["year", t("Year"), ic("year")], ["none", t("No Groups"), ic("close")]] },
    collapse: app.group !== "none" && groups.length > 1 && !f.q ? { keys: groups.map((g) => `${app.group}-${g.key}`), fold: app.fold, onToggle: () => app.redraw() } : null,
  });

  const grid = (sets) => h("div", { class: "lg-grid" }, sets.map((s) => setCard(app, s)));
  let body;
  if (!shown.length) body = emptyState(app, { view, any: inView.length > 0 });
  else if (app.group === "none") body = grid(shown.length ? groups[0].sets : []);
  else body = groups.map((g) => foldGroup({ key: `${app.group}-${g.key}`, title: groupTitle(app.group, g.key), count: g.sets.length, fold: app.fold, onToggle: () => app.redraw(), open: !!f.q, body: () => grid(g.sets) }));

  clear(root,
    h("div", { class: "m-pagehead lg-pagehead" }, h("h2", { class: "m-heading" }, t(title)), bar),
    filterChips([f.q && [f.q, () => { app.search.setValue(""); app.setFilter({ q: "" }); }], f.size && [sizeName(f.size), () => app.setFilter({ size: "" })],
      f.state && [t(f.state === "built" ? "Built" : "Not Built Yet"), () => app.setFilter({ state: "" })], f.age && [t("Up to {n} years", { n: f.age }), () => app.setFilter({ age: "" })]]),
    catBar(app, inView, f), body);
}

/** Nothing on this device yet and the server has not answered (or not let us in). */
function notReady(app) {
  const { sync } = app.repo.state;
  if (sync === "syncing") return h("div", { class: "lg-wait", role: "status", "aria-label": t("Loading…") }, icon("brick"), icon("brick"), icon("brick"));
  if (!["offline", "auth", "error"].includes(sync)) return null;
  const auth = sync === "auth";
  return h("div", { class: "m-empty lg-empty", role: "alert" }, h("span", { class: "lg-emptyico" }, icon("sad")),
    h("p", {}, t(auth ? "For grown-ups: sign in once with a Home Assistant token (profile menu)." : "The Lego server cannot be reached.")),
    auth ? h("button", { type: "button", class: "m-btn", onclick: () => document.querySelector(".lg-header .m-avatar")?.click() }, icon("user", ""), t("Sign In"))
      : h("button", { type: "button", class: "m-btn", onclick: () => app.repo.sync() }, icon("sync", ""), t("Try Again")));
}
function emptyState(app, { view, any }) {
  const wait = app.sets().length ? null : notReady(app);
  if (wait) return wait;
  const [name, text] = any ? ["sad", "Nothing found."] : view === "fav" ? ["heart", "Tap the heart on a set you love."] : view === "built" ? ["star", "Tap the star when a set is built."] : ["bricks", "No sets yet."];
  return h("div", { class: "m-empty lg-empty" }, h("span", { class: "lg-emptyico" }, icon(name)), h("p", {}, t(text)),
    any ? iconButton("back", t("Show All"), () => { app.search.setValue(""); app.setFilter({ q: "", cat: "", size: "", age: "", state: "" }); }, { class: "lg-bigbtn" })
      : view === "all" ? h("button", { type: "button", class: "m-btn", onclick: () => app.go({ view: "add" }) }, icon("plus", ""), t("Add Set")) : null);
}
