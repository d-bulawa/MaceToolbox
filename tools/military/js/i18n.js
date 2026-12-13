// UI text is English (Title Case for labels); German comes from the dictionaries: the frame's (i18n-de.js) plus
// one per module (modules/<id>/i18n-de.js, registered by registry.js). Document contents (item names, templates,
// BAN rows) stay in their own language. Language and theme are shared with the dashboard (np-lang, theme-mode).
import { initLang, getLang, setLang, initTheme, applyTheme, setTheme } from "../../shared/prefs.js";
import { DE } from "./i18n-de.js";

export { initLang, getLang, setLang, initTheme, applyTheme, setTheme };

const dict = { ...DE };
/** Add a module's dictionary (exact English → German). */
export function addDict(d) { Object.assign(dict, d || {}); }

/** Translate an exact English string and fill {placeholders}. */
export function t(en, vars) {
  let s = (getLang() === "de" && dict[en]) || en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const locale = () => (getLang() === "de" ? "de-DE" : "en-US");
export const num = (n, digits = 0) => Number(n || 0).toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
/** Plural helper: tn(count, singular, plural), both with {n}. */
export function tn(n, one, many) { return t(n === 1 ? one : many, { n: num(n) }); }
/** 2027-03-01 → "1 Mar 2027" / "1. März 2027" */
export function date(iso, opts = { day: "numeric", month: "short", year: "numeric" }) {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(locale(), opts);
}
/** grams → "1.9 kg" / "250 g" */
export const kg = (g) => (g >= 1000 ? `${num(g / 1000, 1)} kg` : `${num(g)} g`);
