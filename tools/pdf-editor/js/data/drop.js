// Dropped files and folders. The browser hands a folder over as a "file" without content, so folders
// are opened through webkitGetAsEntry and replaced by the files inside them (subfolders included).

import { classify } from "../model/classify.js";

/** Files the system or an app puts into folders; never what somebody wants in a PDF. */
const isJunk = (name) => name.startsWith(".") || /^(thumbs\.db|ehthumbs\.db|desktop\.ini|__macosx)$/i.test(name);
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;   // page2 before page10

/**
 * What was dropped, in order: [{ file }] and [{ dir }]. Call it inside the drop event, before any
 * await: the browser empties the DataTransfer afterwards.
 */
export function readDrop(dt) {
  const items = [...(dt?.items || [])].filter((i) => i.kind === "file");
  if (!items.length) return [...(dt?.files || [])].map((file) => ({ file }));
  return items.map((i) => {
    const entry = i.webkitGetAsEntry?.();
    return entry?.isDirectory ? { dir: entry } : { file: i.getAsFile() };
  }).filter((x) => x.dir || x.file);
}

/** All files below a folder in natural name order, a folder's own files before its subfolders. Unreadable ones are left out. */
async function filesIn(dir) {
  const reader = dir.createReader();
  const entries = [];
  for (;;) {                                          // readEntries returns at most 100 at a time
    const part = await new Promise((res) => reader.readEntries(res, () => res([])));
    if (!part.length) break;
    entries.push(...part);
  }
  const wanted = entries.filter((e) => !isJunk(e.name)).sort((a, b) => byName(a.name, b.name));
  const out = [];
  for (const e of wanted.filter((x) => x.isFile)) {
    const file = await new Promise((res) => e.file(res, () => res(null)));
    if (file) out.push(file);
  }
  for (const e of wanted.filter((x) => x.isDirectory)) out.push(...await filesIn(e));
  return out;
}

/**
 * Result of readDrop → { files, skipped }. Files dropped directly are always kept (the list explains
 * what is wrong with them); from a folder only the suitable ones, the others are counted in skipped.
 */
export async function expandDrop(dropped, { office = false } = {}) {
  const files = [];
  let skipped = 0;
  for (const d of dropped) {
    if (d.file) { files.push(d.file); continue; }
    for (const f of await filesIn(d.dir)) {
      const head = await f.slice(0, 4096).arrayBuffer().catch(() => null);
      const kind = head && classify(f.name, new Uint8Array(head)).kind;
      if (kind && (kind !== "office" || office)) files.push(f); else skipped++;
    }
  }
  return { files, skipped };
}
