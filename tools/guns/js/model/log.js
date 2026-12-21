// The Log: one chronological list of everything that happened (sessions = training / competition, service
// entries of the guns = cleaning / maintenance, purchases = ammunition purchase bookings and the acquired date
// of a gun). Built from the book on the fly, nothing extra is stored. No DOM; tests/log.test.mjs.
import { seriesTotal } from "./sessions.js";

export const LOG_KINDS = ["training", "competition", "cleaning", "maintenance", "purchase"];
const gunName = (g) => [g.maker, g.model].filter(Boolean).join(" ");
const ammoName = (m) => [m.caliber, m.maker, m.bullet].filter(Boolean).join(" ");

/**
 * Every log entry, newest first: {key, kind, date, title, gunId?, ammoId?, sessionId?, ...}.
 * title is the raw name (discipline, gun or ammunition); the UI adds labels.
 */
export function logEntries(book) {
  const out = [];
  for (const s of Object.values(book.sessions || {})) {
    out.push({ key: `s:${s.id}`, kind: s.kind === "competition" ? "competition" : "training", date: s.date, sessionId: s.id, gunId: s.gunId, ammoId: s.ammoId,
      title: s.discipline || "", venue: s.venue || "", shots: s.shots || 0, total: seriesTotal(s), place: s.place ?? null });
  }
  for (const g of Object.values(book.guns || {})) {
    for (const v of g.services || []) out.push({ key: `v:${g.id}:${v.id}`, kind: v.kind === "cleaning" ? "cleaning" : "maintenance", date: v.date, gunId: g.id, serviceId: v.id, title: gunName(g), note: v.note || "", rounds: v.rounds });
    if (g.acquired) out.push({ key: `g:${g.id}`, kind: "purchase", date: g.acquired, gunId: g.id, title: gunName(g), what: "gun" });
  }
  for (const b of Object.values(book.bookings || {})) {
    if (b.kind !== "purchase") continue;
    const m = book.ammo?.[b.ammoId];
    out.push({ key: `b:${b.id}`, kind: "purchase", date: b.date, ammoId: b.ammoId, bookingId: b.id, title: m ? ammoName(m) : "", qty: b.qty, cents: b.cents || 0, note: b.note || "", what: "ammo" });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}

/** Filter by kind ("" = all) and gun ("" = all; purchases of ammunition match a gun of the same caliber). */
export function filterLog(entries, book, { kind = "", gunId = "" } = {}) {
  const cal = gunId ? norm(book.guns[gunId]?.caliber) : "";
  return entries.filter((e) => (!kind || e.kind === kind) &&
    (!gunId || e.gunId === gunId || (e.ammoId && !e.sessionId && cal && norm(book.ammo[e.ammoId]?.caliber) === cal)));
}
const norm = (c) => String(c || "").toLowerCase().replace(/[\s.]/g, "");

/** Count per kind for the filter chips. */
export function logCounts(entries) {
  const c = Object.fromEntries(LOG_KINDS.map((k) => [k, 0]));
  for (const e of entries) c[e.kind] += 1;
  return c;
}
