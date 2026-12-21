// Target library: pure helpers for browsing the target types (targets/*.json) — BDS code, family, scoring kind,
// key sizes and the disciplines that use a type (disciplines/bds.json). No DOM; tests/target-library.test.mjs.
import { ringsOf } from "./target.js";

/** "Z 9" for a BDS type (from the name, or from the `bds` note of an ISSF type that Teil Z also uses), else "". */
export function bdsCode(type) {
  const m = /^BDS Z ?(\d+)/.exec(type.name || "") || /as Z ?(\d+)/.exec(type.bds || "");
  return m ? `Z ${m[1]}` : "";
}
export const family = (type) => type.family || (type.id.startsWith("issf-") ? "issf" : "bds");
/** Rulebook families of the library filter, in display order. */
export const FAMILIES = [["bds", "BDS"], ["issf", "ISSF"], ["ipsc", "IPSC"], ["uspsa", "USPSA"], ["idpa", "IDPA"], ["bw", "Bundeswehr"], ["service", "Service"]];
const famNum = (type) => { const f = family(type); return f === "issf" ? 0 : FAMILIES.findIndex(([k]) => k === f); };
/** rings (with tenths) | whole (rings, no tenths) | zones (values per zone) | hit (hit or miss: plate, western); reference faces: zones | hit */
export function scoringKind(type) {
  if (type.ref) return (type.scoring || []).length > 1 ? "zones" : "hit";
  if (type.tenths !== false) return "rings";
  const values = new Set((type.rings || []).map((r) => r.value));
  if (values.size >= 5) return "whole";                 // whole rings without tenths (Bundeswehr ring targets)
  return values.size <= 1 ? "hit" : "zones";
}
/** Number part of the first distance for sorting ("25 m / 50 m" → 25; none → 999). */
export const distanceNum = (type) => { const m = /(\d+)\s*m/.exec(type.distance || ""); return m ? Number(m[1]) : 999; };
const codeNum = (type) => { const c = bdsCode(type); return c ? Number(c.slice(2)) : 99; };

/** Types sorted for the library: BDS by code with ISSF by distance, then the other families in FAMILIES order. */
export function sortTypes(types) {
  return [...types].sort((a, b) => famNum(a) - famNum(b) || codeNum(a) - codeNum(b) || distanceNum(a) - distanceNum(b) || a.name.localeCompare(b.name));
}

export function filterTypes(types, { fam = "", dist = "", q = "" } = {}) {
  const s = q.trim().toLowerCase();
  return types.filter((x) => (!fam || family(x) === fam) && (!dist || distanceKey(x) === dist) &&
    (!s || [x.name, x.distance, bdsCode(x), x.id].join(" ").toLowerCase().includes(s)));
}
/** Distance bucket for the filter: "10", "25", "50", "100", "300", "other". */
export function distanceKey(type) {
  const n = distanceNum(type);
  return [10, 25, 50, 100, 300].includes(n) ? String(n) : n < 999 ? (n < 25 ? "10" : n < 50 ? "25" : n < 100 ? "50" : n < 300 ? "100" : "300") : "other";
}

/** Key sizes in mm: outer ring, 10 ring (best zone), black, inner ten, sheet. */
export function sizes(type) {
  const rings = type.rings?.length ? ringsOf(type) : [];
  return {
    count: rings.length,
    outer: rings.length ? rings[rings.length - 1].r * 2 : null,
    best: rings.length ? rings[0].r * 2 : null,
    bestValue: rings.length ? rings[0].value : null,
    black: type.black?.d || null,
    innerTen: type.innerTen || null,
    sheet: type.sheet ? { w: type.sheet.w, h: type.sheet.h } : null,
  };
}

/** Disciplines of bds.json that name this type, as [{code, cls, discipline, d}] sorted by code. */
export function disciplinesFor(data, typeId) {
  if (!data) return [];
  return data.disciplines.filter((d) => (d.targets || []).some((z) => z.type === typeId))
    .sort((a, b) => String(a.code).localeCompare(String(b.code), "de", { numeric: true }));
}

/** Evaluated targets of the book with this type. */
export const targetsOfType = (book, typeId) => Object.values(book?.targets || {}).filter((x) => x.typeId === typeId);
