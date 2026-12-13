// Offline sync (pure, unit tested). The device keeps the whole kit (IndexedDB) and a list of the entries it
// changed since the last sync (pending). On sync it fetches the server's kit and merges entry by entry:
//   - entries the device did not change: the server's state wins (also deletions);
//   - entries only the device changed: the device's state wins;
//   - entries both changed since the last sync: the newer updatedAt wins ("last change wins") and the other
//     version is reported as a conflict, so the user can see and restore it. Checklists merge their ticks per
//     position by the time of the tap, so ticking on the phone and on the PC never conflicts.
// base.stamps holds the updatedAt of every entry as the server had it at the last sync.

import { SECTIONS } from "../model/kit.js";

/** { items: { id: updatedAt }, … } of a kit. */
export function stampsOf(kit) {
  const out = {};
  for (const sec of SECTIONS) out[sec] = Object.fromEntries(Object.entries(kit[sec] || {}).map(([id, x]) => [id, Number(x?.updatedAt) || 0]));
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutChecks = (c) => { const { checks, updatedAt, ...rest } = c; return rest; };

/** Merge two versions of one checklist: fields from the newer one, ticks per position by their own time. */
export function mergeChecklist(a, b) {
  if (a.deleted || b.deleted) return (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
  const newer = (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
  const checks = { ...(a.checks || {}) };
  for (const [k, v] of Object.entries(b.checks || {})) if (!checks[k] || (v.at || 0) > (checks[k].at || 0)) checks[k] = v;
  return { ...newer, checks, updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0) };
}

/**
 * local: kit on the device, remote: kit on the server, base: { stamps } from the last sync,
 * pending: { section: [ids] } changed on the device since then.
 * → { kit, conflicts: [{ section, id, kept: "device"|"server", other }], push: bool (device changes to upload) }
 */
export function mergeKit(local, remote, base = {}, pending = {}) {
  const kit = { schema: 1, files: { ...(remote.files || {}), ...(local.files || {}) } };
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
      if (sec === "checklists") {
        const m = mergeChecklist(l, r);
        out[id] = m;
        const differ = l.deleted || r.deleted ? !!l.deleted !== !!r.deleted : !same(withoutChecks(l), withoutChecks(r));
        const deviceWins = (l.updatedAt || 0) >= (r.updatedAt || 0);
        if (differ) conflicts.push({ section: sec, id, kept: deviceWins ? "device" : "server", other: deviceWins ? r : l });
        continue;
      }
      if (same(l, r)) { out[id] = l; continue; }
      const deviceWins = (l.updatedAt || 0) >= (r.updatedAt || 0);
      out[id] = deviceWins ? l : r;
      conflicts.push({ section: sec, id, kept: deviceWins ? "device" : "server", other: deviceWins ? r : l });
    }
    kit[sec] = out;
  }
  return { kit, conflicts, push };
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
