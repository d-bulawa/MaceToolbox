// Overview: the header's tabs choose the grouping (Category, Cuisine, Ingredients, Cooking Time); the
// toolbar below shows its values (Breakfast, Soups, …), which jump to their section and follow the
// scroll position, then undo/redo, Favorites and Filters. Below: active filter chips and the recipe
// cards in sections. Search comes from the header.

import { h, icon, iconButton, clear, nextId, prefersReducedMotion } from "./dom.js";
import { openPopover, closePopover, menuKeys } from "./popover.js";
import { bookEdit } from "./undo.js";
import { recipeCard } from "./card.js";
import { t, tn, getLang } from "../i18n.js";
import { groupRecipes, vocabulary, CATEGORY_LABELS, TIME_BUCKETS } from "../model/recipe.js";
import { filterRecipes, activeFilterCount } from "../model/search.js";
import { plainText } from "../model/match.js";
import { emptyFilters } from "../state.js";

const MAX_TIMES = [[30, "Under 30 Min"], [60, "Up to 1 Hour"], [120, "Up to 2 Hours"]];
const NONE = { category: "No Category", cuisine: "No Cuisine Given", main: "No Main Ingredient Given" };

export function groupLabel(by, key) {
  if (by === "category") return key ? t(CATEGORY_LABELS[key] || key) : t(NONE.category);
  if (by === "time") return t(TIME_BUCKETS.find(([k]) => k === key)?.[1] || "No Time Given");
  return key || t(NONE[by]);
}
// Where the list was left (per page load): going back from a recipe returns there, as long
// as search, filters and grouping are the same.
let left = null;
const viewKey = (s) => JSON.stringify([s.filters, s.groupBy]);

const slug = (s) => String(s || "none").toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-");

export function mountOverview(app, root) {
  const { store } = app;
  const edit = bookEdit(app);
  const subs = h("div", { class: "m-seg ml-subs", role: "group", "aria-label": t("Sections") });
  const allBtn = iconButton("menu", t("All Sections"), (e) => openSections(e.currentTarget), { size: "xs", cls: "ml-allsubs", haspopup: "menu", expanded: false });
  const subnav = h("div", { class: "ml-subnav" }, subs, allBtn);
  const actions = h("div", { class: "ml-tools" });
  const bar = h("div", { class: "ml-toolbar" }, subnav, actions);
  const chips = h("div", { class: "ml-activechips", "aria-live": "polite" });
  const list = h("div", { class: "ml-groups" });
  clear(root, h("div", { class: "ml-overview" }, bar, chips, list));

  function renderBar() {
    const s = store.get();
    const n = activeFilterCount(s.filters);
    const filterBtn = h("button", { type: "button", class: "m-chip ml-filterbtn", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-pressed": String(n > 0),
      onclick: (e) => openFilters(e.currentTarget) }, icon("filter"), t("Filters"), n ? h("span", { class: "ml-count" }, String(n)) : null);
    const fav = h("button", { type: "button", class: "m-chip", "aria-pressed": String(s.filters.favorites), onclick: () => setFilter({ favorites: !store.get().filters.favorites }) }, icon("heart"), t("Favorites"));
    clear(actions, edit.el, fav, filterBtn);
  }

  // ── the values of the grouping ──
  let sections = [], current = null;
  function setSections(next) {
    sections = next;
    if (!sections.some((x) => x.id === current)) current = sections[0]?.id || null;
    clear(subs, sections.map((x) => h("button", { type: "button", "data-id": x.id, onclick: () => jump(x.id) }, x.label)));
    subnav.hidden = !sections.length;
    markCurrent();
    fit();
  }
  function markCurrent() {
    for (const b of subs.children) b.setAttribute("aria-pressed", String(b.dataset.id === current));
    const b = subs.querySelector('[aria-pressed="true"]');
    if (b) subs.scrollTo({ left: b.offsetLeft - (subs.clientWidth - b.offsetWidth) / 2 });
  }
  const fit = () => { allBtn.hidden = true; allBtn.hidden = subs.scrollWidth <= subs.clientWidth + 1; };
  const size = new ResizeObserver(fit);
  size.observe(bar);
  // lower edge of what sticks to the top: the header plus the toolbar (phones: only the values)
  const stickyBottom = () => (document.querySelector(".ml-header")?.offsetHeight || 80) + (getComputedStyle(bar).display === "contents" ? subnav : bar).offsetHeight;
  function jump(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - stickyBottom() - 14;
    window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    el.querySelector(".ml-cardlink")?.focus({ preventScroll: true });
  }
  function openSections(anchor) {
    openPopover({ id: "sections", anchor, label: t("All Sections"), role: "menu", width: 260, content: (close) => {
      const m = h("div", { role: "none" }, sections.map((x) => h("button", { type: "button", role: "menuitem", class: "m-item ml-menuitem", "aria-current": String(x.id === current), onclick: () => { close(); jump(x.id); } },
        h("span", { class: "m-item-name" }, x.label))));
      menuKeys(m);
      return m;
    } });
  }

  function renderChips() {
    const f = store.get().filters;
    const out = [];
    const chip = (text, clearFn) => h("button", { type: "button", class: "m-chip", "data-removable": "", "aria-pressed": "true", "aria-label": t("Remove Filter: {name}", { name: text }), onclick: clearFn }, text);
    if (f.query) out.push(chip(t("Search: {q}", { q: f.query }), () => app.setQuery("")));
    if (f.maxTime) out.push(chip(t(MAX_TIMES.find(([m]) => m === f.maxTime)?.[1] || ""), () => setFilter({ maxTime: null })));
    for (const c of f.cuisines) out.push(chip(c, () => setFilter({ cuisines: f.cuisines.filter((x) => x !== c) })));
    for (const tg of f.tags) out.push(chip(`#${tg}`, () => setFilter({ tags: f.tags.filter((x) => x !== tg) })));
    const have = f.have.filter(Boolean);
    if (have.length) out.push(chip(t("With: {list}", { list: have.join(", ") }), () => setFilter({ have: [] })));
    if (out.length > 1) out.push(h("button", { type: "button", class: "m-pill ml-clearall", onclick: () => { store.set({ filters: emptyFilters() }); app.header?.setSearch(""); } }, t("Clear All")));
    clear(chips, out);
  }

  function setFilter(patch) { store.set({ filters: { ...store.get().filters, ...patch } }); }

  function openFilters(anchor) {
    const vocab = vocabulary(Object.values(app.ctl.book.recipes));
    openPopover({
      id: "filters", anchor, label: t("Filters"), width: 360,
      content: () => {
        const box = h("div", { class: "ml-filters" });
        const draw = () => {
          const f = store.get().filters;
          const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
          const haveId = nextId("ml-have");
          const haveIn = h("input", { id: haveId, class: "m-input", type: "text", value: f.have.join(", "), placeholder: getLang() === "de" ? "Tomate, Feta, Ei" : "tomato, feta, egg", autocomplete: "off" });
          haveIn.addEventListener("change", () => setFilter({ have: haveIn.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean) }));
          haveIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); haveIn.dispatchEvent(new Event("change")); } });
          clear(box,
            h("div", { class: "m-pop-title" }, t("Cooking Time")),
            h("div", { class: "ml-chipwrap" }, MAX_TIMES.map(([m, label]) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(f.maxTime === m), onclick: () => { setFilter({ maxTime: f.maxTime === m ? null : m }); draw(); } }, t(label)))),
            vocab.cuisines.length ? [h("div", { class: "m-pop-title" }, t("Cuisine")),
              h("div", { class: "ml-chipwrap" }, vocab.cuisines.map((c) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(f.cuisines.includes(c)), onclick: () => { setFilter({ cuisines: toggle(f.cuisines, c) }); draw(); } }, c)))] : null,
            vocab.tags.length ? [h("div", { class: "m-pop-title" }, t("Tags")),
              h("div", { class: "ml-chipwrap" }, vocab.tags.map((tg) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(f.tags.includes(tg)), onclick: () => { setFilter({ tags: toggle(f.tags, tg) }); draw(); } }, `#${tg}`)))] : null,
            h("div", { class: "m-pop-title" }, h("label", { for: haveId }, t("With These Ingredients"))),
            h("div", { class: "ml-havebox" }, haveIn,
              h("div", { class: "m-seg", role: "group", "aria-label": t("Match") },
                [["any", "Any of Them"], ["all", "All of Them"]].map(([k, label]) => h("button", { type: "button", "aria-pressed": String(f.haveMode === k), onclick: () => { setFilter({ haveMode: k, have: haveIn.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean) }); draw(); } }, t(label)))),
              h("p", { class: "m-hint" }, t("Separate with commas. “Any” sorts by how many are used."))),
            h("div", { class: "ml-popbar" },
              h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { store.set({ filters: { ...emptyFilters(), query: store.get().filters.query } }); draw(); } }, t("Reset Filters")),
              h("button", { type: "button", class: "m-btn", onclick: () => { haveIn.dispatchEvent(new Event("change")); closePopover(); } }, t("Show Recipes"))));
        };
        draw();
        return box;
      },
    });
  }

  function renderList() {
    const s = store.get();
    const recipes = Object.values(app.ctl.book.recipes);
    const stepWords = (r) => r.steps.map((st) => plainText(st.text));
    const hits = filterRecipes(recipes, s.filters, stepWords);
    const wanted = s.filters.have.filter(Boolean).length;
    const uses = new Map(hits.map((x) => [x.recipe.id, x.uses]));
    const collator = new Intl.Collator(getLang());
    // with "any" ingredients the best matches come first in one list
    const groups = wanted && s.filters.haveMode === "any"
      ? [{ key: "__have", items: hits.map((x) => x.recipe) }]
      : groupRecipes(hits.map((x) => x.recipe), s.groupBy, collator);
    if (!hits.length) {
      clear(list, h("div", { class: "m-card ml-state" }, h("div", { class: "m-empty" },
        h("span", { class: "ml-emptyicon", "aria-hidden": "true" }, icon("search")),
        h("h2", { class: "m-dialog-title" }, t("No Matching Recipes")),
        h("p", { class: "m-hint" }, t("Try fewer filters or another word.")),
        h("button", { type: "button", class: "m-btn", onclick: () => { store.set({ filters: emptyFilters() }); app.header?.setSearch(""); } }, t("Clear All")))));
      setSections([]);
      return;
    }
    const found = groups.map((g) => {
      const id = `ml-g-${slug(g.key)}`;
      const label = g.key === "__have" ? t("Best Matches") : groupLabel(s.groupBy, g.key);
      return { id, label, el: h("section", { class: "ml-group", id, "aria-labelledby": `${id}-h` },
        h("h2", { class: "m-heading ml-grouphead", id: `${id}-h` }, label, h("span", { class: "ml-groupcount" }, tn(g.items.length, "{n} Recipe", "{n} Recipes"))),
        h("div", { class: "ml-grid" }, g.items.map((r) => recipeCard(app, r, { uses: uses.get(r.id), wanted })))) };
    });
    clear(list, found.map((x) => x.el));
    setSections(found.map(({ id, label }) => ({ id, label })));
    spy();
  }
  /** The section at the top (below the sticky bars) is the current value; at the page's end the last one. */
  function spy() {
    const top = stickyBottom() + 24;
    const els = [...list.querySelectorAll(".ml-group")];
    let cur = null;
    for (const el of els) if (el.getBoundingClientRect().top - top <= 1) cur = el.id;
    if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) cur = els.at(-1)?.id || cur;
    cur ||= els[0]?.id || null;
    if (cur !== current) { current = cur; markCurrent(); }
  }
  let y = 0;
  const onScroll = () => { y = window.scrollY; spy(); };
  window.addEventListener("scroll", onScroll, { passive: true });

  const unsub = store.subscribe((c) => {
    if (c.has("filters")) { renderBar(); renderChips(); }
    if (c.has("filters") || c.has("groupBy") || c.has("rev")) renderList();
    if (c.has("groupBy")) window.scrollTo({ top: 0 });
  });
  renderBar(); renderChips(); renderList();
  if (left && left.key === viewKey(store.get())) {
    window.scrollTo({ top: left.y });
    y = window.scrollY;
    spy();
  }
  return {
    destroy() {
      left = { y, key: viewKey(store.get()) };
      unsub(); size.disconnect(); edit.destroy(); window.removeEventListener("scroll", onScroll);
    },
  };
}
