// The three tabs: games (grid or list, with the filter panel), monitor (free games, wishlist) and FAB assets,
// plus the loading, empty and error screens.

import { h, clear, icon } from "./dom.js";
import { openPopover, menuKeys } from "./popover.js";
import {
  FILTER_GROUPS, visibleGames, genreCounts, presentPlatforms, coverUrl, platformsOf, platformKind, platformLabel,
  hoursParts, playtimeShort, isFavorite, freeColumns, genresOf, releaseKey, wishlistOf, daysUntil,
} from "../model/library.js";
import { STORE_LOGOS } from "./logos.js";
import { t, tg, num, locale, getLang } from "../i18n.js";

// ── small pieces ──

export function fmtHours(hrs) {
  const p = hoursParts(hrs);
  return `${num(p.value, p.digits)}${p.k ? "k" : ""} h`;
}
/** Day first in both languages (16/05/2017, 16.05.2017), like the IGDB release dates. */
export function fmtDate(iso) {
  if (!iso) return "–";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString(getLang() === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}
export const fmtRelease = (g) => (releaseKey(g) ? fmtDate(`${releaseKey(g)}T12:00:00Z`) : g.release_date || "–");

export function platformBadge(p, title = "") {
  const kind = platformKind(p);
  return h("span", { class: "gm-pb", dataset: kind ? { p: kind } : {}, title: title || null, text: p === "Multiple" ? t("Multiple") : platformLabel(p) });
}
export function gameBadge(g) {
  const ps = platformsOf(g);
  return platformBadge(g.platform, ps.length > 1 ? ps.map(platformLabel).join(", ") : "");
}
export function uskBadge(v) {
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) return h("span", { class: "gm-usk", dataset: { usk: "na" }, title: t("No Age Rating"), text: "–" });
  return h("span", { class: "gm-usk", dataset: { usk: String(n) }, title: `USK ${n}`, text: String(n) });
}

/** Cover image, or the drawn fallback (title on a gradient) when there is none or it fails. */
export function cover(g, { small = false, cls = "gm-cover" } = {}) {
  const wrap = h("div", { class: cls });
  const fallback = () => {
    const hue = [...String(g.title)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;
    return h("div", { class: "gm-coverfb", dataset: { tone: String(hue) } }, h("span", { text: g.title }));
  };
  const url = coverUrl(g, small);
  if (!url) { wrap.append(fallback()); return wrap; }
  const img = h("img", { src: url, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
  img.addEventListener("error", () => img.replaceWith(fallback()));
  wrap.append(img);
  return wrap;
}

function favButton(app, g, cls) {
  const b = h("button", { type: "button", class: cls, dataset: { fav: g.title } });
  const paint = () => {
    const on = isFavorite(app.store.get().favs, g);
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", t(on ? "Remove from Favorites" : "Add to Favorites"));
    b.title = t(on ? "Remove from Favorites" : "Add to Favorites");
  };
  b.append(icon("star", { cls: "" }));
  b.addEventListener("click", (e) => { e.stopPropagation(); app.toggleFav(g); paint(); });
  paint();
  return b;
}

// ── filter panel ──

export function filterPanel(app) {
  const { store } = app;
  const s = store.get();
  const present = presentPlatforms(s.data?.all_games || []);
  const toggle = (v) => {
    const next = new Set(store.get().filters);
    next.has(v) ? next.delete(v) : next.add(v);
    store.set({ filters: next });
  };
  const chip = (v, label) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(s.filters.has(v)), onclick: () => toggle(v), text: t(label) });
  const groups = FILTER_GROUPS.map(([label, items]) => {
    const shown = items.filter(([v]) => label === "PC" || label === "Console" ? present.has(v) : true);
    if (!shown.length) return null;
    return h("div", { class: "gm-fgroup" }, h("div", { class: "m-label gm-flabel", text: t(label) }),
      h("div", { class: "gm-chips" }, shown.map(([v, l]) => chip(v, l))));
  });
  const genreBtn = h("button", { type: "button", class: "m-chip", "aria-pressed": String(s.genres.size > 0), "aria-haspopup": "menu", "aria-expanded": "false",
    onclick: () => openGenres(app, genreBtn) },
  h("span", { text: s.genres.size === 0 ? t("All Genres") : s.genres.size === 1 ? tg([...s.genres][0]) : t("{n} genres", { n: s.genres.size }) }), icon("caret", { cls: "" }));
  const fav = h("button", { type: "button", class: "m-chip", "aria-pressed": String(s.favOnly), onclick: () => store.set({ favOnly: !store.get().favOnly }) },
    icon("star", { cls: "gm-chipstar" }), t("Favorites"));
  const n = s.filters.size + s.genres.size + (s.favOnly ? 1 : 0);
  return h("section", { class: "gm-filters", id: "gm-filters", "aria-label": t("Filters") },
    groups,
    h("div", { class: "gm-fgroup" }, h("div", { class: "m-label gm-flabel", text: t("Genre") }), h("div", { class: "gm-chips" }, genreBtn)),
    h("div", { class: "gm-fgroup" }, h("div", { class: "m-label gm-flabel", text: t("Favorites") }), h("div", { class: "gm-chips" }, fav)),
    n ? h("button", { type: "button", class: "m-btn gm-clearall", dataset: { variant: "ghost" }, text: t("Clear All"),
      onclick: () => store.set({ filters: new Set(), genres: new Set(), favOnly: false }) }) : null);
}

function openGenres(app, anchor) {
  const { store } = app;
  openPopover({
    id: "genres", anchor, label: t("Genre"), role: "menu", width: 280,
    content: () => {
      const list = h("div", { class: "gm-menu gm-genres" });
      const draw = () => {
        const sel = store.get().genres;
        clear(list,
          h("button", { type: "button", class: "m-item gm-menuitem", role: "menuitem", "aria-current": String(sel.size === 0),
            onclick: () => { store.set({ genres: new Set() }); draw(); } }, h("span", { class: "m-item-name", text: t("All Genres") }), sel.size === 0 ? icon("check", { cls: "gm-menucheck" }) : null),
          h("div", { class: "m-sep" }),
          genreCounts(store.get().data?.all_games || [], locale()).map(([name, count]) => h("button", { type: "button", class: "m-item gm-menuitem", role: "menuitem", "aria-current": String(sel.has(name)),
            onclick: () => { const next = new Set(store.get().genres); next.has(name) ? next.delete(name) : next.add(name); store.set({ genres: next }); draw(); } },
          h("span", { class: "m-item-name", text: tg(name) }), h("span", { class: "m-item-state", text: num(count) }), sel.has(name) ? icon("check", { cls: "gm-menucheck" }) : null)));
      };
      draw();
      menuKeys(list);
      return list;
    },
  });
}

// ── games ──

function card(app, g) {
  const el = h("article", { class: "gm-card", tabindex: "0", role: "button", "aria-label": g.title,
    onclick: () => app.openDetail(g),
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); app.openDetail(g); } } });
  const c = cover(g);
  c.append(favButton(app, g, "m-fav gm-fav"));
  const pt = playtimeShort(g.playtime_hours);
  el.append(c, h("div", { class: "gm-cardbody" },
    h("div", { class: "gm-cardtitle", title: g.title, text: g.title }),
    h("div", { class: "gm-cardmeta" },
      h("span", { class: "gm-playtime", text: pt || "–" }),
      h("span", { class: "gm-badges" }, gameBadge(g), uskBadge(g.age_rating)))));
  return el;
}

function row(app, g) {
  const tr = h("tr", { class: "gm-row", tabindex: "0", onclick: () => app.openDetail(g),
    onkeydown: (e) => { if (e.key === "Enter") app.openDetail(g); } });
  tr.append(
    h("td", { class: "gm-tdthumb" }, cover(g, { small: true, cls: "gm-thumb" })),
    h("td", { class: "gm-tdtitle" }, h("div", { class: "gm-tdtitlein" }, favButton(app, g, "gm-rowstar"), h("span", { title: g.title, text: g.title }))),
    h("td", {}, gameBadge(g)),
    h("td", { class: "m-num", text: fmtHours(g.playtime_hours) }),
    h("td", { class: "gm-colusk" }, uskBadge(g.age_rating)),
    h("td", { class: "m-num gm-colscore", text: g.rating ? num(g.rating, 1) : "–" }),
    h("td", { class: "gm-collast gm-muted", text: fmtDate(g.last_played) }),
    h("td", { class: "gm-colgenre" }, h("div", { class: "gm-genre", title: genresOf(g).map(tg).join(", "), text: genresOf(g).map(tg).join(", ") || "–" })));
  return tr;
}

const CHUNK = 240;

export function gamesView(app, host) {
  const s = app.store.get();
  const games = visibleGames(s.data.all_games || [], { q: s.q, favOnly: s.favOnly, isFav: (g) => isFavorite(s.favs, g), filters: s.filters, genres: s.genres }, s.sort, locale());
  app.store.set({ visibleGames: games.length });
  if (!games.length) {
    return clear(host, emptyState("search", t("No Games Found"), t("Try a different search or clear some filters.")));
  }
  // large libraries: draw in chunks so the first screen appears at once
  let i = 0;
  if (s.view === "list") {
    const tbody = h("tbody");
    const head = h("thead", {}, h("tr", {},
      h("th", { class: "gm-tdthumb" }), h("th", { text: t("Title") }), h("th", { text: t("Platform") }), h("th", { class: "m-num", text: t("Hours") }),
      h("th", { class: "gm-colusk", text: t("USK") }), h("th", { class: "m-num gm-colscore", text: t("Score") }), h("th", { class: "gm-collast", text: t("Last Played") }), h("th", { class: "gm-colgenre", text: t("Genre") })));
    clear(host, h("div", { class: "gm-panel gm-listwrap" }, h("table", { class: "m-table gm-table" }, head, tbody)));
    const more = () => { const frag = document.createDocumentFragment(); for (const g of games.slice(i, i + CHUNK)) frag.append(row(app, g)); tbody.append(frag); i += CHUNK; if (i < games.length) requestAnimationFrame(more); };
    more();
  } else {
    const grid = h("div", { class: "gm-grid" });
    clear(host, grid);
    const more = () => { const frag = document.createDocumentFragment(); for (const g of games.slice(i, i + CHUNK)) frag.append(card(app, g)); grid.append(frag); i += CHUNK; if (i < games.length) requestAnimationFrame(more); };
    more();
  }
  return host;
}

// ── monitor: free games (one column per store) and the Steam wishlist ──

const warn = (text) => h("div", { class: "m-notice gm-notice", dataset: { level: "warn" } }, h("span", { text }));

export function monitorView(app, host) {
  const f = app.store.get().free;
  const wish = wishlistOf(f);
  const notices = (f.errors || []).map((e) => warn(t("One source could not be read: {msg}", { msg: String(e.title || "").replace(/^get_(\w+) failed: /, "") })));
  const wishParts = [
    wish.sales.length ? wishGroup(t("On Sale"), wish.sales.map(saleItem)) : null,
    wish.releases.length ? wishGroup(t("Coming Soon"), wish.releases.map(releaseItem)) : null,
  ].filter(Boolean);
  return clear(host, h("div", { class: "gm-free" },
    h("section", { class: "gm-freegroup" }, h("h2", { class: "m-heading gm-freehead", text: t("Free Games") }), notices,
      h("div", { class: "gm-stores" }, freeColumns(f).map((c) => storeColumn(app, host, c)))),
    h("section", { class: "gm-freegroup" }, h("h2", { class: "m-heading gm-freehead", text: t("Wishlist") }),
      wish.error ? warn(t("The Steam wishlist could not be read: {msg}", { msg: wish.error })) : null,
      wishParts.length ? wishParts : wish.error ? null : h("p", { class: "gm-freesub", text: wish.on ? t("No game from your Steam wishlist is on sale or coming out soon.") : t("The Steam wishlist is not set up on the server (GAMES_STEAM_ID).") }))));
}

const STORE_TITLE = { "Epic Games Store": "Epic Games" };
const STORE_TERMS = { "PS Plus": "With Subscription", "Amazon Luna": "With Prime" };

function storeLogo(store) {
  const svg = icon("gift", { cls: "gm-storelogo" });
  if (STORE_LOGOS[store]) { svg.innerHTML = `<path d="${STORE_LOGOS[store]}"/>`; svg.dataset.brand = ""; }
  return svg;
}

function storeColumn(app, host, { store, items, failed }) {
  return h("section", { class: "gm-store", "aria-label": store },
    h("header", { class: "gm-storehead" }, storeLogo(store),
      h("div", { class: "gm-storename" }, h("h3", { text: STORE_TITLE[store] || store }), h("span", { text: t(STORE_TERMS[store] || "Free to Keep") }))),
    items.length ? h("ul", { class: "gm-storelist" }, items.map((it) => storeGame(app, host, it)))
      : h("p", { class: "gm-storeempty", text: failed ? t("This store could not be read.") : t("Nothing free right now.") }));
}

function storeGame(app, host, it) {
  const when = it.availability === "This Month" ? t("This Month") : it.availability === "Limited time — check store page" ? t("Limited Time") : it.availability;
  const link = /^https:\/\//.test(it.url || "");
  const mark = h("button", { type: "button", class: "m-chip gm-redeem", "aria-pressed": String(it.redeemed), dataset: { id: it.id },
    title: t(it.redeemed ? "Mark as not redeemed" : "Mark as Redeemed"),
    onclick: () => {
      app.setRedeemed(it.id, !it.redeemed);
      [...host.querySelectorAll(".gm-redeem")].find((b) => b.dataset.id === it.id)?.focus({ preventScroll: true });   // the list was redrawn
    } }, icon("check", { cls: "" }), t(it.redeemed ? "Redeemed" : "Mark as Redeemed"));
  return h("li", { class: "gm-storegame", dataset: { ...(it.isNew ? { new: "" } : {}), ...(it.redeemed ? { redeemed: "" } : {}) } },
    h("div", { class: "gm-storetitle" },
      link ? h("a", { href: it.url, target: "_blank", rel: "noopener noreferrer", title: t("Open in Store") }, it.title, icon("external")) : h("b", { text: it.title }),
      it.isNew ? h("span", { class: "gm-newpill", text: t("New") }) : null),
    h("div", { class: "gm-freemeta", text: [it.systems, when].filter(Boolean).join(" · ") }),
    mark);
}

function wishGroup(title, cards) {
  return h("div", { class: "gm-wishgroup" }, h("h3", { class: "gm-wishhead", text: title }), h("div", { class: "gm-freelist" }, cards));
}

function freeCard(it, { isNew = false, meta = "", price = null, thumb = null, pill = null } = {}) {
  return h("article", { class: "gm-freeitem", dataset: isNew ? { new: "" } : {} },
    thumb ? cover({ title: it.title, steam_appid: thumb.appid }, { cls: "gm-cover gm-freethumb" }) : null,
    h("div", { class: "gm-freetext" },
      h("div", { class: "gm-freetitle" }, h("b", { text: it.title, title: it.title }), isNew ? h("span", { class: "gm-newpill", text: t("New") }) : null),
      price,
      meta ? h("div", { class: "gm-freemeta", text: meta }) : null),
    pill,
    /^https:\/\//.test(it.url || "") ? h("a", { class: "m-circle gm-freeopen", href: it.url, target: "_blank", rel: "noopener noreferrer", "aria-label": t("Open in Store"), title: t("Open in Store") }, icon("external", { cls: "" })) : null);
}

function saleItem(s) {
  return freeCard(s, {
    isNew: !!s.new,
    thumb: s,
    price: h("div", { class: "gm-price" },
      h("span", { class: "gm-discount", text: `−${s.discount_pct} %` }),
      s.price ? h("b", { text: s.price }) : null,
      s.original_price ? h("s", { class: "gm-muted", text: s.original_price }) : null),
    meta: s.ends ? t("Until {date}", { date: fmtDate(s.ends) }) : "",
  });
}

/** Release date in the precision Steam knows: day (with "in 12 days"), month, quarter or year. */
export function fmtWishRelease(r, now = new Date()) {
  const [y, m] = String(r.release_date).split("-").map(Number);
  if (r.precision === "year") return String(y);
  if (r.precision === "quarter") return `Q${Math.ceil(m / 3)} ${y}`;
  if (r.precision === "month") return new Date(y, m - 1, 15).toLocaleDateString(locale(), { month: "long", year: "numeric" });
  const n = daysUntil(r.release_date, now);
  const rel = n == null ? "" : new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(n, "day");
  return [fmtDate(`${r.release_date}T12:00:00Z`), rel].filter(Boolean).join(" · ");
}

function releaseItem(r) {
  return freeCard(r, {
    thumb: r,
    price: h("div", { class: "gm-price" }, h("span", { class: "gm-relday", text: fmtWishRelease(r) })),
    meta: [r.preorder ? t("Pre-order") : "", r.price].filter(Boolean).join(" · "),
  });
}

// ── FAB assets ──

export function assetsView(app, host) {
  const s = app.store.get();
  const all = s.data.fab_assets || [];
  const q = s.q.toLowerCase();
  const assets = all.filter((a) => !q || String(a.title || "").toLowerCase().includes(q) || String(a.kind_detail || "").toLowerCase().includes(q));
  app.store.set({ visibleAssets: assets.length });
  if (!assets.length) {
    return clear(host, all.length ? emptyState("search", t("No Assets Found"), t("Try a different search.")) : emptyState("cube", t("No FAB Assets"), t("The Epic library export contains no FAB or Marketplace items.")));
  }
  return clear(host, h("div", { class: "gm-panel gm-listwrap" }, h("table", { class: "m-table gm-table gm-assets" },
    h("thead", {}, h("tr", {}, h("th", { text: t("Name") }), h("th", { text: t("Type") }), h("th", { class: "gm-colstore", text: t("Store") }))),
    h("tbody", {}, assets.map((a) => h("tr", {},
      h("td", { class: "gm-atitle", text: a.title }),
      h("td", { class: "gm-muted", text: a.kind_detail || t("Asset") }),
      h("td", { class: "gm-colstore" }, platformBadge(a.platform || "Epic"))))))));
}

// ── screens ──

export function emptyState(ic, title, text, action) {
  return h("div", { class: "m-empty gm-state" },
    h("span", { class: "gm-stateicon" }, icon(ic, { cls: "" })),
    h("b", { class: "gm-statetitle", text: title }),
    text ? h("p", { class: "gm-statetext", text }) : null,
    action || null);
}

export function loadingState() {
  return h("div", { class: "gm-grid gm-skelgrid", "aria-busy": "true", "aria-label": t("Loading…") },
    Array.from({ length: 12 }, () => h("div", { class: "gm-skelcard" }, h("div", { class: "m-skel gm-skelcover" }), h("div", { class: "m-skel gm-skelline" }))));
}

