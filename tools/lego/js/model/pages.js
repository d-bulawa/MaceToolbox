// The pages a child turns (pure, unit tested). Dennis: page by page, never a spread. Some booklets hold two printed
// pages on one PDF page; those are cut in the middle. Found by the width: the cover is always a single page, so an
// inner page about twice as wide as the cover is a spread.
//   leaf = { page: 1…n, half: "" | "L" | "R" }

/** ratios: width / height of the cover, an inner page and the last page. */
export function isSpread(cover, inner) { return cover > 0 && inner / cover > 1.7 && inner / cover < 2.3; }

export function leavesOf(count, { cover, inner, last }, force = "") {
  const split = force === "1" || (force !== "0" && isSpread(cover, inner));
  const splitLast = force === "1" ? last / cover > 1.7 : split && isSpread(cover, last);
  // a booklet whose cover is the outside of the spread (back and front together) is as wide as its inside
  const splitCover = force === "1" && Math.abs(inner / cover - 1) < 0.2;
  const out = [];
  for (let page = 1; page <= count; page++) {
    const cut = page === 1 ? splitCover : page === count ? splitLast || (splitCover && split) : split;
    if (cut) out.push({ page, half: "L" }, { page, half: "R" }); else out.push({ page, half: "" });
  }
  return out;
}
/** Reading progress 0 … 1 of a booklet from the stored { leaf, of }. */
export const progressOf = (p) => (p?.of > 1 ? Math.min(1, p.leaf / (p.of - 1)) : 0);
