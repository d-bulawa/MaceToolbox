# CLAUDE.md · games-api (Mace Games backend)

Loaded when you work in `games-api/`. Frontend: `tools/games/CLAUDE.md`. Python 3.12, standard library for the server (`server.py`), the pipeline `gaming_*.py` + `sync.py` taken over from Home Assistant on 2026-12-19 (repo `d-bulawa/HomeAssistant`, `scripts/gaming_*.py`; history and matching details there). Own small image (`Dockerfile`: `python:3.12-slim` + `requirements.txt` requests, PyYAML, psnawp-api); the code is mounted read-only (`./games-api` → `/app`), so a code change needs only a restart, a dependency change `docker compose up -d --build games-api`. Compose service `games-api`, port 8795, read-only, `./games-data` → `/data` (gitignored), through the gateway at `/games-api`. Starts as root with only CHOWN/SETUID/SETGID, takes over `/data` for `GAMES_UID`/`GAMES_GID` (= PUID/PGID) and drops privileges.

**Why Python and its own service:** the PlayStation library comes from `psnawp-api` (Python only) and the matching code (IGDB title variants, grouping) is proven; no per-user data, no writes from the browser, so nothing of family-api's document model fits.

## Pipeline (sync.py, every GAMES_SYNC_HOURS, default 2)
init (schema migrations, idempotent) → PSN fetch (`psn_library.json`) → import PSN → import Steam (Web API) → import Heroic (`heroic_library.json`, Epic/GOG/Amazon incl. FAB assets) → IGDB enrichment (time-boxed, `GAMES_IGDB_BUDGET` s, new rows first, misses retried after 14 days) → export `games_summary.json` (one entry per game, grouped by IGDB id or normalized title; FAB assets apart). A source without credentials is skipped (`skipped` in the result); PSN and IGDB failures are non-fatal (`status: partial`), any other step aborts with `status: error, step`. Free games (`gaming_free_games_tracker.py`, every GAMES_FREE_HOURS, default 6): PS Plus blog RSS, Epic promotions API, Steam search; diff against `seen_ids` (a failed store keeps its old ids so its games do not all show up as new next time). Result of each job in `status.json`.

## Data (`/data`, files 0600)
`games.db` (SQLite, one table `games`, key `(source, title, platform)`; **`edited = 1` rows are hand corrections that exist only in this file: back it up**), `overrides.yaml` (`igdb: {store title: igdb id | 0}`, pins matches, 0 = never look up), `psn_library.json`, `heroic_library.json`, `games_summary.json`, `free_games.json`, `igdb_token.json` (Twitch token cache), `status.json`. Migration from HA: copy `/config/games.db` and `/config/gaming_overrides.yaml` (→ `overrides.yaml`) into `./games-data/` before the first start; the JSON files are regenerated.

## API
`/api/health` (no auth: `{ok, auth, version, sources}`), `summary` (`{total_games, total_hours, total_assets, free_now, free_new, updated}` for the Homepage card), `library` (games_summary.json, ETag + gzip), `free` (without `seen_ids`), `status` (jobs: running, last, next; sources), `POST sync` (`?job=free` for the free-games run; 202, 409 while running). `POST /api/heroic`: upload of the Heroic export, only with `Authorization: Bearer GAMES_UPLOAD_TOKEN` (not an HA token; the Windows PC holds only this), entries rebuilt from a fixed field list (platform Epic|GOG|Amazon, https images only), sync starts within a minute.

## Auth
`GAMES_AUTH=homeassistant`: the caller's own HA long-lived token, checked with `GET {GAMES_HA_URL}/api/` (200 = valid), cached 10 min (rejections 1 min), 10 failures per IP and minute → 429. HA unreachable → 503 `code: ha-unreachable` (no emergency password: nothing here is urgent). `none` = dev/test only. CORS: `GAMES_ALLOWED_ORIGINS`; an Origin with the request's own host (gateway) is allowed without CORS headers, any other Origin gets 403.

## Windows PC (Heroic export)
`windows/heroic_export.ps1` reads the Heroic launcher's files (legendary metadata for Epic incl. FAB categories, `gog_library.json`, `nile_library.json`, play times from `store/timestamp.json`) and POSTs the export. Setup: copy the script to `C:\ProgramData\MaceGames\`, put the upload token into `C:\ProgramData\MaceGames\upload_token.txt`, scheduled task "MaceGames_HeroicExport" (daily and at logon): `powershell -NoProfile -ExecutionPolicy Bypass -File C:\ProgramData\MaceGames\heroic_export.ps1 -Url http://<nas>:8795`. Replaces the HA task `HomeAssistant_HeroicExport` and its SMB launcher. `-OutFile x.json` writes the file only (test).

## Settings
`GAMES_PORT` (8795), `GAMES_DATA_DIR`, `GAMES_AUTH`, `GAMES_HA_URL`, `GAMES_ALLOWED_ORIGINS`, `GAMES_UPLOAD_TOKEN`, `GAMES_SYNC_HOURS`, `GAMES_FREE_HOURS`, `GAMES_IGDB_BUDGET`, `GAMES_SCHEDULE` (off = no automatic runs, tests), `GAMES_MAX_UPLOAD_MB` (8), credentials `GAMES_STEAM_API_KEY`, `GAMES_STEAM_ID`, `GAMES_PSN_NPSSO` (~60 days, renew from the PSN cookie), `GAMES_IGDB_CLIENT_ID`, `GAMES_IGDB_CLIENT_SECRET`. Never commit them.

## Not verified (2026-12-19)
Not run against the live services from here (no network to Steam/PSN/IGDB/stores in the build session); the pipeline code is unchanged from HA except paths and secrets. Unverified: image build and psnawp-api version on the DS225+, HA token check against the real HA, the PowerShell upload (Invoke-RestMethod) from the gaming PC.

## Tests
`python3 -m unittest discover -s games-api/tests` (spawned server: auth none and homeassistant against a fake HA, export grouping on a hand-made games.db, ETag/gzip, CORS, Heroic upload whitelist and token, file mode). Manual run inside the container: `docker compose exec games-api python3 sync.py`, `python3 gaming_db_igdb_metadata.py --title "…" --dry-run`.
