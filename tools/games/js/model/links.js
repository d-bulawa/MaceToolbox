// Links of a game (guides, interactive maps) and the online search for it. No DOM.
import { titlesOf } from "./library.js";

/** What was typed as a complete http(s) address, or "" if it is none. "mapgenie.io/x" gets https://. */
export function normalizeUrl(text) {
  const s = String(text || "").trim();
  const full = s.includes("://");
  let u;
  try { u = new URL(full ? s : `https://${s}`); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return "";
  return full || u.hostname.includes(".") ? u.href : "";
}

export function linkHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** A link belongs to a store title, so it shows on the merged game whichever of its titles comes first. */
export function linksOf(links, g) {
  const titles = new Set(titlesOf(g));
  return (links || []).filter((l) => titles.has(l.game));
}

/** Google search for the words with the game as context. "game" keeps titles such as "Control" apart from the word. */
export function searchUrl(g, words) {
  const title = String(g.title).replace(/\([^)]*\)/g, " ").replace(/[™®©]/g, "");
  const q = `${title} game ${words}`.replace(/\s+/g, " ").trim();
  return `https://www.google.com/search?${new URLSearchParams({ q })}`;
}
