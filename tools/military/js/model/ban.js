// BAN import (Bekleidungs- und Ausrüstungsnachweis), pure and unit tested with synthetic pages
// (tests/ban-synth.mjs). Input: the text items of a PDF with positions, as pdf.js gives them
// ([{ items: [{ str, x, y, w, h }] }], y up). Only the table rows are taken; everything else on the pages
// (name, rank, personnel number, address, unit, signatures) is never read into the result and so never stored.
//
// The real layout is not known yet (a redacted scan is to follow). Until then the parser looks for a header line
// with a name column (Bezeichnung, Benennung, Artikel, Gegenstand) and a quantity column (Anzahl, Menge, Stück),
// optional supply number (Versorgungsnummer, VersNr, NSN) and size (Größe) columns, and reads the rows below it.
// Without such a header it fails with "unknown-layout" instead of guessing.

export class BanError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

const HEAD = {
  name: /^(bezeichnung|benennung|artikel(bezeichnung)?|gegenstand|materialbezeichnung)$/i,
  qty: /^(anzahl|menge|stück|stck\.?|stk\.?|anz\.?|ausgabe)$/i,
  // ASD-Nr. (Artikelstammdaten, the real BAN of the Bundeswehr Bekleidungsmanagement; OCR often reads ASO-Nr.)
  nsn: /^(vers(orgungs)?[-.\s]*n(umme)?r\.?|vnr\.?|nsn|artikel[-\s]?nr\.?|material[-\s]?nr\.?|as[do0][-.\s]*nr\.?)$/i,
  size: /^(gr(ö|oe)(ß|ss)e|gr\.)$/i,
};
// rows that are not equipment even if they sit in the table area (personal data, sums, signatures)
const NOT_ITEM = /personal|dienstgrad|anschrift|geburt|personenkennz|\bpk\b|unterschrift|summe|gesamt|seite\s+\d|ort,?\s+datum|truppenteil|einheit:|^name:|dienststelle|^status:|servicestation|bekleidungskonto/i;
// an item number of the real BAN: 5 digits, a letter (OCR may read a digit), 3 digits, e.g. 00020C265
const ITEM_NO = /^\d{5}[A-Z0-9]\d{3}$/;
// "sizes" that are no size
const NO_SIZE = /^(n\.?\s?a\.?|ohne|all size|-+)$/i;

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const fold = (s) => clean(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Text items of a page as lines (top to bottom), each a list of cells sorted by x; touching items are joined. */
export function pageLines(page) {
  const items = (page.items || []).filter((i) => clean(i.str)).map((i) => ({ ...i, h: i.h || 10, w: i.w || clean(i.str).length * 5 }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(2, Math.min(l.h, it.h) * 0.45));
    if (line) line.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const it of l.items) {
      const last = cells[cells.length - 1];
      if (last && it.x - (last.x + last.w) < Math.max(4, it.h * 0.6)) { last.str = `${last.str}${it.x - (last.x + last.w) > 1 ? " " : ""}${clean(it.str)}`; last.w = it.x + it.w - last.x; }
      else cells.push({ str: clean(it.str), x: it.x, w: it.w });
    }
    l.cells = cells;
  }
  return lines.sort((a, b) => b.y - a.y);
}

/** The header line: { index, cols: [{ key, x }] } or null. */
function findHeader(lines) {
  for (let i = 0; i < lines.length; i++) {
    // every header cell is a column (unknown ones such as "Lfd. Nr." are read and dropped)
    const cols = lines[i].cells.map((c, k) => {
      const key = Object.keys(HEAD).find((h) => HEAD[h].test(c.str));
      return { key: key || `other${k}`, x: c.x };
    }).filter((c, k, all) => all.findIndex((x) => x.key === c.key) === k);
    if (cols.some((c) => c.key === "name") && cols.some((c) => c.key === "qty")) {
      // two-line headers ("Verluste" above, "(Austragung)" below): their cells are columns too, so values under
      // them do not run into the quantity column
      let end = i;
      for (const j of [i - 1, i + 1]) {
        const l = lines[j];
        if (!l || Math.abs(l.y - lines[i].y) > lines[i].h * 1.3) continue;
        for (const c of l.cells) if (cols.every((x) => Math.abs(x.x - c.x) > 12)) cols.push({ key: `other${cols.length}`, x: c.x });
        if (j > i) end = j;
      }
      const raw = clean(lines[i].cells.find((c) => HEAD.nsn.test(c.str))?.str || "");
      const label = /^as[do0]/i.test(raw) ? "ASD-Nr." : raw;
      return { index: end, cols: cols.sort((a, b) => a.x - b.x), label };
    }
  }
  return null;
}

/** Column of a cell: the header whose start is nearest to the left of the cell (small tolerance). */
function colOf(cols, x) {
  let best = cols[0];
  for (const c of cols) if (c.x <= x + 6) best = c;
  return best.key;
}

/**
 * pages → { rows: [{ name, qty, nsn, size }], skipped } (skipped = lines in the table area that were not rows).
 * Throws BanError unknown-layout (no header on any page) or no-rows.
 */
export function parseBan(pages) {
  const rows = [];
  let cols = null, skipped = 0, anyHeader = false, label = "";
  for (const page of pages || []) {
    const lines = pageLines(page);
    const head = findHeader(lines);
    let start;
    if (head) { cols = head.cols; start = head.index + 1; anyHeader = true; label ||= head.label; }
    else if (cols) start = 0; // a following page without a repeated header: same columns
    else continue;
    let last = null, lastY = 0;
    for (const line of lines.slice(start)) {
      const rec = {};
      for (const c of line.cells) { const k = colOf(cols, c.x); rec[k] = rec[k] ? `${rec[k]} ${c.str}` : c.str; }
      const name = clean(rec.name), qtyText = clean(rec.qty);
      const keys = Object.keys(rec).filter((k) => !k.startsWith("other"));
      // a wrapped name: only the name column, right under the previous row
      if (last && name && keys.length === 1 && keys[0] === "name" && lastY - line.y < line.h * 2.2 && !NOT_ITEM.test(name) && /[a-zäöüß]/.test(name)) { last.name = `${last.name} ${name}`; lastY = line.y; continue; }
      let qty = /^\d{1,4}$/.test(qtyText) ? Number(qtyText) : NaN, unsure = false;
      // a scanned BAN: OCR may lose or garble the quantity; a row with a real item number is kept as 1 to check
      if (!(qty >= 1) && name && ITEM_NO.test(clean(rec.nsn))) { qty = 1; unsure = true; }
      if (!name || !(qty >= 1) || NOT_ITEM.test(name) || NOT_ITEM.test(line.cells.map((c) => c.str).join(" "))) { skipped++; last = null; continue; }
      last = { ...splitSize(name, clean(rec.size)), qty, nsn: fixItemNo(clean(rec.nsn)), ...(unsure ? { unsure: true } : {}) };
      lastY = line.y;
      rows.push(last);
    }
  }
  if (!anyHeader) throw new BanError("unknown-layout", "The layout of this BAN is not known. No table with the columns Bezeichnung and Anzahl was found.");
  if (!rows.length) throw new BanError("no-rows", "The table of the BAN has no readable rows.");
  return { rows, skipped, label: label || "VersNr" };
}

/** OCR reads the letter of an item number as a digit (05030B430 → 050308430, 09260D000 → 092600000). */
export function fixItemNo(no) {
  return /^\d{9}$/.test(no) && (no[5] === "8" || no[5] === "0") ? `${no.slice(0, 5)}${no[5] === "8" ? "B" : "D"}${no.slice(6)}` : no;
}

/**
 * The real BAN repeats the size at the end of the name ("Feldmütze Winter, 5fbTD, 58" | "58"), and its size
 * column is cut to 8 characters ("7585-950" for "7585-9500"). → { name without the size, full size };
 * "n.a.", "OHNE" and "ALL SIZE" are no size.
 */
export function splitSize(name, size) {
  let n = clean(name), s = clean(size);
  const squash = (x) => fold(x).replace(/\s/g, "");
  // the size cell ran into the name cell ("…, 52/46 52/46"): the doubled end is the size
  const twice = !s && n.match(/^(.*?\S)[,.]\s+(.+?)\s+\2$/);
  if (twice) { n = twice[1]; s = twice[2]; }
  else {
    // last ", " or ". " (OCR reads some commas as dots) whose rest is the size (or longer: the cut size column)
    for (let i = n.length - 2; i > 0; i--) {
      if (!/[,.]/.test(n[i]) || n[i + 1] !== " ") continue;
      const tail = n.slice(i + 2).trim();
      if (s ? squash(tail).startsWith(squash(s)) : NO_SIZE.test(tail)) { n = n.slice(0, i).trim(); if (s) s = tail; break; }
      if (!s) break;
    }
  }
  if (NO_SIZE.test(s)) s = "";
  return { name: n, size: s };
}

/** Stable key of a BAN row: the supply number when there is one, else name and size. */
export const banKey = (r) => (r.nsn ? `nsn:${fold(r.nsn).replace(/[^a-z0-9]/g, "")}` : `name:${fold(r.name)}|${fold(r.size)}`);

/** Category of a new item from its name (hints from data/defaults.json), else "other". */
export function guessCategory(name, hints = {}) {
  // the longest matching hint wins ("Feldflaschentasche": flaschentasche beats feldflasche), ties in hint order
  const n = fold(name);
  let best = "other", len = 0;
  for (const [cat, words] of Object.entries(hints)) for (const w of words) { const f = fold(w); if (f.length > len && n.includes(f)) { best = cat; len = f.length; } }
  return best;
}

/**
 * Proposal for the preview: rows of the BAN merged by key (quantities added), compared with the inventory.
 * → [{ key, name, qty, nsn, size, status: new|same|changed|similar, existing, action: add|update|link|skip }]
 * same: already imported with this quantity (skip, a re-import changes nothing); changed: other quantity (update);
 * similar: an item added by hand with the same name (link it instead of a duplicate).
 */
export function proposeImport(items, rows) {
  const merged = new Map();
  for (const r of rows) {
    const k = banKey(r);
    if (merged.has(k)) { const m = merged.get(k); m.qty += r.qty; if (r.unsure) m.unsure = true; }
    else merged.set(k, { key: k, name: r.name, qty: r.qty, nsn: r.nsn || "", size: r.size || "", ...(r.unsure ? { unsure: true } : {}) });
  }
  const list = items.filter((x) => x && !x.deleted);
  return [...merged.values()].map((r) => {
    const byKey = list.find((it) => it.banKey === r.key);
    // an unreadable quantity never overwrites a known one
    if (byKey) return { ...r, existing: byKey, status: byKey.qty === r.qty ? "same" : "changed", action: byKey.qty === r.qty || r.unsure ? "skip" : "update" };
    const similar = list.find((it) => !it.banKey && fold(it.name) === fold(r.name));
    if (similar) return { ...r, existing: similar, status: "similar", action: "link" };
    return { ...r, existing: null, status: "new", action: "add" };
  });
}

/** Entries to save for a confirmed proposal: [item] (new ones get id from makeId; only add/update/link rows). */
export function applyImport(proposal, { makeId, hints = {}, label = "VersNr" }) {
  const out = [];
  for (const p of proposal) {
    if (p.action === "skip") continue;
    const name = clean(p.name);
    if (!name) continue;
    if (p.action === "add" || !p.existing) {
      out.push({ id: makeId(), name: p.size ? `${name} (${p.size})` : name, category: guessCategory(name, hints), qty: p.qty, condition: "good", weight: 0, origin: "issued",
        deadlines: [], notes: p.nsn ? `${label} ${p.nsn}` : "", photo: "", placeId: "", tags: [], banKey: p.key });
    } else {
      out.push({ ...p.existing, qty: p.qty, origin: "issued", banKey: p.key });
    }
  }
  return out;
}
