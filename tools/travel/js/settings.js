// Persistent settings in localStorage, all keys start with tv-. Connection data (server address, Home Assistant
// token, Immich address and API key) lives here only, never in config.json or the repo.
const PREFIX = "tv-";
export function get(key, fallback = null) { try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : v; } catch { return fallback; } }
export function set(key, value) { try { if (value == null || value === "") localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, String(value)); } catch { /* private mode */ } }
export function getJson(key, fallback = null) { try { const v = get(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } }
export const setJson = (key, value) => set(key, value == null ? null : JSON.stringify(value));
