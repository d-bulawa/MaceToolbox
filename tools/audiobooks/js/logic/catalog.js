// Library list (pure): search, filters, sort and the facet counts for the filter chips.
// Book = normalize.js shape; progress = Map(itemId → { currentTime, progress, isFinished, lastUpdate }).

export const SORTS = ["recent", "title", "author", "added", "duration"];
export const STATUSES = ["all", "new", "started", "finished"];

export function normalizeView(v) {
  const o = v && typeof v === "object" ? v : {};
  return {
    q: typeof o.q === "string" ? o.q : "",
    sort: SORTS.includes(o.sort) ? o.sort : "recent",
    status: STATUSES.includes(o.status) ? o.status : "all",
    tag: typeof o.tag === "string" ? o.tag : "",
    genre: typeof o.genre === "string" ? o.genre : "",
  };
}

const fold = (s) => String(s || "").toLocaleLowerCase("de").normalize("NFD").replace(/[̀-ͯ]/g, "");
const sortKey = (s) => fold(s).replace(/^(der|die|das|the|a|an|ein|eine)\s+/, "");

export function statusOf(p) {
  if (!p) return "new";
  if (p.isFinished) return "finished";
  return p.currentTime > 0 || p.progress > 0 ? "started" : "new";
}

/** Kids mode shows only books carrying the kids tag (case-insensitive). */
export function isKids(book, kidsTag) {
  const k = fold(kidsTag);
  return !!k && book.tags.some((t) => fold(t) === k);
}

export function filterBooks(books, view, progress, { kidsTag = "", kidsOnly = false } = {}) {
  const q = fold(view.q).trim();
  const words = q ? q.split(/\s+/) : [];
  const out = books.filter((b) => {
    if (kidsOnly && !isKids(b, kidsTag)) return false;
    if (view.tag && !b.tags.includes(view.tag)) return false;
    if (view.genre && !b.genres.includes(view.genre)) return false;
    if (view.status !== "all" && statusOf(progress.get(b.id)) !== view.status) return false;
    if (words.length) {
      const hay = fold([b.title, b.subtitle, b.author, b.narrator, b.series, ...b.tags, ...b.genres].join(" "));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const cmp = {
    title: (a, b) => sortKey(a.title).localeCompare(sortKey(b.title), "de"),
    author: (a, b) => fold(a.authorLF || a.author).localeCompare(fold(b.authorLF || b.author), "de") || (a.seriesSeq ?? 0) - (b.seriesSeq ?? 0) || sortKey(a.title).localeCompare(sortKey(b.title), "de"),
    added: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    duration: (a, b) => (b.duration || 0) - (a.duration || 0),
    recent: (a, b) => (progress.get(b.id)?.lastUpdate || 0) - (progress.get(a.id)?.lastUpdate || 0) || (b.addedAt || 0) - (a.addedAt || 0),
  }[view.sort] || (() => 0);
  return out.sort(cmp);
}

/** Books started and not finished, most recently listened first. */
export function continueListening(books, progress, opts = {}) {
  return filterBooks(books, { ...normalizeView({}), status: "started", sort: "recent" }, progress, opts).slice(0, 12);
}

/** [[value, count]] sorted by count, then name. */
export function facets(books, key) {
  const m = new Map();
  for (const b of books) for (const v of b[key]) m.set(v, (m.get(v) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"));
}
