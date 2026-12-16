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
export const num = (n, digits = 0) => Number(n || 0).toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const pct = (x, digits = 1) => Number(x || 0).toLocaleString(locale(), { style: "percent", maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** Plural helper: tn(count, singular, plural), both with {n}. */
export function tn(n, one, many) { return t(n === 1 ? one : many, { n: num(n) }); }

/** "12 May 2024" (or "May 2024" style for month only), locale aware. */
export function fmtDate(d, opts = { day: "numeric", month: "short", year: "numeric" }) {
  if (!d) return "";
  const x = new Date(`${d}T12:00:00`);
  return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString(locale(), opts);
}
/** "3 – 10 May 2024" */
export function fmtRange(from, to) {
  if (!from) return t("No Date");
  if (!to || to === from) return fmtDate(from);
  try {
    const f = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" });
    return f.formatRange(new Date(`${from}T12:00:00`), new Date(`${to}T12:00:00`));
  } catch { return `${fmtDate(from)} – ${fmtDate(to)}`; }
}
export function ago(ms, now = Date.now()) {
  const sec = Math.round((ms - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(sec, "second");
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86400), "day");
}
