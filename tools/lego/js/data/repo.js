// The repository: the Lego collection as the page sees it (same scheme as Mace Military). Device first: it opens with the copy on the device (IndexedDB)
// at once, every change is saved there immediately and marked pending, then synced with the server in the
// background (and again when the connection comes back). Unit tested with the memory store and the mock server.
//
//   const repo = createRepo({ local, transport, defaults });
//   await repo.open();                   // device copy, then a first sync
//   repo.map                             // current map
//   await repo.change((map) => newMap, "Set changed")   // fn returns the new map; changed entries get updatedAt
//   await repo.remove("sets", [id], "Set removed")       // tombstones; repo.restore(entries) puts them back (Undo)
//   repo.subscribe((state) => …)         // { map, sync: idle|syncing|offline|auth|error|unconfigured, pending, conflicts, lastSync, error }

import { emptyMap, normalizeMap, SECTIONS } from "../model/book.js";
import { mergeMap, stampsOf, changedIds, addPending, pendingCount } from "./sync.js";
import { TransportError } from "./errors.js";

export function createRepo({ local, transport, defaults = {}, clock = () => Date.now() }) {
  let st = { kit: emptyMap(), base: { version: null, stamps: {} }, pending: {}, conflicts: [], lastSync: 0, changes: [] };
  let sync = "idle", error = "", syncing = null, again = false, lastStamp = 0, during = {};
  const subs = new Set();
  const emit = () => { const s = state(); subs.forEach((fn) => fn(s)); };
  const state = () => ({ map: st.kit, sync, error, pending: pendingCount(st.pending), conflicts: st.conflicts, lastSync: st.lastSync, version: st.base.version });
  const stamp = () => { const t = Math.max(clock(), lastStamp + 1); lastStamp = t; return t; };
  const persist = () => local.save(st);

  async function apply(next, summary) {
    next = normalizeMap(next);
    const ids = changedIds(st.kit, next);
    if (!Object.keys(ids).length) return;
    const t = stamp();
    for (const [sec, list] of Object.entries(ids)) for (const id of list) if (next[sec][id]) next[sec][id] = { ...next[sec][id], updatedAt: t };
    if (syncing) during = addPending(during, ids);
    st = { ...st, kit: next, pending: addPending(st.pending, ids), changes: summary ? [...st.changes, summary].slice(-50) : st.changes };
    await persist();
    emit();
    repo.sync();
  }

  const repo = {
    get map() { return st.kit; },
    get state() { return state(); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },

    async open() {
      const saved = await local.load();
      if (saved?.kit) st = { ...st, ...saved, kit: normalizeMap(saved.kit), conflicts: saved.conflicts || [], changes: saved.changes || [] };
      emit();
      await repo.sync();
      // a collection that never held a set gets the starting ones (once: removed sets stay as tombstones; with a
      // server only right after a successful sync, so a new device cannot add them a second time)
      if (!Object.keys(st.kit.sets).length && defaults.seed && (sync === "idle" || sync === "unconfigured")) await apply(defaults.seed(structuredClone(st.kit)), "First sets added");
    },

    change(fn, summary) { return apply(fn(structuredClone(st.kit)), summary); },

    /** Delete entries (tombstones); returns the removed entries for Undo. */
    async remove(section, ids, summary) {
      const before = ids.map((id) => st.kit[section][id]).filter((x) => x && !x.deleted).map((x) => structuredClone(x));
      await repo.change((k) => { for (const x of before) k[section][x.id] = { id: x.id, deleted: true }; return k; }, summary);
      return before.map((x) => [section, x]);
    },
    /** Put removed entries back: [[section, entry]]. */
    restore(entries, summary) { return repo.change((k) => { for (const [sec, x] of entries) k[sec][x.id] = x; return k; }, summary); },

    dismissConflict(i) { st = { ...st, conflicts: st.conflicts.filter((_, k) => k !== i) }; persist(); emit(); },
    /** Restore the version that lost a conflict (it becomes a new change). */
    async keepOther(i) {
      const c = st.conflicts[i];
      if (!c) return;
      st = { ...st, conflicts: st.conflicts.filter((_, k) => k !== i) };
      await repo.change((k) => { k[c.section][c.id] = { ...c.other }; return k; }, "Conflict resolved");
    },

    /** Sync now (runs once at a time; a call during a run schedules one more and resolves after it). */
    sync() {
      if (syncing) { again = true; return (async () => { while (syncing) await syncing; })(); }
      syncing = (async () => {
        sync = "syncing"; during = {}; emit();
        try {
          for (let attempt = 0; attempt < 4; attempt++) {
            const { map: raw, version } = await transport.load();
            const remote = normalizeMap(raw);
            const sentPending = st.pending;
            const m = mergeMap(st.kit, remote, st.base, sentPending);
            let v = version;
            if (m.push) {
              const n = pendingCount(sentPending);
              const changes = [{ summary: `${n} change${n === 1 ? "" : "s"} from a device${st.changes.length ? ": " + st.changes.slice(-3).join(", ") : ""}` }];
              try { v = await transport.save(m.map, version, changes); }
              catch (err) { if (err instanceof TransportError && err.code === "conflict") continue; throw err; }
            }
            // changes made on the page while this sync ran stay pending (and win over the merged state)
            const keep = {};
            for (const [sec, ids] of Object.entries(st.pending)) { const sent = new Set(sentPending[sec] || []); const left = ids.filter((id) => !sent.has(id) || (during[sec] || []).includes(id)); if (left.length) keep[sec] = left; }
            const kit = Object.keys(keep).length ? overlay(m.map, st.kit, keep) : m.map;
            st = { ...st, kit, base: { version: v, stamps: stampsOf(m.map) }, pending: keep, conflicts: [...st.conflicts, ...m.conflicts].slice(-20), lastSync: clock(), changes: Object.keys(keep).length ? st.changes : [] };
            await persist();
            sync = "idle"; error = "";
            return;
          }
          throw new TransportError("error", "The data was changed elsewhere several times");
        } catch (err) {
          sync = err instanceof TransportError && ["offline", "auth", "unconfigured", "insecure"].includes(err.code) ? (err.code === "insecure" ? "error" : err.code) : "error";
          error = err?.message || String(err);
        } finally {
          syncing = null; emit();
          if (again) { again = false; if (sync === "idle") repo.sync(); }
        }
      })();
      return syncing;
    },
  };
  return repo;
}

/** base with the entries listed in ids taken from top. */
function overlay(base, top, ids) {
  const out = { ...base };
  for (const sec of SECTIONS) {
    if (!ids[sec]) continue;
    out[sec] = { ...base[sec] };
    for (const id of ids[sec]) { if (top[sec][id]) out[sec][id] = top[sec][id]; else delete out[sec][id]; }
  }
  return out;
}
