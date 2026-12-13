// Inventory helpers (pure, unit tested): deadlines, storage place paths, weights, search.

import { live } from "./kit.js";

export const SOON_DAYS = 30;

const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const todayIso = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Deadline state of an item on a day: { expired: [deadline], soon: [deadline] } (soon = within SOON_DAYS). */
export function deadlineState(item, on) {
  const limit = addDays(on, SOON_DAYS);
  const expired = [], soon = [];
  for (const d of item.deadlines || []) {
    if (d.due < on) expired.push(d);
    else if (d.due <= limit) soon.push(d);
  }
  return { expired, soon };
}

/** All deadlines of live items within SOON_DAYS or past, soonest first: [{ item, deadline, expired }]. */
export function dueList(kit, on) {
  const out = [];
  for (const item of live(kit.items)) {
    const s = deadlineState(item, on);
    for (const d of s.expired) out.push({ item, deadline: d, expired: true });
    for (const d of s.soon) out.push({ item, deadline: d, expired: false });
  }
  return out.sort((a, b) => a.deadline.due.localeCompare(b.deadline.due));
}

/** The place and its parents, innermost first (cycles cut). */
export function placePath(kit, placeId) {
  const out = [], seen = new Set();
  let p = kit.places[placeId];
  while (p && !p.deleted && !seen.has(p.id)) { out.push(p); seen.add(p.id); p = kit.places[p.parentId]; }
  return out;
}
/** "Box 3 · Cellar Cabinet" */
export const placeLabel = (kit, placeId, sep = " · ") => placePath(kit, placeId).map((p) => p.name).join(sep);

/** Would making parentId the parent of placeId create a loop? */
export function wouldLoop(kit, placeId, parentId) {
  return placePath(kit, parentId).some((p) => p.id === placeId);
}

/** Places sorted as a tree: [{ place, depth }]. */
export function placeTree(kit) {
  const all = live(kit.places);
  const kids = new Map();
  for (const p of all) { const k = all.some((x) => x.id === p.parentId) ? p.parentId : ""; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(p); }
  const out = [];
  const walk = (pid, depth, seen) => {
    for (const p of (kids.get(pid) || []).sort((a, b) => a.name.localeCompare(b.name))) {
      if (seen.has(p.id)) continue;
      out.push({ place: p, depth });
      walk(p.id, depth + 1, new Set([...seen, p.id]));
    }
  };
  walk("", 0, new Set());
  return out;
}

/** Items stored in a place or anywhere below it. */
export function itemsIn(kit, placeId) {
  return live(kit.items).filter((it) => placePath(kit, it.placeId).some((p) => p.id === placeId));
}

/** Weight of n pieces in grams (0 when unknown). */
export const weightOf = (item, n = item.qty) => (item.weight || 0) * n;

/** Search over name, notes, tags, category name and place (case and accents ignored). */
export function searchItems(kit, query, catName = (c) => c) {
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const words = fold(query).split(/\s+/).filter(Boolean);
  return live(kit.items).filter((it) => {
    const hay = fold([it.name, it.notes, it.tags.join(" "), catName(it.category), placeLabel(kit, it.placeId)].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** Number of checklists (exercises) that contain the item, and the checklists themselves, newest first. */
export function exercisesOf(kit, itemId) {
  return live(kit.checklists).filter((c) => c.positions.some((p) => p.itemIds.includes(itemId))).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}
