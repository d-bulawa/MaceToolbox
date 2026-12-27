// All LEGO sets for the public page, searched on the device while typing: by LEGO's German titles (Dennis 2026-12-27);
// only sets LEGO has no instructions for keep the English title of Rebrickable's list. The file is written by compactCatalog() in family-api/lego.mjs:
//   { date, themes: ["City · Police", …], sets: [[id, name, year, pieces, theme index, picture, German title, LEGO's picture, [booklet ids]], …] } newest first
import { categoryOf, catOf } from "./categories.js";
import { DE } from "../i18n-de.js";

const IMG = "https://cdn.rebrickable.com/media/sets/";
const LEGO_IMG = "https://imageresizer.prod.dbix.i.lego.com/legocdn/live/cdn/cs/catalog/assets/";
const fold = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");

/** → search(q) → [set]: the exact number first, then sets with every word in the title, then by theme or category. */
export function catalogSearch({ themes = [], sets = [] }) {
  const rows = sets.map(([id, name, year, pieces, theme, img, nameDe = "", box = "", books = []]) => {
    const set = { id, name, nameDe, year, pieces, theme: themes[theme] || "", books, img: box ? LEGO_IMG + box : img ? IMG + img : "" };
    set.cat = categoryOf(set);
    const label = catOf(set.cat).label;
    return { set, name: fold(nameDe || name), all: fold(`${nameDe || name} ${set.theme} ${label} ${DE[label] || ""}`) };
  });
  return (q, max = 200) => {
    const words = fold(q).replace(/#/g, " ").split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const exact = [], byName = [], rest = [];
    for (const { set, name, all } of rows) {
      let inName = true, ok = true;
      for (const w of words) {
        if (/^\d+$/.test(w) && set.id.startsWith(w)) continue;
        if (name.includes(w)) continue;
        inName = false;
        if (!all.includes(w)) { ok = false; break; }
      }
      if (ok) (set.id === words[0] ? exact : inName ? byName : rest).push(set);
    }
    return [...exact, ...byName, ...rest].slice(0, max);
  };
}
