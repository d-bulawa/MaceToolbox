// Automatic categorization (pure): suggests tags for a book from its metadata.
// Signals and weights: genre or folder path match 3, title/series match 2, publisher 2,
// description 1, short running time (< 75 min) 1 for kids' audiobooks. A tag needs a score of 3.
// Rules are data, so the user can add own lines (Import › Categorize, stored per browser):
//   Tag: keyword, keyword, …
// A keyword matches whole words, case-insensitive, umlauts folded (Hoerspiel = Hörspiel is NOT
// folded: write both). Tags are written into Audiobookshelf (media.tags), where the iOS app sees them too.

export const KIDS_TAG = "Kinder";
export const THRESHOLD = 3;

// Default vocabulary: German tags (the library is German), keywords German and English, because
// Audible/Google metadata often comes in English.
export const DEFAULT_RULES = [
  { tag: "Kinder", words: ["kinder", "kinderhörbuch", "kinderbuch", "children", "children's", "kids", "juvenile fiction", "bilderbuch", "gute nacht", "gutenacht", "einschlafen", "vorlesen", "pumuckl", "sams", "conni", "bibi blocksberg", "benjamin blümchen", "paw patrol", "feuerwehrmann sam", "die drei ??? kids", "das kleine gespenst", "räuber hotzenplotz", "petronella", "der kleine drache"], publishers: ["oetinger", "carlsen", "ravensburger", "arena", "loewe", "kosmos", "jumbo", "hörcompany kinder", "silberfisch", "igel records", "karussell"] },
  { tag: "Jugend", words: ["jugendbuch", "jugend", "young adult", "teen", "teens", "jugendliche"] },
  { tag: "Hörspiel", words: ["hörspiel", "hörspiele", "radio play", "full cast", "dramatized", "dramatised", "folge"], publishers: ["europa"] },
  { tag: "Krimi", words: ["krimi", "kriminalroman", "detektiv", "kommissar", "mord", "crime", "detective", "mystery", "die drei ???", "tkkg", "sherlock"] },
  { tag: "Thriller", words: ["thriller", "psychothriller", "suspense"] },
  { tag: "Fantasy", words: ["fantasy", "magie", "drachen", "zauberer", "elfen", "magic", "dragons", "wizard"] },
  { tag: "Science-Fiction", words: ["science fiction", "science-fiction", "sci-fi", "scifi", "weltraum", "raumschiff", "space opera", "dystopie", "dystopian"] },
  { tag: "Sachbuch", words: ["sachbuch", "ratgeber", "nonfiction", "non-fiction", "self-help", "business", "wirtschaft", "psychologie", "psychology", "wissenschaft", "popular science", "naturwissenschaft", "geschichte", "history", "politik", "politics", "gesundheit", "health"] },
  { tag: "Biografie", words: ["biografie", "biographie", "biography", "memoir", "autobiografie", "autobiography", "erinnerungen"] },
  { tag: "Humor", words: ["humor", "humour", "comedy", "satire", "kabarett", "lustig", "witzig"] },
  { tag: "Klassiker", words: ["klassiker", "classic", "classics", "weltliteratur"] },
  { tag: "Liebe", words: ["liebesroman", "romance", "romantik", "liebe"] },
];

const fold = (s) => String(s || "").toLocaleLowerCase("de");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = new Map();
function has(text, word) {
  let re = wordRe.get(word);
  // word boundaries that also work next to "?", umlauts and hyphens
  if (!re) { re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(word)}(?=$|[^\\p{L}\\p{N}])`, "u"); wordRe.set(word, re); }
  return re.test(text);
}

/** [{ tag, score, why: ["genre: Kinder", …] }] above the threshold, best first. Existing tags are skipped. */
export function suggestTags(book, rules = DEFAULT_RULES) {
  const genres = book.genres.map(fold);
  const path = fold(book.path || "").split("/").slice(0, -1).join(" / ");   // folders, not the file name
  const titleish = fold([book.title, book.subtitle, book.series].filter(Boolean).join(" · "));
  const desc = fold(book.description);
  const publisher = fold(book.publisher);
  const have = new Set(book.tags.map(fold));
  const out = [];
  for (const rule of rules) {
    if (have.has(fold(rule.tag))) continue;
    let score = 0;
    const why = [];
    const words = [fold(rule.tag), ...(rule.words || []).map(fold)];
    const g = genres.find((x) => words.some((w) => has(x, w)));
    if (g) { score += 3; why.push(`genre:${g}`); }
    const p = words.find((w) => has(path, w));
    if (p) { score += 3; why.push(`folder:${p}`); }
    const tt = words.find((w) => has(titleish, w));
    if (tt) { score += 2; why.push(`title:${tt}`); }
    const pub = (rule.publishers || []).map(fold).find((w) => has(publisher, w));
    if (pub) { score += 2; why.push(`publisher:${pub}`); }
    const d = words.find((w) => has(desc, w));
    if (d) { score += 1; why.push(`description:${d}`); }
    if (rule.tag === KIDS_TAG && score > 0 && book.duration > 0 && book.duration < 75 * 60 && !book.explicit) { score += 1; why.push("short"); }
    if (rule.tag === KIDS_TAG && book.explicit) score = 0;
    if (score >= THRESHOLD) out.push({ tag: rule.tag, score, why });
  }
  return out.sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag, "de"));
}

/** Own rules from text lines "Tag: word, word". Unparseable lines are returned in errors (1-based). */
export function parseRules(text) {
  const rules = [], errors = [];
  String(text || "").split(/\r?\n/).forEach((line, i) => {
    const s = line.trim();
    if (!s || s.startsWith("#")) return;
    const m = s.match(/^([^:]{1,40}):(.*)$/);
    const words = m ? m[2].split(",").map((w) => w.trim()).filter(Boolean) : [];
    if (!m || !m[1].trim() || !words.length) { errors.push(i + 1); return; }
    rules.push({ tag: m[1].trim(), words });
  });
  return { rules, errors };
}

/** Default rules plus own ones; an own rule with an existing tag adds its words to that tag. */
export function mergeRules(own) {
  const rules = DEFAULT_RULES.map((r) => ({ ...r, words: [...r.words] }));
  for (const r of own) {
    const hit = rules.find((x) => fold(x.tag) === fold(r.tag));
    if (hit) hit.words.push(...r.words); else rules.push({ tag: r.tag, words: [...r.words] });
  }
  return rules;
}

/**
 * Which tags to add to which books: [{ id, add: [tag], why }]. onlyUntagged = books without any tag
 * (new imports); since = only books added after this time (ms).
 */
export function planTagging(books, rules, { onlyUntagged = false, since = 0 } = {}) {
  const plan = [];
  for (const b of books) {
    if (onlyUntagged && b.tags.length) continue;
    if (since && (b.addedAt || 0) <= since) continue;
    const s = suggestTags(b, rules);
    if (s.length) plan.push({ id: b.id, title: b.title, add: s.map((x) => x.tag), why: s.flatMap((x) => x.why) });
  }
  return plan;
}
