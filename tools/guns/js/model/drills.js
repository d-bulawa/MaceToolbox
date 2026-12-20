// Drills (drills/drills.json): pure helpers for filtering, the text in the current language and the sessions
// logged with a drill (session.discipline = drill name). No DOM, unit tested in tests/drills.test.mjs.

/** Gun kinds of the book → drill gun groups. */
export const DRILL_GUN = { pistol: "pistol", revolver: "pistol", rifle: "rifle", shotgun: "rifle", air: "", other: "" };

/** Text block of a drill in a language ("de" falls back to "en" field by field). */
export function drillText(d, lang) {
  const en = d.en || {};
  const de = lang === "de" ? d.de || {} : {};
  return {
    name: (lang === "de" && d.nameDe) || d.name,
    summary: de.summary || en.summary || "", target: de.target || en.target || "",
    steps: de.steps?.length ? de.steps : en.steps || [], standard: de.standard || en.standard || "", tips: de.tips?.length ? de.tips : en.tips || [],
  };
}

export function searchText(d) {
  return [d.name, d.nameDe, d.origin, d.distance, d.en?.summary, d.de?.summary, d.en?.target, d.de?.target].filter(Boolean).join(" ").toLowerCase();
}

/** Gun groups ("pistol", "rifle") of the active guns of a book. */
export function myGunGroups(book) {
  return new Set(Object.values(book?.guns || {}).filter((g) => !g.archived).map((g) => DRILL_GUN[g.kind]).filter(Boolean));
}

/**
 * filterDrills(drills, { cat, gun ("" | "pistol" | "rifle" | "mine"), fire ("" | "live" | "dry"), q }, mine) → drills
 * "mine" keeps drills for one of the gun groups in `mine` (all drills when the set is empty).
 */
export function filterDrills(drills, f = {}, mine = new Set()) {
  const q = (f.q || "").trim().toLowerCase();
  return drills.filter((d) =>
    (!f.cat || d.cat === f.cat) &&
    (!f.gun || (f.gun === "mine" ? !mine.size || d.guns.some((g) => mine.has(g)) : d.guns.includes(f.gun))) &&
    (!f.fire || (f.fire === "dry" ? !d.live || d.dry === true : d.live)) &&
    (!q || searchText(d).includes(q)));
}

/** Sessions logged with this drill (discipline equals the English or German name), newest first. */
export function drillSessions(book, d) {
  const names = new Set([d.name, d.nameDe].filter(Boolean).map((x) => x.toLowerCase()));
  return Object.values(book?.sessions || {}).filter((s) => names.has(String(s.discipline || "").trim().toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** Random start delay of the par timer in ms (2–4 s, like a shot timer). */
export const startDelay = (rnd = Math.random) => Math.round(2000 + rnd() * 2000);
