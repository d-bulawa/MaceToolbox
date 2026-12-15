// Persistent settings in localStorage (all keys start with ab-). Credentials live here too, never in
// config.json or the repo: ab-url, ab-auth ("key" | "password"), ab-key, ab-user, ab-pass.

const PREFIX = "ab-";

export function get(key, fallback = null) {
  try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : v; } catch { return fallback; }
}
export function set(key, value) {
  try { if (value == null || value === "") localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, String(value)); } catch { /* private mode */ }
}
export function getJson(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(PREFIX + key)); return v == null ? fallback : v; } catch { return fallback; }
}
export function setJson(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* private mode */ }
}

/** Map stored under one key, capped to the newest max entries (per-book reader modes). */
export function remember(key, id, value, max = 500) {
  const m = getJson(key, {});
  delete m[id];
  if (value != null) m[id] = value;
  const keys = Object.keys(m);
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) delete m[k];
  setJson(key, m);
}
export const recall = (key, id) => getJson(key, {})[id];

