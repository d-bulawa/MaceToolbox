// Who an account or asset belongs to (pure, tested): a list of names, several for something shared. This says nothing
// about access rights (role, shares). No names are built in: they come from config.json ("people"), from what was
// entered so far and from the signed-in person.
export const cleanOwners = (list) => [...new Set((Array.isArray(list) ? list : []).map((n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 40)).filter(Boolean))].slice(0, 10);

/** Every name to choose from, sorted. docs, vaults: the store's documents; extra: more names. */
export function knownOwners(docs, vaults, extra = []) {
  const all = [...Object.values(docs || {}).flatMap((d) => d.owners || []), ...Object.values(vaults || {}).flatMap((v) => Object.values(v.assets || {}).flatMap((a) => a.owners || [])), ...extra];
  return [...new Set(all.map((n) => cleanOwners([n])[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
