// The collection (pure, unit tested): { schema: 1, sets: { "60419": Set } }, keyed by LEGO's set number.
// Set { id, name, nameDe, year, pieces, age, theme, tags: [ids or own words], img, books: [booklets in their order], fav, built, added, updatedAt };
// a booklet is LEGO's id ("6492957") or a file of a grown-up ("f…"; the file itself stays on the device that has it);
// removed sets stay as tombstones { id, deleted: true, updatedAt } so other devices learn of it.
import { TAGS, autoTags, cleanTags } from "./tags.js";

export const SECTIONS = ["sets"];
export const emptyMap = () => ({ schema: 1, sets: {} });

const text = (v, n = 120) => (typeof v === "string" ? v.slice(0, n) : "");
const int = (v) => Math.max(0, Math.round(Number(v) || 0));

export const isLego = (b) => /^\d{5,9}$/.test(b);
export const isOwn = (b) => /^f[a-z0-9]{3,20}$/.test(b);
export const hasLego = (set) => set.books.some(isLego);
/** Key of a booklet that used to be stored by its number (Lego < 0.5.0). */
export const oldKey = (set, no) => set.books[no - 1] || `fold${no}`;
/** Booklets of a set as this device shows them: own files only where they are (has), files the list does not know at the end. */
export const bookList = (set, files = []) => [...set.books.filter((b) => isLego(b) || files.includes(b)), ...files.filter((f) => isOwn(f) && !set.books.includes(f)).sort()];
/** A new order of the shown booklets; those only other devices show stay in the list, at the end. */
export const reorder = (set, shown) => [...shown, ...set.books.filter((b) => !shown.includes(b))];

export function normSet(s) {
  const id = String(s?.id || "");
  if (!/^\d{3,7}$/.test(id)) return null;
  const updatedAt = Number(s.updatedAt) || 0;
  if (s.deleted) return { id, deleted: true, updatedAt };
  const out = {
    id, name: text(s.name) || `LEGO ${id}`, nameDe: text(s.nameDe), year: int(s.year), pieces: int(s.pieces), age: int(s.age), theme: text(s.theme),
    img: /^https:\/\/([a-z0-9-]+\.)*(lego|rebrickable)\.com\//.test(s.img || "") ? s.img.slice(0, 400) : "",
    books: (Array.isArray(s.books) ? s.books : []).map(String).filter((b, i, all) => (isLego(b) || isOwn(b)) && all.indexOf(b) === i).slice(0, 60),
    fav: !!s.fav, built: !!s.built, added: Number(s.added) || 0, updatedAt,
  };
  // sets saved before the tags (Lego < 0.4.0) held one category: it stays, the other tags come from the words
  out.tags = Array.isArray(s.tags) ? cleanTags(s.tags) : cleanTags([...(TAGS.some((x) => x.id === s.cat) ? [s.cat] : []), ...autoTags(out)]);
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
  if (!hasLego(set) && found.books?.length) patch.books = [...found.books, ...set.books];
  if (!Object.keys(patch).length) return null;
  const next = { ...set, ...patch };
  if (!set.tags.length) delete next.tags;   // found again with the new words
  return normSet(next);
}
