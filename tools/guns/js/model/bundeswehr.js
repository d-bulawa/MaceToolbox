// Bundeswehr shooting exercises (disciplines/bundeswehr.json, Zentralrichtlinie A2-222/0-0-4750, Stand 2015):
// pure helpers for the Disciplines tab (rulebook "Bundeswehr") and the target library. No DOM;
// tests/bundeswehr.test.mjs.

/** Kind filter values: "" all, vor, schul, wach, wue (Wertungsübung for the Schützenschnur). */
export const isWue = (e) => Array.isArray(e.wue) && e.wue.length > 0;

export function searchText(e) {
  return [e.code, e.weapon, e.distance, e.fire, e.position, e.purpose, e.condition, ...(e.targets || []).map((x) => `Nr. ${x.nr}`)].join(" ").toLowerCase();
}

export function filterExercises(list, { kind = "", weapon = "", q = "" } = {}) {
  const s = q.trim().toLowerCase();
  return list.filter((e) => (!kind || (kind === "wue" ? isWue(e) : e.kind === kind)) && (!weapon || e.weapon === weapon) && (!s || searchText(e).includes(s)));
}

/** Exercises grouped by weapon in the order of data.weapons: [{weapon, list}] (empty groups left out). */
export function groupByWeapon(data, list) {
  return data.weapons.map((w) => ({ weapon: w, list: list.filter((e) => e.weapon === w.id) })).filter((g) => g.list.length);
}

/** Exercises that use a target type id (library type page). */
export const exercisesFor = (data, typeId) => (data?.exercises || []).filter((e) => (e.targets || []).some((x) => x.type === typeId));
