// UI text is English (Title Case for labels); German comes from i18n-de.js (exact English → German).
// Language and theme are shared with the dashboard through np-lang and theme-mode.

import { initLang, getLang, setLang, initTheme, applyTheme, setTheme } from "../../shared/prefs.js";
import { DE } from "./i18n-de.js";

export { initLang, getLang, setLang, initTheme, applyTheme, setTheme };

/** Translate an exact English string and fill {placeholders}. */
export function t(en, vars) {
  let s = (getLang() === "de" && DE[en]) || en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const locale = () => (getLang() === "de" ? "de-DE" : "en-US");
export const num = (n) => Number(n || 0).toLocaleString(locale());

/** Plural helper: tn(3, "{n} Audiobook", "{n} Audiobooks"). */
export function tn(n, one, many) { return t(n === 1 ? one : many, { n: num(n) }); }

/** Date like "Dec 6, 2026" / "6. Dez. 2026". */
export function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" });
}

/** Duration label: "8 h 13 min", "45 min" / "8 Std. 13 Min.". */
export function fmtDur(sec) {
  const total = Math.max(0, Math.round((Number(sec) || 0) / 60));
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return t("{m} min", { m });
  return m ? t("{h} h {m} min", { h, m }) : t("{h} h", { h });
}
