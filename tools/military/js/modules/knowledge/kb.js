// The knowledge index of the page: one per app (app.kb). Keeps the search index (search/engine.js) in step with
// the documents of the kit: texts come from the device cache (app.texts) or, once, from the server, and stay on
// the device so search works offline. Subscribers hear about progress and errors.
import { live } from "../../model/kit.js";
import { createIndex } from "../../search/engine.js";
import { sections } from "../../search/text.js";

export function kb(app) {
  if (app.kb) return app.kb;
  const ix = createIndex();
  const subs = new Set();
  const loaded = new Map(); // docId → textId in the index
  const st = { building: false, done: 0, total: 0, errors: new Map() };
  const emit = () => subs.forEach((fn) => fn(st));
  let run = null, again = false;

  async function textOf(doc) {
    let v = await app.texts.get(doc.textId).catch(() => null);
    if (!v) {
      v = JSON.parse(await app.transport.fileText(doc.textId));
      await app.texts.put(doc.textId, v).catch(() => {});
    }
    return v;
  }

  async function syncIndex() {
    const docs = live(app.kit.docs || {}).filter((d) => d.textId);
    const want = new Map(docs.map((d) => [d.id, d]));
    for (const id of [...loaded.keys()]) if (!want.has(id) || loaded.get(id) !== want.get(id).textId) { ix.remove(id); loaded.delete(id); }
    for (const id of [...st.errors.keys()]) if (!want.has(id)) st.errors.delete(id);
    const todo = docs.filter((d) => !loaded.has(d.id));
    if (!todo.length) { st.building = false; emit(); return; }
    Object.assign(st, { building: true, done: 0, total: todo.length });
    emit();
    for (const d of todo) {
      try {
        const v = await textOf(d);
        ix.add(d.id, sections(v.pages || []), { lang: d.lang, tags: d.tags });
        loaded.set(d.id, d.textId);
        st.errors.delete(d.id);
      } catch (err) {
        st.errors.set(d.id, err?.code === "offline" ? "offline" : "error");
      }
      st.done++;
      emit();
    }
    st.building = false;
    emit();
  }

  /** Bring the index in step with the kit (runs once at a time; a call during a run runs again after it). */
  function refresh() {
    if (run) { again = true; return run; }
    run = (async () => {
      do { again = false; await syncIndex(); } while (again);
      run = null;
    })();
    return run;
  }

  /** A document just added on this device: index it at once from its pages. */
  function addNow(doc, pages) {
    ix.add(doc.id, sections(pages), { lang: doc.lang, tags: doc.tags });
    loaded.set(doc.id, doc.textId);
    emit();
  }

  // tags live in the index for the filter: re-add a document when its tags change
  let lastTags = "";
  app.repo.subscribe(() => {
    const tags = JSON.stringify(live(app.kit.docs || {}).map((d) => [d.id, d.tags]));
    if (tags !== lastTags) { lastTags = tags; for (const d of live(app.kit.docs || {})) if (loaded.has(d.id)) loaded.set(d.id, `${d.textId}#`); }
    refresh();
  });
  app.kb = {
    ix, st, refresh, addNow, textOf,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  refresh();
  return app.kb;
}
