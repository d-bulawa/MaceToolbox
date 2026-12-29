// The collection: big tag pictures to tap, then the sets as cards, grouped, sorted and filtered. The row with filter,
// sort and group stays below the header; once the big pictures are scrolled away, small ones take the place of the title
// in it (Dennis 2026-12-29). Two sets of buttons, so the height of the row never changes and nothing jumps.
import { h, icon, iconButton, iconSeg, clear } from "./dom.js";
import { picture } from "./picture.js";
import { openSheet, closeSheet } from "./sheet.js";
import { tagOf, usedTags, hasTag } from "../model/tags.js";
import { filterSets, sortSets, groupSets, nameIn } from "../model/view.js";
import { progressOf } from "../model/pages.js";
import { viewBar, filterOption, filterChips, foldGroup } from "../../../shared/viewbar.js";
import { VIEWS } from "./header.js";
import { t, tn, num, getLang } from "../i18n.js";

const SIZES = [["small", "Small", "small"], ["medium", "Medium", "medium"], ["big", "Big", "big"]];
export const sizeName = (s) => t({ small: "Small", medium: "Medium", big: "Big" }[s] || "Unknown");
const ic = (name) => () => icon(name, "");

/** The shown name of a tag; own tags stay as typed. */
export const tagName = (id) => { const x = tagOf(id); return x.own ? x.label : t(x.label); };

/** Heart and star of a set, on the card and on the set's page. */
export function toggles(app, set, scope = "") {
  const one = (key, name, on, off) => h("button", { type: "button", class: `lg-toggle lg-${name}`, "aria-pressed": String(!!set[key]), "aria-label": t(set[key] ? on : off), title: t(set[key] ? on : off), "data-fk": `${name}-${set.id}${scope}`,
    onclick: (e) => { e.stopPropagation(); app.toggle(set.id, key); } }, icon(name));
  return [one("fav", "heart", "Remove From Favorites", "Add to Favorites"), one("built", "star", "Not Built Yet", "Built")];
}

/** How far the child is in all booklets of a set, 0 … 1. */
export const setProgress = (app, set) => (app.booklets(set) ? Array.from({ length: app.booklets(set) }).reduce((s, _, i) => s + progressOf(app.progress(set.id, i + 1)), 0) / app.booklets(set) : 0);

/** No booklet at LEGO and none from a file (not while they are still looked up). */
export const noBooklets = (app, set) => !app.booklets(set) && !app.looking.has(set.id);

/** scope: the group the card stands in, because a set with several tags is there more than once. */
export function setCard(app, set, scope = "") {
  const name = nameIn(set), p = setProgress(app, set);
  return h("article", { class: "m-card lg-card" },
    h("button", { type: "button", class: "lg-open", "data-fk": `set-${set.id}${scope}`, "aria-label": `${name}, ${set.id}${noBooklets(app, set) ? `, ${t("No Instructions")}` : ""}`, onclick: () => app.go({ view: "set", id: set.id }) },
      picture(app, set),
      h("span", { class: "lg-cardtext" },
        h("span", { class: "lg-name" }, name),
        h("span", { class: "lg-facts" }, h("span", { class: "lg-no" }, set.id), set.pieces ? h("span", { class: "lg-fact", title: t("Pieces") }, icon("brick"), num(set.pieces)) : null, set.age ? h("span", { class: "lg-fact", title: t("Age") }, icon("age"), `${set.age}+`) : null,
          noBooklets(app, set) ? h("span", { class: "lg-fact lg-nobook", role: "img", title: t("No Instructions"), "aria-label": t("No Instructions") }, icon("nobook")) : null))),
    h("div", { class: "lg-cardacts" }, toggles(app, set, scope)),
    p > 0 && !set.built ? h("div", { class: "lg-bar", role: "img", "aria-label": t("{p}% built", { p: Math.round(p * 100) }) }, h("i", { style: { width: `${Math.max(4, p * 100)}%` } })) : null);
}

/** The tags of the shown sets as buttons: big below the title, small in the row that stays (mini). */
function tagBar(app, inView, f, mini = false) {
  const used = usedTags(inView);
  if (used.length < 2) return null;
  const btn = (id, name, ic, n) => h("button", { type: "button", class: "lg-cat", "aria-pressed": String(f.tag === id), "data-fk": `${mini ? "mini" : "tag"}-${id}`, title: mini ? name : null, "aria-label": `${name}, ${tn(n, "{n} set", "{n} sets")}`,
    onclick: () => { app.setFilter({ tag: f.tag === id ? "" : id }); if (mini) requestAnimationFrame(toList); } }, h("span", { class: "lg-catico" }, icon(ic)), mini ? null : h("span", { class: "lg-catname" }, name));
  const bar = h("div", { class: mini ? "lg-minis" : "lg-cats", role: "group", "aria-label": t("Tags") }, btn("", t("All"), "all", inView.length));
  for (const id of used) { const x = tagOf(id), b = btn(id, tagName(id), x.icon, inView.filter((s) => hasTag(s, id)).length); b.style.setProperty("--cat", `var(--chart-${x.color})`); bar.append(b); }
  return bar;
}

/** After a tap on a small picture: the first set right below the row that stays. */
function toList() {
  const list = document.querySelector(".lg-list"), row = document.querySelector(".lg-toolbar");
  if (list && row) window.scrollTo({ top: list.getBoundingClientRect().top + window.scrollY - row.getBoundingClientRect().bottom });
}
/** Small pictures in the row as soon as the big ones are below it. */
function updateStuck() {
  const row = document.querySelector(".lg-toolbar"), big = document.querySelector(".lg-cats");
  if (row) row.toggleAttribute("data-stuck", !!big && big.getBoundingClientRect().bottom - row.getBoundingClientRect().bottom < 24);
}
window.addEventListener("scroll", updateStuck, { passive: true });
window.addEventListener("resize", updateStuck);

function groupTitle(by, key) {
  if (by === "tag") { const c = tagOf(key), e = h("span", { class: "lg-gtitle" }, h("span", { class: "lg-gico" }, icon(c.icon)), tagName(key)); e.style.setProperty("--cat", `var(--chart-${c.color})`); return e; }
  const [name, text] = by === "size" ? [key === "unknown" ? "brick" : key, sizeName(key)] : by === "age" ? ["age", key === "0" ? t("Unknown") : `${key}+`] : ["year", key === "0" ? t("Unknown") : key];
  return h("span", { class: "lg-gtitle" }, h("span", { class: "lg-gico" }, icon(name)), text);
}

export function renderCollection(app, root) {
  const { view } = app.state.get(), f = app.filter, lang = getLang();
  const inView = filterSets(app.sets(), { view });
  if (f.tag && !inView.some((s) => hasTag(s, f.tag))) f.tag = "";
  const shown = filterSets(inView, { ...f, view });
  const groups = groupSets(sortSets(shown, app.sort, lang), app.group, f.tag);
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
    group: { value: app.group, onPick: (v) => app.setView("group", v), options: [["tag", t("Tag"), ic("tag")], ["size", t("Size"), ic("bricks")], ["age", t("Age"), ic("age")], ["year", t("Year"), ic("year")], ["none", t("No Groups"), ic("close")]] },
    collapse: app.group !== "none" && groups.length > 1 && !f.q ? { keys: groups.map((g) => `${app.group}-${g.key}`), fold: app.fold, onToggle: () => app.redraw() } : null,
  });

  const grid = (sets, key = "") => h("div", { class: "lg-grid" }, sets.map((s) => setCard(app, s, key && `@${key}`)));
  let body;
  if (!shown.length) body = emptyState(app, { view, any: inView.length > 0 });
  else if (app.group === "none") body = grid(shown.length ? groups[0].sets : []);
  else body = groups.map((g) => foldGroup({ key: `${app.group}-${g.key}`, title: groupTitle(app.group, g.key), count: g.sets.length, fold: app.fold, onToggle: () => app.redraw(), open: !!f.q, body: () => grid(g.sets, g.key) }));

  const minis = tagBar(app, inView, f, true), left = root.querySelector(".lg-minis")?.scrollLeft || 0;
  clear(root,
    h("div", { class: "lg-toolbar" }, h("div", { class: "lg-lead" }, h("h2", { class: "m-heading" }, t(title)), minis), bar),
    filterChips([f.q && [f.q, () => { app.search.setValue(""); app.setFilter({ q: "" }); }], f.size && [sizeName(f.size), () => app.setFilter({ size: "" })],
      f.state && [t(f.state === "built" ? "Built" : "Not Built Yet"), () => app.setFilter({ state: "" })], f.age && [t("Up to {n} years", { n: f.age }), () => app.setFilter({ age: "" })]]),
    tagBar(app, inView, f), h("div", { class: "lg-list" }, body));
  if (minis) minis.scrollLeft = left;
  updateStuck();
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
    any ? iconButton("back", t("Show All"), () => { app.search.setValue(""); app.setFilter({ q: "", tag: "", size: "", age: "", state: "" }); }, { class: "lg-bigbtn" })
      : view === "all" ? h("button", { type: "button", class: "m-btn", onclick: () => app.go({ view: "add" }) }, icon("plus", ""), t("Add Set")) : null);
}
