// Persistent settings in localStorage, all keys start with gm-. Connection data (server address,
// Home Assistant token) lives here only, never in config.json or the repo.
//   gm-server, gm-token          games-api address (default /games-api) and the user's HA token
//   gm-favorites                 starred games (JSON array of store titles)
//   gm-view, gm-lib, gm-sort     grid|list, games|monitor|assets, "<column>|asc|desc"
//   gm-demo-redeemed             free games marked as redeemed in the demo
//   gm-demo-links                links added in the demo (the real ones are in games-api)
const PREFIX = "gm-";
export function get(key, fallback = null) { try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : v; } catch { return fallback; } }
export function set(key, value) { try { if (value == null || value === "") localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, String(value)); } catch { /* private mode */ } }
export function getJson(key, fallback = null) { try { const v = get(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } }
export const setJson = (key, value) => set(key, value == null ? null : JSON.stringify(value));
