// Text helpers of the knowledge search (pure, tested): folding, words, light stemmers for German and English,
// language guess and cutting pages into sections. No library: see engine.js for why.

/** Lower case, accents and umlauts folded (ä → a, ß → ss), so "Schütze" finds "Schutze" and the other way round. */
export const fold = (s) => String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "");

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu;

/** Words of a text with their place: [{ w (as written), f (folded), at, end }]. */
export function words(text) {
  const out = [];
  for (const m of String(text || "").matchAll(WORD)) out.push({ w: m[0], f: fold(m[0]).replace(/['’]/g, ""), at: m.index, end: m.index + m[0].length });
  return out;
}

const keepAsIs = (f) => f.length <= 3 || /\d/.test(f);

/** German light stemmer (after Savoy's "German light"): one inflection ending off, stem at least 3 letters. */
export function stemDe(f) {
  if (keepAsIs(f)) return f;
  for (const end of ["ern", "em", "en", "er", "es", "e", "s"]) {
    if (f.endsWith(end) && f.length - end.length >= 3) return f.slice(0, -end.length);
  }
  return f;
}

/** English light stemmer (plural and the commonest verb endings, Porter step 1 style). */
export function stemEn(f) {
  if (keepAsIs(f)) return f;
  let s = f;
  if (s.endsWith("sses")) s = s.slice(0, -2);
  else if (s.endsWith("ies") && s.length > 4) s = `${s.slice(0, -3)}y`;
  else if (s.endsWith("s") && !/(ss|us|is)$/.test(s) && s.length > 3) s = s.slice(0, -1);
  if (s.endsWith("ing") && s.length > 5 && /[aeiouy]/.test(s.slice(0, -3))) s = s.slice(0, -3);
  else if (s.endsWith("ed") && s.length > 4 && /[aeiouy]/.test(s.slice(0, -2))) s = s.slice(0, -2);
  if (/(bb|dd|ff|gg|mm|nn|pp|rr|tt)$/.test(s) && s !== f) s = s.slice(0, -1);
  if (s.endsWith("e") && s.length > 4) s = s.slice(0, -1);
  return s;
}

export const stem = (f, lang) => (lang === "en" ? stemEn(f) : stemDe(f));

export const STOP = {
  de: new Set("der die das und ist nicht mit sich des ein eine einer eines dem den auf auch als nach wird bei aus zum zur sind oder wenn werden kann durch muss sowie diese dieser über unter".split(" ")),
  en: new Set("the and of to is in that for with are be as on by this not or from it at an which must will shall can should when may their these have has".split(" ")),
};

/** "de" or "en" by the share of common function words; "" when the text is too short to tell. */
export function guessLang(text) {
  let de = 0, en = 0, n = 0;
  for (const { f } of words(String(text || "").slice(0, 20000))) { n++; if (STOP.de.has(f)) de++; if (STOP.en.has(f)) en++; }
  if (n < 12 || de + en < 3) return "";
  return de >= en ? "de" : "en";
}

/**
 * Pages → sections of at most about `max` characters, cut at sentence ends; every section keeps its page.
 * → [{ page (1-based), text }]; empty pages give no section.
 */
export function sections(pages, { max = 1400 } = {}) {
  const out = [];
  pages.forEach((raw, i) => {
    const text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text) return;
    if (text.length <= max) { out.push({ page: i + 1, text }); return; }
    let rest = text;
    while (rest.length > max) {
      const cut = Math.max(rest.lastIndexOf(". ", max), rest.lastIndexOf("? ", max), rest.lastIndexOf("! ", max));
      const at = cut > max * 0.5 ? cut + 1 : (rest.lastIndexOf(" ", max) > max * 0.5 ? rest.lastIndexOf(" ", max) : max);
      out.push({ page: i + 1, text: rest.slice(0, at).trim() });
      rest = rest.slice(at).trim();
    }
    if (rest) out.push({ page: i + 1, text: rest });
  });
  return out;
}

/** Plain text or Markdown → "pages" of about 3000 characters cut at blank lines (text files have no pages). */
export function textPages(text, size = 3000) {
  const paras = String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  const pages = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > size) { pages.push(cur.trim()); cur = ""; }
    cur += `${p}\n\n`;
  }
  if (cur.trim()) pages.push(cur.trim());
  return pages;
}

/** A common function word in either language (never a typo or compound target). */
export const isStop = (f) => STOP.de.has(f) || STOP.en.has(f);
