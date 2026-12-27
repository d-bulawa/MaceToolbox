// The collection (pure, unit tested): { schema: 1, sets: { "60419": Set } }, keyed by LEGO's set number.
// Set { id, name, nameDe, year, pieces, age, theme, cat, img, books: [booklet ids], fav, built, added, updatedAt };
// removed sets stay as tombstones { id, deleted: true, updatedAt } so other devices learn of it.
import { CATS, categoryOf } from "./categories.js";

export const SECTIONS = ["sets"];
export const emptyMap = () => ({ schema: 1, sets: {} });

const text = (v, n = 120) => (typeof v === "string" ? v.slice(0, n) : "");
const int = (v) => Math.max(0, Math.round(Number(v) || 0));

export function normSet(s) {
  const id = String(s?.id || "");
  if (!/^\d{3,7}$/.test(id)) return null;
  const updatedAt = Number(s.updatedAt) || 0;
  if (s.deleted) return { id, deleted: true, updatedAt };
  const out = {
    id, name: text(s.name) || `LEGO ${id}`, nameDe: text(s.nameDe), year: int(s.year), pieces: int(s.pieces), age: int(s.age), theme: text(s.theme),
    img: /^https:\/\/([a-z0-9-]+\.)*(lego|rebrickable)\.com\//.test(s.img || "") ? s.img.slice(0, 400) : "",
    books: (Array.isArray(s.books) ? s.books : []).map(String).filter((b) => /^\d{5,9}$/.test(b)).slice(0, 40),
    fav: !!s.fav, built: !!s.built, added: Number(s.added) || 0, updatedAt,
  };
  out.cat = CATS.some((c) => c.id === s.cat) ? s.cat : categoryOf(out);
  return out;
}

export function normalizeMap(map) {
  const out = emptyMap();
  for (const s of Object.values(map?.sets || {})) { const n = normSet(s); if (n) out.sets[n.id] = n; }
  return out;
}

export const setsOf = (map) => Object.values(map.sets).filter((s) => !s.deleted);

/** What a set found on the server adds to the stored one (booklets, German name, age …); null when nothing is new. */
export function enrich(set, found) {
  const patch = {};
  for (const k of ["nameDe", "year", "pieces", "age", "theme", "img"]) if (!set[k] && found[k]) patch[k] = found[k];
  if (/^LEGO \d+$/.test(set.name) && found.name && found.name !== set.name) patch.name = found.name;
  if (!set.books.length && found.books?.length) patch.books = found.books;
  if (!Object.keys(patch).length) return null;
  const next = { ...set, ...patch };
  if (set.cat === "other") next.cat = categoryOf(next);
  return normSet(next);
}
