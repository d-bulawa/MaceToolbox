// The tags of a set: what a child sees in the picture, not LEGO's theme names; a set has as many as fit (Dennis
// 2026-12-29: 60129 is Polizei, Dieb and Boot). The tags below have a picture and are found in the words of name and
// theme (English and German); grown-ups change them on the set's page and may type tags of their own (stored as text).
// The order is the display order; the first tag of a set gives its color and drawn picture.
import { DE } from "../i18n-de.js";

export const TAGS = [
  { id: "police", label: "Police", color: 3, words: /polic|polizei|prison|jail|gef[aä]ngnis/ },
  { id: "crook", label: "Crook", color: 5, also: "crooks thief robber diebe ganove räuber", words: /crook|robber|burglar|thief|bandit|prison|jail|\bchase\b|\bdieb|ganove|r[aä]uber|\bgauner|gef[aä]ngnis|[uü]berfall|ausbruch|verfolgungsjagd/ },
  { id: "fire", label: "Fire", color: 1, words: /\bfire(?!work|fl)|feuer(?!werk)/ },
  { id: "space", label: "Space", color: 4, words: /\bspace|rocket|lunar|\bmoon|\bmars\b|galax|star wars|astronaut|raumfahrt|raumschiff|rakete|\bmond|weltraum|weltall/ },
  { id: "planes", label: "Plane", color: 7, also: "planes flugzeuge helicopter hubschrauber", words: /plane(?!t)|airport|helicopter|\bjet\b|flugzeug|hubschrauber|flughafen/ },
  { id: "trains", label: "Train", color: 5, also: "trains züge", words: /\btrain(?!ing|er)|railway|\btram\b|(?<!an|auf|ab|um)zug\b|eisenbahn|bahnhof/ },
  { id: "ships", label: "Boat", color: 2, also: "boats ships schiffe boote", words: /(?<!space|star|air)ship\b|boat|submarine|\bferry|yacht|pirate|(?<!raum|luft)schiff|boot\b|f[aä]hre\b|pirat/ },
  { id: "animals", label: "Animal", color: 6, also: "animals tiere", words: /animal|\bdogs?\b|\bcats?\b|horse|dino|jurassic|\bzoo|farm|jungle|\btier|\bhunde?\b|katze|pferd|bauernhof|dschungel/ },
  { id: "heroes", label: "Hero", color: 4, also: "heroes helden", words: /ninja|marvel|batman|spider|super hero|avengers|minecraft|mario|sonic|harry potter|castle|knight|dragon|ritter|burg\b|drache/ },
  { id: "cars", label: "Car", color: 1, also: "cars autos", words: /\bcars?\b|truck|\brac(e|ing|er)\b|speed champions|tractor|excavator|digger|\bbus\b|motorcycle|vehicle|auto(?!mat)|(?<!b|p)laster|bagger|traktor|motorrad|kran\b/ },
  { id: "houses", label: "House", color: 6, also: "houses häuser", words: /house|\bhome\b|\bshop\b|school|hospital|city center|modular|caf[eé]|haus\b|laden\b|schule|krankenhaus/ },
];
/** Sets without any tag: a group and a button of their own, never stored. */
export const OTHER = { id: "other", label: "More", color: 3 };
const byId = new Map([...TAGS, OTHER].map((x) => [x.id, x]));
/** Only where nothing else fits: whole themes. */
const WEAK = [["cars", /technic/], ["houses", /friends|stadt/]];
/** What the words do not tell: tags Dennis named for a set. */
const KNOWN = { 60129: ["police", "crook", "ships"] };
export const MAX_TAGS = 12;

export function autoTags(s) {
  if (KNOWN[s.id]) return [...KNOWN[s.id]];
  const text = `${s.name || ""} ${s.nameDe || ""} ${s.theme || ""}`.toLowerCase();
  const found = TAGS.filter((x) => x.words.test(text)).map((x) => x.id);
  return found.length ? found : WEAK.filter(([, re]) => re.test(text)).map(([id]) => id).slice(0, 1);
}

/** → { id, label, color, icon, own? } for a stored tag; own = typed by a grown-up, its text is not translated. */
export function tagOf(id) {
  const x = byId.get(id);
  if (x) return { ...x, icon: x.id };
  return { id, label: id, own: true, icon: "tag", color: ([...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 7) + 1 };
}
/** Typed text → what is stored: the id of a tag with a picture (by its English or German name), else the text. */
export function tagId(text) {
  const v = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 24).trim(), low = v.toLowerCase();
  if (low === OTHER.id) return "";
  return TAGS.find((x) => [x.id, x.label.toLowerCase(), DE[x.label].toLowerCase()].includes(low))?.id || v;
}
export const cleanTags = (list) => {
  const out = new Map();
  for (const x of list) { const id = typeof x === "string" ? tagId(x) : ""; if (id && !out.has(id.toLowerCase())) out.set(id.toLowerCase(), id); }
  return [...out.values()].slice(0, MAX_TAGS);
};
export const mainTag = (s) => tagOf(s.tags[0] || OTHER.id);
export const hasTag = (s, id) => (id === OTHER.id ? !s.tags.length : s.tags.includes(id));
/** Tags used by these sets in display order: those with a picture, own ones by name, "More" last. */
export function usedTags(sets) {
  const own = [...new Set(sets.flatMap((s) => s.tags))].filter((id) => !byId.has(id)).sort((a, b) => a.localeCompare(b));
  return [...TAGS.map((x) => x.id), ...own, OTHER.id].filter((id) => sets.some((s) => hasTag(s, id)));
}
/** The words a search finds the tags of a set by, in both languages. */
export const tagWords = (s) => s.tags.map((id) => { const x = tagOf(id); return x.own ? x.label : `${x.label} ${DE[x.label]} ${x.also || ""}`; }).join(" ");
