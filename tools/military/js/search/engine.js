// Full-text search of the knowledge base, in the browser, without a library (pure, tested).
//
// Why own code instead of MiniSearch or FlexSearch: MiniSearch's fuzzy search is plain Levenshtein (its design
// document: edit distance on the radix tree), so a swapped pair of letters costs two edits and "Bivak"-style
// transpositions of short words are lost; FlexSearch has no edit-distance fuzziness at all (only phonetic
// encoders). Here typos use optimal string alignment (fuzzy.js: a transposition is one edit), German and English
// light stemming (text.js), and a bilingual abbreviation list. The index is an inverted index of stems with BM25
// ranking; a few dozen books (some 10 000 sections) fit easily in memory.
//
//   const ix = createIndex();
//   ix.add(docId, [{ page, text }], { lang, title, tags });
//   ix.search("Schlafsak ABC", { abbr, docs: Set?, tags: Set?, lang? }) → { hits: [{ docId, page, text, score, keys }], partial }
//   snippet(text, keys, lang) → [{ text, mark }]   marks(text, keys, lang) → the whole text, every hit marked
import { fold, words, stem, stemDe, stemEn, guessLang, isStop } from "./text.js";
import { osa, allowedTypos } from "./fuzzy.js";

const K1 = 1.2, B = 0.75;
const W = { exact: 1, stem: 0.9, abbr: 0.85, prefix: 0.6, part: 0.55, typo: 0.5 };

export function createIndex() {
  const secs = [];               // { docId, page, text, lang, len, gone }
  const post = new Map();        // key → Map(secIdx → tf)
  const byDoc = new Map();       // docId → { idx: [secIdx], meta }
  let total = 0, live = 0, vocab = null;

  function add(docId, sections, meta = {}) {
    remove(docId);
    const idx = [];
    for (const s of sections) {
      const lang = meta.lang === "de" || meta.lang === "en" ? meta.lang : guessLang(s.text) || "de";
      const ws = words(s.text);
      const i = secs.length;
      secs.push({ docId, page: s.page, text: s.text, lang, len: ws.length || 1 });
      for (const { f } of ws) {
        const k = stem(f, lang);
        let m = post.get(k);
        if (!m) { m = new Map(); post.set(k, m); vocab = null; }
        m.set(i, (m.get(i) || 0) + 1);
      }
      total += ws.length; live++;
      idx.push(i);
    }
    byDoc.set(docId, { idx, meta: { ...meta } });
  }

  function remove(docId) {
    const d = byDoc.get(docId);
    if (!d) return;
    for (const i of d.idx) { if (secs[i].gone) continue; secs[i].gone = true; total -= secs[i].len; live--; }
    byDoc.delete(docId);
  }

  const has = (docId) => byDoc.has(docId);
  const docs = () => [...byDoc.keys()];

  function vocabByLen() {
    if (vocab) return vocab;
    vocab = new Map();
    for (const k of post.keys()) { const l = k.length; if (!vocab.has(l)) vocab.set(l, []); vocab.get(l).push(k); }
    return vocab;
  }

  /** Alternatives for one query word: [{ key, w }] (exact/stem, prefix for the last word, typos, abbreviations). */
  function alternatives(word, { last, abbr }) {
    const f = fold(word).replace(/['’]/g, "");
    const out = new Map();
    const put = (key, w) => { if (post.has(key) && (out.get(key) || 0) < w) out.set(key, w); };
    put(f, W.exact);
    put(stemDe(f), W.stem); put(stemEn(f), W.stem);
    // abbreviation ↔ long form (both directions, case ignored)
    for (const [short, long] of abbr) {
      const longWords = words(long).map((x) => x.f).filter((x) => x.length > 3);
      if (fold(short) === f) for (const lw of longWords) { put(stemDe(lw), W.abbr); put(stemEn(lw), W.abbr); }
      if (longWords.includes(f)) { put(fold(short), W.abbr); }
    }
    // word starts (typing, "Mask" → Maskenfilter) and German compounds ("Zelt" → Zeltbahn, "Maske" → Schutzmaske)
    const st = stemDe(f);
    if ((last && f.length >= 3) || f.length >= 4) {
      for (const k of post.keys()) {
        if (k.length <= f.length) continue;
        if (k.startsWith(f)) put(k, W.prefix);
        else if (f.length >= 4 && st.length >= 4 && k.endsWith(st)) put(k, W.part);
      }
    }
    const max = allowedTypos(f.length);
    if (max) {
      const V = vocabByLen();
      for (const base of new Set([f, stemDe(f), stemEn(f)])) {
        for (let l = base.length - max; l <= base.length + max; l++) {
          for (const k of V.get(l) || []) if (!out.has(k) && !isStop(k) && osa(base, k, max) <= max) put(k, W.typo);
        }
      }
    }
    return [...out].map(([key, w]) => ({ key, w }));
  }

  function search(query, { abbr = {}, docs: onlyDocs = null, tags = null, lang = "", limit = 60 } = {}) {
    const qw = words(query).map((x) => x.w);
    if (!qw.length || !live) return { hits: [], partial: false };
    const abbrList = Object.entries(abbr || {});
    const groups = qw.map((w, i) => alternatives(w, { last: i === qw.length - 1, abbr: abbrList }));
    const avg = total / Math.max(1, live);
    const okSec = (s) => !s.gone && (!onlyDocs || onlyDocs.has(s.docId)) && (!lang || s.lang === lang) &&
      (!tags || (byDoc.get(s.docId)?.meta.tags || []).some((t) => tags.has(t)));
    const score = new Map(); // secIdx → { s, groups: Set, keys: Set }
    groups.forEach((alts, gi) => {
      for (const { key, w } of alts) {
        const m = post.get(key);
        const idf = Math.log(1 + (live - m.size + 0.5) / (m.size + 0.5));
        for (const [i, tf] of m) {
          const s = secs[i];
          if (!okSec(s)) continue;
          const v = w * idf * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * s.len / avg));
          let r = score.get(i);
          if (!r) { r = { s: 0, best: new Map(), keys: new Set() }; score.set(i, r); }
          r.keys.add(key);
          if ((r.best.get(gi) || 0) < v) r.best.set(gi, v);
        }
      }
    });
    const all = [...score].map(([i, r]) => ({ i, n: r.best.size, score: [...r.best.values()].reduce((a, b) => a + b, 0), keys: r.keys }));
    let found = all.filter((x) => x.n === groups.length), partial = false;
    if (!found.length && groups.length > 1) { found = all; partial = true; }
    found.sort((a, b) => b.n - a.n || b.score - a.score);
    return {
      partial,
      hits: found.slice(0, limit).map(({ i, score: sc, keys }) => ({ docId: secs[i].docId, page: secs[i].page, text: secs[i].text, lang: secs[i].lang, score: sc, keys: [...keys] })),
    };
  }

  return { add, remove, has, docs, search, size: () => live };
}

/**
 * The part of a section around its hits, as segments to render (marks are the matched words):
 * [{ text, mark }]. Words match when their stem (in the section's language) or the folded word is one of the
 * keys, or the word starts with a key (compounds such as "Schlafsackhülle").
 */
const hitTest = (keys, lang) => {
  const ks = new Set(keys);
  return (x) => ks.has(x.f) || ks.has(stem(x.f, lang)) || ks.has(stem(x.f, lang === "en" ? "de" : "en"));
};

/** The whole text as segments with every matched word marked (viewer). */
export function marks(text, keys, lang = "de") {
  const hit = hitTest(keys, lang);
  const out = [];
  let at = 0;
  for (const m of words(text).filter(hit)) {
    if (m.at > at) out.push({ text: text.slice(at, m.at), mark: false });
    out.push({ text: text.slice(m.at, m.end), mark: true });
    at = m.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: false });
  return out;
}

export function snippet(text, keys, lang = "de", { size = 240 } = {}) {
  const ws = words(text);
  const found = ws.filter(hitTest(keys, lang));
  let from = 0;
  if (found.length) {
    // the window with the most marks
    let best = 0, bestAt = found[0].at;
    for (const m of found) { const n = found.filter((x) => x.at >= m.at && x.end <= m.at + size).length; if (n > best) { best = n; bestAt = m.at; } }
    from = Math.max(0, bestAt - 60);
    const sp = text.lastIndexOf(" ", from); if (from > 0 && sp > from - 30) from = sp + 1;
  }
  let to = Math.min(text.length, from + size);
  const sp2 = text.indexOf(" ", to); if (to < text.length && sp2 > 0 && sp2 < to + 30) to = sp2;
  const out = [];
  if (from > 0) out.push({ text: "… ", mark: false });
  let at = from;
  for (const m of found) {
    if (m.at < from || m.end > to) continue;
    if (m.at > at) out.push({ text: text.slice(at, m.at), mark: false });
    out.push({ text: text.slice(m.at, m.end), mark: true });
    at = m.end;
  }
  if (at < to) out.push({ text: text.slice(at, to), mark: false });
  if (to < text.length) out.push({ text: " …", mark: false });
  return out;
}
