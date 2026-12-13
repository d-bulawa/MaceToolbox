// The device copy of the kit (offline): one record in IndexedDB ("mace-military", store "state") holding
// { kit, base: { version, stamps }, pending, conflicts, lastSync }. Works without a connection and without
// HTTPS. The memory variant is used by ?mock=1 (the demo leaves nothing behind) and by the unit tests.
// Personal data never comes here because the kit never holds any (see model/kit.js).

export function memoryLocal(initial = null) {
  let state = initial ? structuredClone(initial) : null;
  return { kind: "memory", async load() { return state ? structuredClone(state) : null; }, async save(s) { state = structuredClone(s); }, async clear() { state = null; } };
}

export function indexedLocal(name = "mace-military") {
  let dbp = null;
  const db = () => (dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("state");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const run = async (mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction("state", mode);
      const r = fn(tx.objectStore("state"));
      tx.oncomplete = () => resolve(r?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    kind: "indexeddb",
    async load() { return (await run("readonly", (s) => s.get("main"))) ?? null; },
    async save(state) { await run("readwrite", (s) => s.put(structuredClone(state), "main")); },
    async clear() { await run("readwrite", (s) => s.delete("main")); },
  };
}

/** IndexedDB when the browser has it, else memory (private windows of some browsers). */
export function deviceLocal() {
  try { if (typeof indexedDB !== "undefined" && indexedDB) return indexedLocal(); } catch { /* blocked */ }
  return memoryLocal();
}
