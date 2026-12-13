// Checklists (pure, unit tested): template position → inventory items (target vs. stock), checklists made from a
// template for an exercise date, ticking, weights, "missing last time".

import { live, normalizePosition } from "./kit.js";
import { deadlineState, weightOf } from "./items.js";
import { newId } from "./ids.js";

const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Words that point a position to inventory items: its match list, else the longer words of its name. */
export const matchWords = (pos) => (pos.match?.length ? pos.match : fold(pos.name).split(/[^a-z0-9äöüß-]+/).filter((w) => w.length >= 4)).map(fold);

/**
 * Inventory items suggested for a position: the explicitly linked ones (itemIds) when any still exist,
 * else items of the same category whose name or tags contain one of the match words, else items with the same name.
 */
export function suggestItems(kit, pos) {
  const items = live(kit.items);
  const linked = (pos.itemIds || []).map((id) => kit.items[id]).filter((x) => x && !x.deleted);
  if (linked.length) return linked;
  const words = matchWords(pos);
  const hit = (it) => { const hay = fold(`${it.name} ${(it.tags || []).join(" ")}`); return words.some((w) => hay.includes(w)); };
  const byCat = items.filter((it) => it.category === pos.category && hit(it));
  if (byCat.length) return byCat.sort((a, b) => a.name.localeCompare(b.name));
  return items.filter((it) => fold(it.name) === fold(pos.name));
}

/**
 * Target vs. stock for one position on a day:
 * { items, have, need, missing (nothing in stock), short (fewer than needed), expired: [{ item, deadline }], soon: [...], ok }
 * Defective items do not count towards "have".
 */
export function positionStatus(kit, pos, on) {
  const items = suggestItems(kit, pos);
  const have = items.filter((it) => it.condition !== "defective").reduce((s, it) => s + it.qty, 0);
  const expired = [], soon = [];
  for (const it of items) { const d = deadlineState(it, on); d.expired.forEach((x) => expired.push({ item: it, deadline: x })); d.soon.forEach((x) => soon.push({ item: it, deadline: x })); }
  const missing = have === 0;
  const short = !missing && have < pos.qty;
  return { items, have, need: pos.qty, missing, short, expired, soon, ok: !missing && !short && !expired.length };
}

/** A checklist for an exercise from a template; positions are copied with the items suggested now. */
export function fromTemplate(kit, tpl, { title, date, note = "" } = {}) {
  return {
    id: newId("c"), templateId: tpl.id, title: String(title || tpl.name), date: date || "", note,
    positions: tpl.positions.map((p) => normalizePosition({ ...p, itemIds: suggestItems(kit, p).map((it) => it.id) })),
    checks: {},
  };
}

export const isChecked = (cl, posId) => !!cl.checks?.[posId]?.on;

/** Tick or untick a position; at = time of the tap (the sync merges ticks per position by it). */
export function setCheck(cl, posId, on, at = Date.now()) {
  return { ...cl, checks: { ...cl.checks, [posId]: { on: !!on, at } } };
}

/** { done, total, requiredOpen } */
export function progress(cl) {
  const done = cl.positions.filter((p) => isChecked(cl, p.id)).length;
  return { done, total: cl.positions.length, requiredOpen: cl.positions.filter((p) => p.required && !isChecked(cl, p.id)).length };
}

/** Weight (g) of a position: the needed pieces from its items in order; checked: only ticked positions. */
export function positionWeight(kit, pos) {
  let left = pos.qty, g = 0;
  for (const it of suggestItems(kit, pos)) { if (left <= 0) break; const n = Math.min(left, it.qty); g += weightOf(it, n); left -= n; }
  return g;
}
export function weights(kit, cl) {
  let total = 0, checked = 0, unknown = 0;
  for (const p of cl.positions) {
    const g = positionWeight(kit, p);
    if (!g) unknown++;
    total += g;
    if (isChecked(cl, p.id)) checked += g;
  }
  return { total, checked, unknown };
}

/** The checklist from the same template before this one (by date), or null. */
export function previousOf(kit, cl) {
  return live(kit.checklists)
    .filter((c) => c.id !== cl.id && c.templateId && c.templateId === cl.templateId && c.date && (!cl.date || c.date < cl.date))
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

/** Positions not ticked last time (matched by position id, else by name): a Set of position ids of cl. */
export function missedLastTime(kit, cl) {
  const prev = previousOf(kit, cl);
  const out = new Set();
  if (!prev) return out;
  for (const p of cl.positions) {
    const q = prev.positions.find((x) => x.id === p.id && fold(x.name) === fold(p.name)) || prev.positions.find((x) => fold(x.name) === fold(p.name));
    if (q && !isChecked(prev, q.id)) out.add(p.id);
  }
  return out;
}

/** Add an inventory item to a checklist as an extra, optional position (unchanged when it is already in it). */
export function addItemTo(cl, item) {
  if (cl.positions.some((p) => p.itemIds.includes(item.id))) return cl;
  const pos = normalizePosition({ id: newId("x"), name: item.name, category: item.category, qty: 1, required: false, itemIds: [item.id], extra: true });
  return { ...cl, positions: [...cl.positions, pos] };
}

/** Group positions by category in the order of the category list; unknown categories last. */
export function byCategory(positions, order) {
  const idx = new Map(order.map((c, i) => [c, i]));
  const groups = new Map();
  for (const p of positions) { if (!groups.has(p.category)) groups.set(p.category, []); groups.get(p.category).push(p); }
  return [...groups.entries()].sort((a, b) => (idx.get(a[0]) ?? 999) - (idx.get(b[0]) ?? 999)).map(([category, list]) => ({ category, positions: list }));
}
