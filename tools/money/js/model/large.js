// Large expenses: amounts from a chosen size on stand out in orange (Dennis 2026-12-29). Pure, tested.
// The limit is whole cents in the currency of the account; 0 = off. Stored per browser as mn-large-from.
export const LARGE_DEFAULT = 20000;

/** Stored text → limit in cents; anything unreadable is the default. */
export function largeLimit(stored) {
  return /^\d+$/.test(stored ?? "") && Number.isSafeInteger(Number(stored)) ? Number(stored) : LARGE_DEFAULT;
}
/** cents: size of the expense, positive (never pass income). */
export const isLarge = (cents, limit) => limit > 0 && cents >= limit;
/** A booking: only money spent; transfers between own accounts are no expense. */
export const isLargeBooking = (r, limit) => r.amount < 0 && r.category !== "transfer" && isLarge(-r.amount, limit);
