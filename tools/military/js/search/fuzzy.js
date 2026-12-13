// Edit distance for typos: optimal string alignment (Damerau-Levenshtein without repeated edits of one
// substring), so a swapped pair of neighbouring letters ("Biawk" for "Biwak") counts as ONE edit. Bounded: gives
// up (returns max + 1) as soon as the distance must be larger than max.
export function osa(a, b, max = 2) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: lb + 1 }, (_, j) => j), cur;
  for (let i = 1; i <= la; i++) {
    cur = new Array(lb + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[lb];
}

/** Allowed typos for a word of this length: none up to 3 letters, one up to 6, two from 7. */
export const allowedTypos = (n) => (n <= 3 ? 0 : n <= 6 ? 1 : 2);
