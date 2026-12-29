// One color per category for as long as a page is open (pure, tested): the slot comes from the rank among everything
// there is (all tabs, all periods), not from the rank in the current view.
export const SLOTS = 7;

/**
 * ranked: every key, biggest first; shown: the keys of the current view, biggest first, at most SLOTS.
 * Returns Map key → slot 0 … 6. Keys beyond the first seven take a slot that nothing else in the view uses.
 */
export function colorSlots(ranked, shown) {
  const out = new Map(), later = [];
  for (const k of shown) { const i = ranked.indexOf(k); if (i >= 0 && i < SLOTS) out.set(k, i); else later.push(k); }
  const used = new Set(out.values());
  const free = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !used.has(i));
  for (const k of later) out.set(k, free.length ? free.shift() : out.size % SLOTS);
  return out;
}
