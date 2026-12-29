// The device copy (offline) in IndexedDB "mace-lego": store "state" holds one record { kit, base: { version, stamps },
// pending, conflicts, lastSync }, store "pdf" the booklets a grown-up put on this device (key "60419/6492957" or "60419/f…" → Blob)
// and the previews of them ("thumb:60419/f…").
// Works without a connection. The memory variant is used by ?mock=1 (leaves nothing behind) and by the unit tests.

export function memoryLocal(initial = null) {
  let state = initial ? structuredClone(initial) : null;
  const pdfs = new Map();
  return {
    kind: "memory", async load() { return state ? structuredClone(state) : null; }, async save(s) { state = structuredClone(s); }, async clear() { state = null; pdfs.clear(); },
    async getPdf(key) { return pdfs.get(key) || null; }, async putPdf(key, blob) { pdfs.set(key, blob); }, async dropPdf(key) { pdfs.delete(key); }, async pdfKeys() { return [...pdfs.keys()]; },
  };
}

export function indexedLocal(name = "mace-lego") {
  let dbp = null;
  const db = () => (dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore("state"); req.result.createObjectStore("pdf"); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const run = async (store, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(store, mode);
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(r?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    kind: "indexeddb",
    async load() { return (await run("state", "readonly", (s) => s.get("main"))) ?? null; },
    async save(state) { await run("state", "readwrite", (s) => s.put(structuredClone(state), "main")); },
    async clear() { await run("state", "readwrite", (s) => s.delete("main")); await run("pdf", "readwrite", (s) => s.clear()); },
    async getPdf(key) { return (await run("pdf", "readonly", (s) => s.get(key))) ?? null; },
    async putPdf(key, blob) { await run("pdf", "readwrite", (s) => s.put(blob, key)); },
    async dropPdf(key) { await run("pdf", "readwrite", (s) => s.delete(key)); },
    async pdfKeys() { return (await run("pdf", "readonly", (s) => s.getAllKeys())) || []; },
  };
}

/** IndexedDB when the browser has it, else memory (private windows of some browsers). */
export function deviceLocal() {
  try { if (typeof indexedDB !== "undefined" && indexedDB) return indexedLocal(); } catch { /* blocked */ }
  return memoryLocal();
}
