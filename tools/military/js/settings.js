// Persistent settings in localStorage, all keys start with mi-. Connection data (server addresses and the
// Home Assistant token) lives here only, never in config.json or the repo.
const PREFIX = "mi-";
export function get(key, fallback = null) { try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : v; } catch { return fallback; } }
export function set(key, value) { try { if (value == null || value === "") localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, String(value)); } catch { /* private mode */ } }
