# CLAUDE.md · Mace Status

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/status/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs status` before pushing) are in the root `CLAUDE.md`. Class prefix `st-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Status" is a literal English string, never `t()`.

One page with four tiles over the monitoring tools of the NAS: **Uptime Kuma** (services up/down, 40-beat bars, uptime), **Speedtest Tracker** (latest down/up/ping and a history chart), **What's Up Docker** (containers with updates) and **AdGuard Home** (queries, blocked share, top lists). Pure browser client, no backend, no own container. Header summary pill: all fine / n need attention.

## Structure

- `js/data/sources.js`: `FETCHERS` kuma / speed / wud / dns, each via `getJson` (8 s timeout, `X-Requested-With`, `credentials: "omit"`). `loadAll(config, { transport, timeoutMs })` returns per source `{ state, data }`, `state` = `ok | unconfigured | insecure | offline | auth | error | loading`. One source failing never blocks the others. Takes a `transport` (fetch-compatible), so the mock runs the real code.
- `js/data/normalize.js` (pure, unit tested): `normalizeKuma`, `normalizeSpeed` (`toMbps`), `normalizeWud`, `normalizeDns`, `summarize`. Kuma beat status 0 down / 1 up / 2 slow(pending) / 3 paused.
- `js/data/mock.js`: `createMockTransport({ state })` answers the same endpoints under same-origin `/mock` (so it never trips mixed-content on https Pages). `?mock=1` (also `&state=empty|loading|offline|down`); `config.json` `"demo": true` forces it (Pages).
- `js/ui/*`: `header.js`, `cards.js` (the four tiles), `charts.js` (bars, line, share bar), `profile.js` (dark mode, language, connections form), `popover.js` (prefix `st`), `dom.js`. `js/main.js`: config, mock switch, store, refresh every 60 s and on tab focus.
- `js/settings.js`: all `localStorage` keys start with `st-`.

## Data and settings

- Addresses and credentials only in `localStorage` (`st-kuma-url`, `st-kuma-slug`, `st-speed-url`, `st-speed-key`, `st-wud-url`, `st-dns-url`, `st-dns-user`, `st-dns-pass`). `config.json` (gitignored, template `config.example.json`) only holds default addresses and `dashboardUrl`/`demo`; never a key or password (served without login).
- Red is used only for down/offline.

## Endpoints used (checked 2026-12-30)

Run through `sources.js` and the gateway against real containers: Uptime Kuma 2, Speedtest Tracker (hand-made result row, no real test), What's Up Docker 8 and AdGuard Home (no queries yet). When a service changes its answer, fix `normalize.js` + `mock.js` together.

- Uptime Kuma: `GET /api/status-page/<slug>` and `/api/status-page/heartbeat/<slug>` (needs a published status page with that slug; the login-protected API is not used).
- Speedtest Tracker: `GET /api/v1/results/latest` and `/api/v1/results?per_page=30` with `Authorization: Bearer <token>` (API token from the Speedtest Tracker user profile). `download`/`upload` are bytes per second, `download_bits`/`upload_bits` bits (`toMbps` prefers those). Kuma and Speedtest Tracker send UTC times without a zone (`utc()`).
- What's Up Docker: `GET /api/containers` (`updateAvailable`). **WUD 9 does not work yet:** it demands a login for every request and this tool sends none; use `getwud/wud:8`.
- AdGuard Home: `GET /control/stats` (Basic auth if set).
- Addresses in the profile: the gateway paths `/status/kuma`, `/status/speedtest`, `/status/wud`, `/status/adguard` (`gateway/Caddyfile`, GET and only the endpoints above; a new endpoint must be added there). Direct addresses need **CORS**, which Kuma does not offer, and https on an https dashboard; otherwise the tile shows "Offline". The tool tells https-dashboard-to-http-service (mixed content) apart (`insecure`).

## Tests

`node --test "tools/status/tests/*.test.mjs"` (normalizers, mock through the real sources, German dictionary: every `t()`/`tn()` string needs an entry, no unused ones) and `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs status [--shots DIR]`.

## Header logo

The header logo is `launcherLogo()` from `tools/shared/launcher.js`: it opens the tool overview (Dashboard tile, favorites, all tools, list from the dashboard's `np-apps`). There is no separate Home/Back-to-Dashboard button; do not add one.

## Interactive charts

Rules in root CLAUDE.md "Charts". A time picked on a heartbeat or a speed test (`pickAt`, store `at`) is what the services and speed cards show; Updates and DNS have no history and stay on now. Heartbeat bars have mouse/tap tooltips only (40 per service would flood the tab order).

## Browser Back
`backHistory()` from `tools/shared/history.js` (see root `CLAUDE.md`): Back closes an open sheet or dialog first, then goes to the previous view. Views route by hash already (`main.js`); `backHistory()` only adds the overlay part.

## Shared UI (Mace Design standards, see root `CLAUDE.md` "UI standards")

Profile menu = `profileMenu()` from `tools/shared/profile.js` (person, Dark Mode/Language, a section with this tool's settings, Switch Account/Log Out, version and notes in the footer; the demo shows the person "Dennis"). Dropdowns and date pickers are the Mace ones (`enhanceControls()` in `main.js`): keep using plain `<select>` / `<input type=date>` and read `.value` as before.

## Hero image (0.4.0)
`hero` in `js/main.js` (`heroImage()`, root `CLAUDE.md` "UI standards"). Open on the one page.
