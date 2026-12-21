// Accessory details: general fields (purchase date → age, optional maintenance by due date or cycle) and
// kind-specific fields (accessory.specs). Pure, no DOM; tests/accessory.test.mjs. The UI form is accForm in
// ui/guns.js. guns-api checks specs generically (keys, value types), so a new field needs no backend change.
//
// Never a field for where something is kept or how it is opened (privacy rules): a gun safe has its security
// class and weight, never its location, code or key.
import { daysBetween } from "./dates.js";

/** Security grades of gun safes (EN 1143-1 value safes, EN 14450 security cabinets). */
export const SAFE_CLASSES = ["EN 1143-1 Grade 0", "EN 1143-1 Grade I", "EN 1143-1 Grade II", "EN 1143-1 Grade III", "EN 1143-1 Grade IV", "EN 1143-1 Grade V", "EN 14450 S1", "EN 14450 S2"];

/**
 * Kind-specific fields: [key, label, type, extra]. type: text | number | check | select (extra = options) ;
 * for number, extra = {min, max, unit}.
 */
export const ACC_SPECS = {
  optic: [["magnification", "Magnification", "text"], ["reticle", "Reticle", "text"], ["zero", "Zero Distance", "number", { min: 0, max: 2000, unit: "m" }], ["battery", "Battery", "text"]],
  sight: [["sightType", "Sight Type", "text"]],
  magazine: [["capacity", "Capacity", "number", { min: 1, max: 200, unit: "rds" }], ["count", "Number of Magazines", "number", { min: 1, max: 100 }]],
  suppressor: [["shotCount", "Shot Count", "number", { min: 0, max: 1_000_000, unit: "rds" }], ["caliber", "Caliber", "text"], ["length", "Length", "number", { min: 0, max: 1000, unit: "mm" }]],
  hearing: [["snr", "Noise Reduction (SNR)", "number", { min: 0, max: 60, unit: "dB" }], ["electronic", "Electronic", "check"], ["battery", "Battery", "text"]],
  eyes: [["lens", "Lens", "text"], ["standard", "Standard", "text"]],
  safe: [["securityClass", "Security Class", "select", SAFE_CLASSES], ["weight", "Weight", "number", { min: 0, max: 5000, unit: "kg" }], ["slots", "Gun Slots", "number", { min: 0, max: 200 }]],
  cleaning: [["calibers", "Calibers", "text"]],
  case: [["lockable", "Lockable", "check"], ["slots", "Gun Slots", "number", { min: 0, max: 20 }]],
  other: [],
};

/** Clean specs for a kind: only its keys, right types, empty values dropped. */
export function cleanSpecs(kind, specs = {}) {
  const out = {};
  for (const [key, , type, extra] of ACC_SPECS[kind] || []) {
    const v = specs[key];
    if (type === "check") { if (v === true) out[key] = true; continue; }
    if (type === "number") {
      if (v === "" || v == null) continue;
      const n = Number(v);
      if (Number.isFinite(n) && n >= (extra?.min ?? -Infinity) && n <= (extra?.max ?? Infinity)) out[key] = n;
      continue;
    }
    const s = String(v ?? "").trim().slice(0, 60);
    if (!s) continue;
    if (type === "select" && !extra.includes(s)) continue;
    out[key] = s;
  }
  return out;
}

/** Whole months between two ISO dates (b ≥ a), for the age. */
export function monthsBetween(a, b) {
  const [ya, ma, da] = a.split("-").map(Number), [yb, mb, db] = b.split("-").map(Number);
  return Math.max(0, (yb - ya) * 12 + (mb - ma) - (db < da ? 1 : 0));
}

/** Age since the purchase date: {years, months} or null. */
export function accAge(acquired, today) {
  if (!acquired || acquired > today) return null;
  const m = monthsBetween(acquired, today);
  return { years: Math.floor(m / 12), months: m % 12 };
}

/** ISO date + n months (end of month kept inside the month: Jan 31 + 1 → Feb 28/29). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

/**
 * Maintenance of an accessory: maint = {on, mode: "date" | "cycle", due, every (months), last}.
 * → null (off or incomplete) | {due, days (until due; negative = overdue), state: "due" | "soon" | "ok"}.
 * A cycle counts from the last service, else from the purchase date. "soon" = within 30 days.
 */
export function accMaintenance(a, today) {
  const m = a?.maint;
  if (!m?.on) return null;
  let due = "";
  if (m.mode === "date") due = m.due || "";
  else if (m.every > 0) { const from = m.last || a.acquired; if (from) due = addMonths(from, m.every); }
  if (!due) return null;
  const days = daysBetween(today, due);
  return { due, days, state: days <= 0 ? "due" : days <= 30 ? "soon" : "ok" };
}

/** Maintenance data from the form, cleaned. */
export function cleanMaint(m) {
  if (!m?.on) return { on: false };
  const mode = m.mode === "date" ? "date" : "cycle";
  if (mode === "date") return { on: true, mode, due: m.due || "" };
  const every = Math.round(Number(m.every));
  return { on: true, mode, every: Number.isFinite(every) && every >= 1 && every <= 240 ? every : 12, last: m.last || "" };
}

