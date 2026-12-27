// Offline sync (pure, unit tested; same scheme as Mace Military). The device keeps the whole collection (IndexedDB) and a list of the entries it
// changed since the last sync (pending). On sync it fetches the server's map and merges entry by entry:
//   - entries the device did not change: the server's state wins (also deletions);
//   - entries only the device changed: the device's state wins;
//   - entries both changed since the last sync: the newer updatedAt wins ("last change wins") and the other
//     version is reported as a conflict, so the user can see and restore it.
// base.stamps holds the updatedAt of every entry as the server had it at the last sync.

import { SECTIONS } from "../model/book.js";

/** { sets: { id: updatedAt }, … } of a map. */
export function stampsOf(map) {
  const out = {};
  for (const sec of SECTIONS) out[sec] = Object.fromEntries(Object.entries(map[sec] || {}).map(([id, x]) => [id, Number(x?.updatedAt) || 0]));
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * local: map on the device, remote: map on the server, base: { stamps } from the last sync,
 * pending: { section: [ids] } changed on the device since then.
 * → { map, conflicts: [{ section, id, kept: "device"|"server", other }], push: bool (device changes to upload) }
 */
export function mergeMap(local, remote, base = {}, pending = {}) {
  const map = { schema: 1 };
  const conflicts = [];
  let push = false;
  for (const sec of SECTIONS) {
    const L = local[sec] || {}, R = remote[sec] || {}, stamps = base.stamps?.[sec] || {};
    const mine = new Set(pending[sec] || []);
    const out = {};
    for (const id of new Set([...Object.keys(L), ...Object.keys(R)])) {
      const l = L[id], r = R[id];
      if (!mine.has(id) || !l) { if (r) out[id] = r; continue; }
      push = true;
      const serverMoved = r && (r.updatedAt || 0) !== (stamps[id] ?? -1);
      if (!r || !serverMoved) { out[id] = l; continue; }
      if (same(l, r)) { out[id] = l; continue; }
      const deviceWins = (l.updatedAt || 0) >= (r.updatedAt || 0);
      out[id] = deviceWins ? l : r;
      conflicts.push({ section: sec, id, kept: deviceWins ? "device" : "server", other: deviceWins ? r : l });
    }
    map[sec] = out;
  }
  return { map, conflicts, push };
}

/** Entries of next that differ from prev: { section: [ids] }. */
export function changedIds(prev, next) {
  const out = {};
  for (const sec of SECTIONS) {
    const ids = [];
    for (const id of new Set([...Object.keys(prev[sec] || {}), ...Object.keys(next[sec] || {})])) if (!same(prev[sec]?.[id], next[sec]?.[id])) ids.push(id);
    if (ids.length) out[sec] = ids;
  }
  return out;
}

/** Union of two pending maps. */
export function addPending(a = {}, b = {}) {
  const out = { ...a };
  for (const [sec, ids] of Object.entries(b)) out[sec] = [...new Set([...(out[sec] || []), ...ids])];
  return out;
}
export const pendingCount = (p = {}) => Object.values(p).reduce((s, ids) => s + ids.length, 0);
