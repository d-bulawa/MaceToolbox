// Pure library logic (no DOM): filtering, sorting, cover addresses and counts. The games come from
// games-api /api/library (games-api/gaming_db_export.py): one entry per game, merged across platforms
// (platform "Multiple", platforms[], entries[] with the per-store rows).

export const IGDB_COVER = (id, size) => `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg`;
export const STEAM_CDN = (id) => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`;

/** Sort options of the sort menu: [value "<column>|<dir>", English label]. */
export const SORTS = [
  ["last_played|desc", "Last Played"],
  ["playtime_hours|desc", "Most Played"],
  ["playtime_hours|asc", "Least Played"],
  ["title|asc", "Title A–Z"],
  ["title|desc", "Title Z–A"],
  ["rating|desc", "Top Rated"],
  ["release|desc", "Newest Release"],
  ["age_rating|asc", "Age Rating"],
];
export const DEFAULT_SORT = "last_played|desc";
const NUMERIC = new Set(["playtime_hours", "rating", "age_rating"]);

/** Filter groups of the filter panel: [group label, [[filter value, chip label]]]. */
export const FILTER_GROUPS = [
  ["Category", [["PC", "PC"], ["Console", "Console"]]],
  ["PC", [["Amazon", "Amazon"], ["Epic", "Epic"], ["GOG", "GOG"], ["Steam", "Steam"]]],
  ["Console", [["PS3", "PS3"], ["PS4", "PS4"], ["PS5", "PS5"], ["PSVITA", "Vita"]]],
  ["Age Rating", [["usk:0", "0"], ["usk:6", "6"], ["usk:12", "12"], ["usk:16", "16"], ["usk:18", "18"]]],
];

export const platformsOf = (g) => (g.platforms && g.platforms.length ? g.platforms : [g.platform].filter(Boolean));
export const titlesOf = (g) => (g.entries ? [g.title, ...g.entries.map((e) => e.title)] : [g.title]);
export const genresOf = (g) => (g.genres ? String(g.genres).split(",").map((x) => x.trim()).filter(Boolean) : []);
export const themesOf = (g) => (g.themes ? String(g.themes).split(",").map((x) => x.trim()).filter(Boolean) : []);

/** "16/05/2017" (IGDB export format) or ISO → sortable "2017-05-16", else "". */
export function releaseKey(g) {
  const s = String(g.release_date || "");
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "";
}

export function coverUrl(g, small = false) {
  if (g.cover_image_id) return IGDB_COVER(g.cover_image_id, small ? "t_cover_small" : "t_cover_big");
  if (g.image_url) return g.image_url;                          // Epic/GOG/Amazon box art from Heroic
  const steamId = g.steam_appid || (g.source === "steam" && g.external_id);
  return steamId ? STEAM_CDN(steamId) : "";
}

/** Platform → colour group of its badge (CSS gm-pb-*). */
export function platformKind(p) {
  const k = String(p || "").toLowerCase().replace(/\s/g, "");
  if (/^ps|psn|vita/.test(k)) return "ps";
  return { steam: "steam", pc: "steam", epic: "epic", epicgames: "epic", gog: "gog", amazon: "amazon", multiple: "multi" }[k] || "";
}
export const platformLabel = (p) => ({ PSVITA: "Vita", EpicGames: "Epic" }[p] || p);

/** Does a game pass search, favorites, filters and genres? */
export function matches(g, { q = "", favOnly = false, isFav = () => false, filters = new Set(), genres = new Set() } = {}) {
  if (q) {
    const n = q.toLowerCase();
    if (!titlesOf(g).some((t) => String(t || "").toLowerCase().includes(n))) return false;
  }
  if (favOnly && !isFav(g)) return false;
  if (filters.size) {
    const usk = [], plat = [];
    for (const f of filters) (f.startsWith("usk:") ? usk : plat).push(f);
    if (usk.length && !usk.some((f) => Number.parseInt(g.age_rating, 10) === Number.parseInt(f.slice(4), 10))) return false;
    const cats = g.categories && g.categories.length ? g.categories : [g.category];
    const plats = platformsOf(g);
    if (plat.length && !plat.some((f) => (f === "PC" || f === "Console" ? cats.includes(f) : plats.includes(f)))) return false;
  }
  if (genres.size && !genresOf(g).some((x) => genres.has(x))) return false;
  return true;
}

/** Comparator for "<column>|asc|desc"; empty values always last, ties by title. */
export function comparator(sort = DEFAULT_SORT, locale = "en") {
  const [col, d] = String(sort).split("|");
  const dir = d === "asc" ? 1 : -1;
  const val = (g) => (col === "release" ? releaseKey(g) : g[col]);
  return (a, b) => {
    const av = val(a), bv = val(b);
    const aNull = av == null || av === "", bNull = bv == null || bv === "";
    if (aNull || bNull) return aNull && bNull ? String(a.title).localeCompare(String(b.title), locale) : aNull ? 1 : -1;
    let c;
    if (NUMERIC.has(col)) c = Number.parseFloat(av) - Number.parseFloat(bv);
    else if (col === "last_played" || col === "release") c = av < bv ? -1 : av > bv ? 1 : 0;
    else c = String(av).localeCompare(String(bv), locale, { sensitivity: "base", numeric: true });
    if (c === 0 && col !== "title") return String(a.title).localeCompare(String(b.title), locale);
    return c * dir;
  };
}

export function visibleGames(games, opts, sort, locale) {
  return games.filter((g) => matches(g, opts)).sort(comparator(sort, locale));
}

/** Genre → number of games, sorted by name. */
export function genreCounts(games, locale = "en") {
  const counts = new Map();
  for (const g of games) for (const x of genresOf(g)) counts.set(x, (counts.get(x) || 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], locale));
}

/** Platform filter values that occur in the library (chips of absent platforms are hidden). */
export function presentPlatforms(games) {
  const s = new Set();
  for (const g of games) for (const p of platformsOf(g)) s.add(p);
  return s;
}

/** Hours, compact: 0 h, 4.5 h, 12 h, 1.2k h (number formatting by the caller's locale). */
export function hoursParts(h) {
  const n = Number.parseFloat(h) || 0;
  if (!n) return { value: 0, digits: 0, k: false };
  if (n >= 1000) return { value: n / 1000, digits: 1, k: true };
  return n >= 10 ? { value: Math.round(n), digits: 0, k: false } : { value: n, digits: 1, k: false };
}

/** Playtime as "2w 3d" / "5h" / "<1h" (months, weeks, days, hours; two largest units). */
export function playtimeShort(h) {
  const n = Number.parseFloat(h) || 0;
  if (!n) return "";
  const t = Math.round(n * 60);
  const mo = Math.floor(t / 43200), w = Math.floor((t % 43200) / 10080), d = Math.floor((t % 10080) / 1440), hr = Math.floor((t % 1440) / 60);
  const p = [];
  if (mo) p.push(`${mo}mo`);
  if (w) p.push(`${w}w`);
  if (d) p.push(`${d}d`);
  if (hr) p.push(`${hr}h`);
  return p.slice(0, 2).join(" ") || "<1h";
}

/** Favorites are keyed by store title; a merged game counts as favorite if any of its titles was starred. */
export const isFavorite = (favs, g) => titlesOf(g).some((t) => favs.has(t));
export function toggleFavorite(favs, g) {
  const next = new Set(favs);
  if (isFavorite(favs, g)) for (const t of titlesOf(g)) next.delete(t);
  else next.add(g.title);
  return next;
}

/** The stores games-api watches: [store name, its reader in the backend (error ids)]. One column each, also when empty. */
export const FREE_STORES = [["PS Plus", "get_ps_plus"], ["Epic Games Store", "get_epic"], ["Steam", "get_steam"], ["Amazon Luna", "get_luna"]];

/** Columns of the free games: {store, items, failed}. New ones first, redeemed ones last. */
export function freeColumns(free) {
  const fresh = new Set((free?.new_items || []).map((i) => i.id)), done = new Set(free?.redeemed || []);
  const failed = new Set((free?.errors || []).map((e) => String(e.id || "").replace(/^error:/, "")));
  const cols = new Map(FREE_STORES.map(([store, reader]) => [store, { store, items: [], failed: failed.has(reader) }]));
  for (const it of free?.items || []) {
    const store = it.store || "Other";
    if (!cols.has(store)) cols.set(store, { store, items: [], failed: false });
    const redeemed = done.has(it.id);
    cols.get(store).items.push({ ...it, redeemed, isNew: fresh.has(it.id) && !redeemed });
  }
  for (const c of cols.values()) c.items.sort((a, b) => Number(a.redeemed) - Number(b.redeemed) || Number(b.isNew) - Number(a.isNew) || String(a.title).localeCompare(String(b.title)));
  return [...cols.values()];
}

/** /api/free with one game marked as redeemed or not; the same object when nothing changes. */
export function withRedeemed(free, id, on) {
  const list = free?.redeemed || [];
  if (!free || list.includes(id) === on) return free;
  return { ...free, redeemed: on ? [...list, id] : list.filter((x) => x !== id) };
}
export const newFree = (free) => (free?.new_items || []).filter((i) => !(free.redeemed || []).includes(i.id));

/** Steam wishlist part of /api/free: sales (new ones first, then biggest discount) and releases (soonest first).
 *  `on` is false when the backend has no Steam id (section hidden). */
export function wishlistOf(free) {
  const w = free?.wishlist;
  if (!w || w.skipped) return { on: false, sales: [], releases: [], error: "" };
  const byTitle = (a, b) => String(a.title).localeCompare(String(b.title));
  const sales = (w.sales || []).filter((s) => s && s.title && s.discount_pct > 0)
    .sort((a, b) => Number(!!b.new) - Number(!!a.new) || b.discount_pct - a.discount_pct || byTitle(a, b));
  const releases = (w.releases || []).filter((r) => r && r.title && r.release_date)
    .sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)) || byTitle(a, b));
  return { on: true, sales, releases, error: String(w.error || "") };
}

/** Whole days from today (local midnight) to an ISO day, negative when past. */
export function daysUntil(isoDay, now = new Date()) {
  const [y, m, d] = String(isoDay || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d) - today) / 86400000);
}
