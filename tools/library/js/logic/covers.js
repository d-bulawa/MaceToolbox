// Cover reference on the web: the address of a BatCave search. Link only (opens in a new tab); nothing is
// fetched, embedded or downloaded from there.

/** encodeURIComponent plus the characters it leaves alone (! ' ( ) *); spaces become %20. */
const encode = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function batcaveSearchUrl(q) {
  return `https://batcave.biz/search/${encode(String(q || "").trim())}?noprefs=1`;
}
