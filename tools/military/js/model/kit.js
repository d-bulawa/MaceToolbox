// The kit: everything Mace Military stores (pure, unit tested). One document with maps of entries; every
// entry carries id and updatedAt (ms, set by the repository when it changes) for the offline sync. Deleting
// leaves a tombstone { id, deleted: true, updatedAt } so other devices learn about it.
//
//   items[i_…]      { id, name, category, qty, condition, weight (g per piece, 0 = unknown), origin (issued|private),
//                     deadlines: [{ id, label, due (YYYY-MM-DD) }], notes, photo (file id | ""), placeId, tags[],
//                     banKey ("" = added by hand; key of the BAN row it came from) }
//   places[pl_…]    { id, name, kind (PLACE_KINDS), parentId ("" = top level), storageRef: { kind, id, name } | null }
//                     storageRef kind "home-pin" = a Mace Home storage pin (shown as a link only when set)
//   templates[tpl_…]{ id, name, note, positions: [{ id, name, category, qty, required, match[] , itemIds[] }] }
//   checklists[c_…] { id, templateId, title, date, note, positions: [{ id, name, category, qty, required, itemIds[], extra? }],
//                     checks: { [positionId]: { on, at } } }   (checks merge per position, see data/sync.js)
//   docs[d_…]       { id, title, kind (pdf|text|md), name (file name), size, fileId (the document), textId (its text as
//                     JSON { v, pages[] }), pages, sections, emptyPages (scanned pages without text), lang (de|en|""),
//                     category ("" or a free name, used to group the library), tags[], noClassified: true (the mandatory confirmation), markings[] (codes the user released),
//                     addedAt }   knowledge base (stage 2), text searched in the browser (search/engine.js)
//   files{}         uploaded photos (content hash ids), like the other collections
//
// Never in here: name, rank, personnel number, address, unit or any other personal data from the BAN.

export const SECTIONS = ["items", "places", "templates", "checklists", "docs"];
export const DOC_KINDS = ["pdf", "text", "md"];
export const CONDITIONS = [["new", "New"], ["good", "Good"], ["worn", "Worn"], ["defective", "Defective"]];
export const ORIGINS = [["issued", "Issued"], ["private", "Private"]];
export const PLACE_KINDS = [["room", "Room"], ["cabinet", "Cabinet"], ["shelf", "Shelf"], ["box", "Box"], ["backpack", "Backpack"], ["bag", "Bag"], ["vehicle", "Vehicle"], ["other", "Other"]];

export const emptyKit = () => ({ schema: 1, items: {}, places: {}, templates: {}, checklists: {}, docs: {}, files: {} });

const str = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const int = (v, d = 0, min = 0, max = 1e6) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const has = (list, v) => list.some(([k]) => k === v);

/** Only entries that are not deleted. */
export const live = (map) => Object.values(map || {}).filter((x) => x && !x.deleted);

export function normalizeItem(x) {
  return {
    id: String(x.id), name: str(x.name) || "?", category: str(x.category, 40) || "other",
    qty: int(x.qty, 1, 0, 99999), condition: has(CONDITIONS, x.condition) ? x.condition : "good",
    weight: int(x.weight, 0, 0, 1e6), origin: x.origin === "issued" ? "issued" : "private",
    deadlines: (Array.isArray(x.deadlines) ? x.deadlines : []).filter((d) => d && isDate(d.due)).map((d, i) => ({ id: String(d.id || `d${i + 1}`), label: str(d.label, 80), due: d.due })),
    notes: str(x.notes, 2000), photo: /^[a-f0-9]{32}$|^m\d+$/.test(String(x.photo || "")) ? x.photo : "",
    placeId: str(x.placeId, 60), tags: (Array.isArray(x.tags) ? x.tags : []).map((s) => str(s, 40).toLowerCase()).filter(Boolean).slice(0, 20),
    banKey: str(x.banKey, 200), updatedAt: Number(x.updatedAt) || 0,
  };
}

export function normalizePlace(x) {
  const ref = x.storageRef && typeof x.storageRef === "object" && x.storageRef.id ? { kind: str(x.storageRef.kind, 20) || "home-pin", id: str(x.storageRef.id, 80), name: str(x.storageRef.name, 120) } : null;
  return { id: String(x.id), name: str(x.name, 120) || "?", kind: has(PLACE_KINDS, x.kind) ? x.kind : "other", parentId: str(x.parentId, 60), storageRef: ref, updatedAt: Number(x.updatedAt) || 0 };
}

export function normalizePosition(p, i = 0) {
  return {
    id: String(p.id || `p${i + 1}`), name: str(p.name, 120) || "?", category: str(p.category, 40) || "other",
    qty: int(p.qty, 1, 1, 999), required: p.required !== false,
    match: (Array.isArray(p.match) ? p.match : []).map((s) => str(s, 40).toLowerCase()).filter(Boolean),
    itemIds: (Array.isArray(p.itemIds) ? p.itemIds : []).map(String),
    ...(p.extra ? { extra: true } : {}),
  };
}

export function normalizeTemplate(x) {
  return { id: String(x.id), name: str(x.name, 120) || "?", note: str(x.note, 500), positions: (x.positions || []).map(normalizePosition), updatedAt: Number(x.updatedAt) || 0 };
}

export function normalizeChecklist(x) {
  const checks = {};
  for (const [k, v] of Object.entries(x.checks || {})) if (v && typeof v === "object") checks[k] = { on: !!v.on, at: Number(v.at) || 0 };
  return {
    id: String(x.id), templateId: str(x.templateId, 60), title: str(x.title, 120) || "?", date: isDate(x.date) ? x.date : "",
    note: str(x.note, 2000), positions: (x.positions || []).map(normalizePosition), checks, updatedAt: Number(x.updatedAt) || 0,
  };
}

const FILE_ID = /^[a-f0-9]{32}$|^m[a-z0-9-]+$/;
export function normalizeDoc(x) {
  return {
    id: String(x.id), title: str(x.title, 200) || str(x.name, 200) || "?", kind: DOC_KINDS.includes(x.kind) ? x.kind : "pdf",
    name: str(x.name, 200), size: int(x.size, 0, 0, 2e9), fileId: FILE_ID.test(String(x.fileId || "")) ? x.fileId : "",
    textId: FILE_ID.test(String(x.textId || "")) ? x.textId : "", pages: int(x.pages, 0, 0, 100000), sections: int(x.sections, 0, 0, 1e6),
    emptyPages: int(x.emptyPages, 0, 0, 100000), lang: ["de", "en"].includes(x.lang) ? x.lang : "",
    category: str(x.category, 60),
    tags: (Array.isArray(x.tags) ? x.tags : []).map((t) => str(t, 40).toLowerCase()).filter(Boolean).slice(0, 20),
    noClassified: x.noClassified === true, markings: (Array.isArray(x.markings) ? x.markings : []).map((m) => str(m, 40)).slice(0, 20),
    addedAt: Number(x.addedAt) || 0, updatedAt: Number(x.updatedAt) || 0,
  };
}

const NORM = { items: normalizeItem, places: normalizePlace, templates: normalizeTemplate, checklists: normalizeChecklist, docs: normalizeDoc };

/** Clean a kit from the server or the device; tombstones stay as they are. */
export function normalizeKit(k) {
  const out = emptyKit();
  for (const sec of SECTIONS) {
    for (const [id, x] of Object.entries(k?.[sec] || {})) {
      if (!x || typeof x !== "object") continue;
      out[sec][id] = x.deleted ? { id, deleted: true, updatedAt: Number(x.updatedAt) || 0 } : NORM[sec]({ ...x, id });
    }
  }
  for (const [id, f] of Object.entries(k?.files || {})) if (f && f.id === id) out.files[id] = { ...f };
  return out;
}

/** Copy the starting templates into an empty kit (only when the kit never had any, deleted ones included). */
export function seedTemplates(kit, defaults) {
  if (Object.keys(kit.templates).length) return kit;
  const next = { ...kit, templates: { ...kit.templates } };
  for (const t of defaults.templates || []) next.templates[t.id] = normalizeTemplate(t);
  return next;
}
