# CLAUDE.md · Mace Games

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/games/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs games` before pushing) are in the root `CLAUDE.md`. Class prefix `gm-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Games" is a literal English string, never `t()`. Card "Games" in group Media (was the HA dashboard `games-db` until 2026-12-19). Backend: `games-api/CLAUDE.md`.

## Purpose and history
Overview of all games and playtime from several libraries (Steam, PlayStation, Epic/GOG/Amazon through the Heroic launcher), with automatic metadata (IGDB: cover, genres, themes, rating, USK, summary) and the current free games (PS Plus, Epic, Steam, Amazon Luna). Until 2026-12-19 this lived in Home Assistant (repo `d-bulawa/HomeAssistant`: `scripts/gaming_*.py` as `command_line` sensors, `www/dashboards/games-dashboard-v3.html` in an iframe). Dennis' decision (Notion task "Extract from HA"): extract it, because HA was only cron + static file host and caused the problems (pip packages wiped by every HA Core update, 300 s sensor timeout forcing time-boxed IGDB, SMB share writes from the Windows PC, a design copy that drifted). The UI is a port of v3 into the Mace design; the header follows the Notion task "Adjust Header": tabs centered, sort and filter as round icon buttons on every width.

## Structure
- `index.html`, `css/gm.css` (tokens only; platform badges and USK colours from the chart tokens, USK badges in the official label colors, white/yellow/green/blue/red, Dennis 2027-01-02: the one exception to "red only for alerts").
- `js/main.js` app/state (store keys: `lib` games|monitor|assets, `view` grid|list, `sort`, `q`, `filters` Set, `genres` Set, `favOnly`, `filtersOpen`, `favs` Set, `data` = /api/library, `free` = /api/free, `phase`, `error`), reload every 10 min (library with ETag).
- `js/model/library.js` pure logic: `SORTS`, `FILTER_GROUPS`, `matches`, `comparator` (empty values last), `coverUrl` (IGDB cover → Heroic box art → Steam header), favorites (keyed by store title; a merged game counts if any of its titles is starred), `freeColumns`, `withRedeemed`.
- `js/data/api.js` (`httpTransport`, `ApiError` kinds unconfigured|insecure|offline|auth|empty|running|error), `js/data/mock.js` (48 well-known titles with invented hours, no covers, 6 invented free offers, 3 invented wishlist sales and 3 releases without app ids, 6 assets).
- `js/ui/header.js` (brand, centered `m-tabs`, search pill, filter/sort/view `m-circle`, avatar; ≤1380 px the tools move to a second row, phones: tabs own centered row), `guides.js` (section "Guides and Maps" of the details: online search, own links with their form), `views.js` (filter panel, grid in chunks of 240, list `m-table`, free, assets, empty/loading), `fit.js` (`tagLine()` one line of tags with "+X", `readMore()` text cut to three lines), `detail.js` (order set by Dennis 2027-01-02: age rating | platforms, Genres and Themes 50:50, summary preview, KPIs, Platforms, Guides and Maps last; favorite beside Close; own modal: `m-scrim` + `m-dialog`, bottom sheet on phones), `profile.js` (dark mode, language, sync state + "Sync Now", connection form).
- `js/i18n-de.js`: `DE` (UI) and `DE_GENRES` (IGDB genres/themes, used through `tg()`; kept apart because "Platform" is both a genre and a column).

## Data (from games-api, read-only in the tool except links and redeemed marks)
`/api/library`: `{updated, total_games, total_hours, total_assets, all_games[], fab_assets[]}`; a game: `title, platform ("Multiple" when 2+), platforms[], category ("Mixed"), categories[], playtime_hours (summed over platforms, max within one), last_played, cover_image_id, image_url, steam_appid, rating (0–10), age_rating (USK 0/6/12/16/18), genres, themes (comma strings), summary, release_date (dd/mm/yyyy), igdb_id, entries[]` (per store row, only when merged). `/api/free`: `{updated, count, new_count, items[], new_items[], errors[], wishlist}`, item `{id, store, title, systems, type free_to_keep|subscription_game|prime_game (Luna, label "With Prime"), url, availability}`. `wishlist` (Steam, see `games-api/CLAUDE.md`): `{sales[], releases[], total, error?}` or `{skipped}`; the Monitor tab shows them in its section "Wishlist" as "On Sale" (discount pill in accent, never red; price, struck-through old price, end date; new discounts with the New pill) and "Coming Soon" (date in Steam's precision: day with "in n days", month, quarter, year; pre-order). `wishlistOf()` / `daysUntil()` in `model/library.js`; thumbnails are the Steam header capsule via `cover()` (coloured fallback without app id, as in the demo). Notion tasks "Wishlist Discount" and "Wishlist Releases" (2026-12-21). Covers load straight from images.igdb.com / Steam / Epic CDNs (`referrerpolicy=no-referrer`).

**Monitor tab** (Dennis 2027-01-02, was "Free"): two sections, "Free Games" and "Wishlist". Free Games has one column per store (`FREE_STORES`, always all four, also when empty; 2 columns up to 1100 px, 1 on phones), head with logo (`ui/logos.js`, Simple Icons, CC0) and name. A game can be marked as redeemed (`app.setRedeemed`, shown at once, taken back on an error): `redeemed: [id]` in `/api/free`, `POST /api/redeemed`; it moves to the end of its column, is struck through and no longer counts as new.

`/api/links` (0.6.0, Dennis 2027-01-02: links to renowned guides and interactive maps): `[{id, game, url, label}]`, written by the tool (`saveLink`, `deleteLink`), stored in games-api. `game` is a store title, `linksOf()` in `model/links.js` shows a link on every game with that title (like favorites). Without a label the site's name stands for it. Links are shared by everyone who can sign in. The online search beside them opens Google in a new tab with `<title> game <words>` (`searchUrl()`; "game" keeps titles such as Control or Inside apart from the word); nothing is fetched into the tool.

## Settings (localStorage `gm-*`)
`gm-server` (default `config.serverUrl` or `/games-api`), `gm-token` (the user's HA long-lived token), `gm-favorites`, `gm-view`, `gm-lib`, `gm-sort`, `gm-demo-links`, `gm-demo-redeemed` (links and redeemed marks of the demo). Favorites of the old HA dashboard (`gameDashFavorites` on the HA origin) cannot be carried over (other origin). `config.json` (gitignored): `{dashboardUrl, serverUrl}` or `{demo: true}` (Pages).

## Not verified / open
- Never run against the real games-api with the real library (2026-12-19: only the sample data and the backend tests). Real covers, 1,800 games performance (chunked rendering) and the HA token path need a check at go-live.
- Trophies (PSN) are fetched by the backend but not shown; the old HA dashboard did not show them either.
- HA side after go-live (repo HomeAssistant, not done from here): remove the gaming `command_line` sensors, `script.games_sync_library`, `games_igdb_rematch`, the Windows task `HomeAssistant_HeroicExport`; point the `free_games_tracker` REST sensor at `games-api/api/free` (with an HA token header) if the iPhone notification for new free games should stay in HA.

## Tests
`node --test tools/games/tests/*.test.mjs` (model). `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs games --shots /tmp/shots`. Manual: `index.html?mock=1` (`&state=empty|loading|offline`).

## Browser Back
`backHistory()` from `tools/shared/history.js` (see root `CLAUDE.md`): Back closes an open sheet or dialog first, then goes to the previous view. Path `#/games|monitor|assets` (`main.js`; `free`, the name until 0.8.0, still works); the game dialog is a modal, so Back closes it.

## Shared UI (Mace Design standards, see root `CLAUDE.md` "UI standards")

Profile menu = `profileMenu()` from `tools/shared/profile.js` (person, Dark Mode/Language, a section with this tool's settings, Switch Account/Log Out, version and notes in the footer; the demo shows the person "Dennis"). Dropdowns and date pickers are the Mace ones (`enhanceControls()` in `main.js`): keep using plain `<select>` / `<input type=date>` and read `.value` as before. The search is the shared header search (filters the current library).

## Hero image (0.5.0)
`hero` in `js/main.js` (`heroImage()`, root `CLAUDE.md` "UI standards"). Open on every tab; the header has no own sticky rule any more (shared look), phones keep the second header row.
