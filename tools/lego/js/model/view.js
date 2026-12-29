// What the collection page shows (pure, unit tested): filter, sort, group and the text search.
import { hasTag, usedTags, tagWords } from "./tags.js";

/** Small up to 250 pieces, big from 700. */
export const sizeOf = (s) => (!s.pieces ? "" : s.pieces <= 250 ? "small" : s.pieces < 700 ? "medium" : "big");
/** The German title of the box, also in the English interface (Dennis 2026-12-27); English only where there is none. */
export const nameIn = (s) => s.nameDe || s.name;
const fold = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");

/** Every word must be found: numbers from the start of the set number, the rest anywhere in the shown title, theme or tags. */
export function matches(s, q) {
  const text = fold(`${nameIn(s)} ${s.theme || ""} ${tagWords(s)}`);
  return fold(q).replace(/#/g, " ").split(/\s+/).filter(Boolean).every((w) => (/^\d+$/.test(w) && s.id.startsWith(w)) || text.includes(w));
}

/** f: { view: all|fav|built, tag, size, age, state: ""|"built"|"open", q } */
export function filterSets(sets, f) {
  return sets.filter((s) => (f.view !== "fav" || s.fav) && (f.view !== "built" || s.built) && (!f.tag || hasTag(s, f.tag)) && (!f.size || sizeOf(s) === f.size)
    && (!f.age || (s.age > 0 && s.age <= Number(f.age))) && (!f.state || (f.state === "built") === s.built) && (!f.q || matches(s, f.q)));
}

export function sortSets(sets, by, lang) {
  const name = (a, b) => nameIn(a).localeCompare(nameIn(b), lang) || a.id.localeCompare(b.id);
  const cmp = {
    added: (a, b) => b.added - a.added || name(a, b), name, number: (a, b) => Number(a.id) - Number(b.id),
    big: (a, b) => b.pieces - a.pieces || name(a, b), small: (a, b) => a.pieces - b.pieces || name(a, b), year: (a, b) => b.year - a.year || name(a, b),
  }[by] || name;
  return [...sets].sort(cmp);
}

/** → [{ key, sets }] in display order; one group with key "" when not grouped. By tag a set stands in the group of each of its tags; only: just this tag. */
export function groupSets(sets, by, only = "") {
  if (!by || by === "none") return sets.length ? [{ key: "", sets }] : [];
  if (by === "tag") return usedTags(sets).filter((id) => !only || id === only).map((key) => ({ key, sets: sets.filter((s) => hasTag(s, key)) }));
  const keyOf = { size: (s) => sizeOf(s) || "unknown", age: (s) => String(s.age || 0), year: (s) => String(s.year || 0) }[by];
  const map = new Map();
  for (const s of sets) { const k = keyOf(s); if (!map.has(k)) map.set(k, []); map.get(k).push(s); }
  const order = by === "size" ? ["small", "medium", "big", "unknown"] : [...map.keys()].sort((a, b) => (by === "year" ? b - a : a - b));
  return order.filter((k) => map.has(k)).map((key) => ({ key, sets: map.get(key) }));
}
