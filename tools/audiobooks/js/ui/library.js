// Library view: Continue Listening row, toolbar (search, sort, status, tag and genre chips) and the
// cover grid. Kids mode (profile) limits everything to books with the kids tag.

import { h, icon, clear, cover } from "./dom.js";
import { filterBooks, continueListening, facets, statusOf, SORTS } from "../logic/catalog.js";
import { t, tn, fmtDur } from "../i18n.js";
import { openPopover, closePopover, menuKeys } from "./popover.js";
import { SORT_LABEL, STATUS_LABEL } from "./labels.js";


export function mountLibrary(app, root) {
  const { store } = app;
  const search = h("input", { class: "ab-searchinput", type: "search", placeholder: t("Search title, author, narrator, series"), "aria-label": t("Search"), value: app.view().q });
  search.addEventListener("input", () => app.setView({ q: search.value }));
  const sortBtn = h("button", { type: "button", class: "m-pill ab-toolpill", "aria-haspopup": "menu", "aria-expanded": "false" });
  sortBtn.addEventListener("click", () => openSort(app, sortBtn));
  const statusRow = h("div", { class: "ab-chips", role: "group", "aria-label": t("Status") });
  const tagRow = h("div", { class: "ab-chips", role: "group", "aria-label": t("Categories") });
  const contHost = h("section", { class: "ab-continue", "aria-label": t("Continue Listening") });
  const countEl = h("p", { class: "ab-count", "aria-live": "polite" });
  const grid = h("div", { class: "ab-grid" });
  const state = h("div", { class: "ab-state" });

  clear(root, h("div", { class: "ab-lib" },
    contHost,
    h("div", { class: "m-toolbar ab-toolbar" },
      h("label", { class: "ab-search" }, icon("search"), search),
      sortBtn),
    statusRow, tagRow, countEl, state, grid));

  function render() {
    const s = store.get();
    const v = app.view();
    sortBtn.replaceChildren(icon("list"), t(SORT_LABEL[v.sort]), icon("chevronDown"));
    clear(state);
    if (s.conn.status !== "online" || s.loading) {
      clear(grid); clear(contHost); clear(statusRow); clear(tagRow); countEl.textContent = "";
      if (s.loading || s.conn.status === "connecting") state.append(skeleton());
      return;
    }
    const base = app.visibleBooks();
    const opts = app.kidsOpts();
    // continue row
    const cont = v.q || v.tag || v.genre || v.status !== "all" ? [] : continueListening(base, s.progress, opts);
    clear(contHost, cont.length ? [h("h2", { class: "ab-heading", text: t("Continue Listening") }), h("div", { class: "ab-controw" }, cont.map((b) => contCard(app, b)))] : null);
    // chips
    clear(statusRow, Object.keys(STATUS_LABEL).map((k) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(v.status === k), onclick: () => app.setView({ status: k }) }, t(STATUS_LABEL[k]))));
    const tags = facets(base, "tags").slice(0, 14), genres = facets(base, "genres").filter(([g]) => !tags.some(([x]) => x === g)).slice(0, 8);
    clear(tagRow,
      tags.map(([tag, n]) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(v.tag === tag), title: tn(n, "{n} Audiobook", "{n} Audiobooks"), onclick: () => app.setView({ tag: v.tag === tag ? "" : tag, genre: "" }) }, icon("tag"), tag)),
      genres.map(([g, n]) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(v.genre === g), title: tn(n, "{n} Audiobook", "{n} Audiobooks"), onclick: () => app.setView({ genre: v.genre === g ? "" : g, tag: "" }) }, g)));
    // grid
    const list = filterBooks(base, v, s.progress, opts);
    countEl.textContent = tn(list.length, "{n} Audiobook", "{n} Audiobooks");
    if (!base.length) { state.append(empty(app)); clear(grid); return; }
    if (!list.length) state.append(h("div", { class: "m-empty ab-empty" }, h("b", { text: t("Nothing Found") }), h("span", { text: t("Try another search or remove a filter.") }),
      h("button", { type: "button", class: "m-btn", "data-variant": "ghost", text: t("Reset Filters"), onclick: () => { search.value = ""; app.setView({ q: "", tag: "", genre: "", status: "all" }); } })));
    clear(grid, list.map((b) => tile(app, b)));
  }

  const unsub = store.subscribe((changed) => {
    if (["books", "progress", "view", "conn", "loading", "kids", "user"].some((k) => changed.has(k))) render();
  });
  render();
  return { destroy: unsub };
}

function pct(p, b) {
  if (!p) return 0;
  if (p.isFinished) return 100;
  const d = p.duration || b.duration;
  return d ? Math.min(100, Math.round((p.currentTime / d) * 100)) : Math.round((p.progress || 0) * 100);
}

function tile(app, b) {
  const p = app.progressOf(b.id);
  const st = statusOf(p);
  const c = cover(app.coverUrl(b), b.title);
  if (st === "started") c.append(h("span", { class: "ab-bar", style: { "--p": `${pct(p, b)}%` } }));
  if (st === "finished") c.append(h("span", { class: "ab-donemark", title: t("Finished") }, icon("check", { cls: "" })));
  return h("button", { type: "button", class: "ab-tile", onclick: () => app.go(`#/book/${b.id}`), "aria-label": `${b.title}, ${b.author}` },
    c,
    h("span", { class: "ab-tiletitle", text: b.title }),
    h("span", { class: "ab-tilemeta", text: [b.author, fmtDur(b.duration)].filter(Boolean).join(" · ") }));
}

function contCard(app, b) {
  const p = app.progressOf(b.id);
  const left = Math.max(0, (p?.duration || b.duration) - (p?.currentTime || 0));
  const c = cover(app.coverUrl(b), b.title, "ab-contcover");
  c.append(h("span", { class: "ab-bar", style: { "--p": `${pct(p, b)}%` } }));
  const playBtn = h("button", { type: "button", class: "m-circle ab-contplay", "data-size": "sm", "aria-label": t("Play {title}", { title: b.title }), title: t("Play"),
    onclick: (e) => { e.stopPropagation(); app.playBook(b); } }, icon("play", { cls: "" }));
  return h("div", { class: "ab-contcard", role: "group", "aria-label": b.title },
    h("button", { type: "button", class: "ab-contmain", onclick: () => app.go(`#/book/${b.id}`) },
      c,
      h("span", { class: "ab-conttext" }, h("b", { text: b.title }), h("span", { text: b.author }), h("small", { text: t("{time} left", { time: fmtDur(left) }) }))),
    playBtn);
}

function empty(app) {
  const kids = app.store.get().kids;
  return h("div", { class: "m-empty ab-empty" },
    h("span", { class: "ab-emptyico" }, icon(kids ? "child" : "headphones")),
    h("b", { text: kids ? t("No Kids' Audiobooks Yet") : t("No Audiobooks Yet") }),
    h("span", { text: kids ? t("Books with the kids tag appear here. Tag them under Import › Categorize.") : t("Put audiobooks into the library folder on the NAS or upload them under Import.") }),
    app.canImport() && !kids ? h("button", { type: "button", class: "m-btn", onclick: () => app.go("#/import") }, icon("upload"), t("Import Audiobooks")) : null);
}

function skeleton() {
  return h("div", { class: "ab-skelgrid", "aria-hidden": "true" }, Array.from({ length: 12 }, () => h("div", { class: "ab-skeltile" },
    h("span", { class: "m-skel ab-skelcover" }), h("span", { class: "m-skel ab-skelline" }))));
}

function openSort(app, anchor) {
  openPopover({
    id: "sort", anchor, label: t("Sort"), role: "menu", width: 220,
    content: () => {
      const v = app.view();
      const menu = h("div", { class: "ab-menu", role: "menu" }, SORTS.map((k) => h("button", {
        type: "button", class: "ab-menuitem m-row", role: "menuitem", "aria-current": String(v.sort === k),
        onclick: () => { closePopover(); app.setView({ sort: k }); },
      }, h("span", {}, t(SORT_LABEL[k])), v.sort === k ? icon("check") : null)));
      menuKeys(menu);
      return menu;
    },
  });
}
