# CLAUDE.md · Mace Audiobooks

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/audiobooks/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs` before pushing) are in the root `CLAUDE.md`. Class prefix `ab-`, version in `js/version.js` (bump with `?v=` in `index.html`).

Audiobook player as a pure browser client for **Audiobookshelf** (ABS). ABS is the only data source and store: library, covers, chapters, progress, listening stats, tags, and the iPhone/Android apps. No own database and no own backend; the container is the official ABS image under compose profile `audiobooks`, reached through the gateway at `/audiobookshelf` (same origin, so no CORS). Card "Audiobooks" in group Media (replaced the placeholder card "Audiobookshelf", carried over by `renamedServices`).

## Structure

- `js/data/abs-client.js`: `AbsClient` (all HTTP), `AbsError.kind` = `unconfigured | insecure | offline | auth | forbidden | notfound | server`. Takes a `transport` (fetch-compatible), so the mock runs the same code. `signed(path)` adds `?token=` for `<audio>`/`<img>` (they cannot send headers).
- `js/data/mock-server.js`: `createMockAbs({ state })` → `{ base, transport, coverUrl }`, a fake ABS 2.39.0 (same JSON shapes) with 36 invented books (covers drawn on a canvas, no reds), 6 progress entries, multi-file books for the merge list, untagged books for the categorizer, uploads, a 3.5 s m4b task. `?mock=1&state=empty|loading|offline|auth`; `config.json` `"demo": true` forces it (Pages). `js/data/mock-audio.js`: silent engine whose clock just runs (no audio files shipped).
- `js/data/normalize.js`: ABS JSON → `Book { id, libraryId, folderId, path, title, subtitle, author, authorLF, narrator, series, seriesSeq, genres, tags, description, publisher, year, explicit, duration, numAudioFiles, numChapters, addedAt, updatedAt, hasCover, chapters }`, progress, session `{ id, tracks: [{ start, duration, url, mime }], chapters, currentTime, duration }`, user `{ isAdmin, canUpdate, canUpload, progress }`.
- `js/logic/*` (pure, unit tested): `playback.js` (track at time, chapter at time, chapters derived from tracks when a book has none, prev/next chapter, speeds), `sleep.js` (sleep timer: minutes / end of chapter / end of book, 10 s fade, +5 min, retarget after a seek), `catalog.js` (search with umlaut folding and German article skipping, status, tag/genre filters, sort, Continue Listening, facets, kids filter), `categorize.js` (rule-based tag suggestions, own rules, tagging plan), `import.js` (group picked files/folders into upload jobs Author/Series/Title, DRM refusal, merge candidates, sizes), `time.js`.
- `js/engine.js`: real engine, one `<audio>` playing one track at a time. `js/player.js`: controller (session, tracks back to back, chapter state, sync, sleep timer, Media Session for lock screen and headphone buttons) writing `store.player`.
- `js/ui/*`: `header.js` (tabs Library/Import), `library.js` (Continue Listening, toolbar, chips, cover grid), `book.js` (#/book/<id>: facts, Play/Resume, finished toggle, tags with suggestions, chapters), `player-ui.js` (mini player fixed at the bottom; full player #/player with chapter scrubber, ±15/30 s, chapter skip, speed, sleep timer, chapter list), `import.js` (#/import), `profile.js` (dark mode, language, kids mode, library choice, address for the phone apps, connection), `labels.js`, `popover.js` (prefix `ab`).
- `js/main.js`: config, connection, store, routes `#/`, `#/book/<id>`, `#/import`, `#/player` (overlay; Esc/back closes), auto-tagging after each load. `js/settings.js`: every `localStorage` key starts with `ab-`.

## Data and settings

- Credentials only in `localStorage`: `ab-url` (default `config.absUrl` or `../../audiobookshelf`), `ab-auth` (`key` | `password`), `ab-key`, `ab-user`, `ab-pass`. Never in `config.json` (served without login). `config.json` (gitignored, template `config.example.json`): `absUrl`, `dashboardUrl`, `kidsTag` (default `Kinder`), `demo`.
- Per browser: `ab-view` (search, sort, status, tag, genre), `ab-library`, `ab-rate`, `ab-sleep` (last choice), `ab-last` (book shown in the mini player after reload; its session opens on Play), `ab-kids`, `ab-autotag` + `ab-autotag-since`, `ab-rules` (own categorize rules), `ab-device`.
- Best practice: an ABS API key (Settings › API Keys, created by an admin for a user). Password login works too (access token only in memory, 1 h; on 401 we log in again).

## Audiobookshelf API (checked against 2.39.0, image `advplyr/audiobookshelf:2.39.0`, 2026-12-15)

All endpoints below were called against a real 2.39.0 with generated sample audio (m4b with chapter marks, multi-file mp3), and the tool itself was run against it in Chromium (play mp3 and m4b, resume, sync, upload, merge, tags). Do not add endpoints without checking them the same way.

- Base path: ABS serves under `/audiobookshelf` (`ROUTER_BASE_PATH`, default since 2.13); plain `/api/…` also answers. `contentUrl` of tracks comes **without** the base path (`/api/items/<id>/file/<ino>`), so prefix the configured base.
- Auth: `Authorization: Bearer <API key or access token>`; GET also accepts `?token=` (used for audio and covers). `POST /login` `{ username, password }` with header `x-return-tokens: true` → `user.accessToken` (+ `refreshToken`). No CORS headers by default: always go through the gateway.
- `GET /api/me` (`type` root/admin/user, `permissions.update|upload|delete`, `mediaProgress[]` with `libraryItemId, currentTime, duration, progress, isFinished, lastUpdate`), `GET /api/libraries` → `{ libraries: [{ id, name, mediaType, folders: [{ id, fullPath }] }] }` (we use `mediaType: "book"` only).
- `GET /api/libraries/<id>/items?limit=0&minified=1` → `{ results, total }` (limit 0 = all). Minified items have `media.metadata.{title, authorName, authorNameLF, narratorName, seriesName ("Name #2"), genres, publisher, description, explicit}`, `media.{tags, duration, numAudioFiles, numChapters, coverPath}`, no chapters. `GET /api/items/<id>?expanded=1` adds `media.chapters [{ id, start, end, title }]`, `audioFiles`, `tracks`.
- Cover: `GET /api/items/<id>/cover` (404 when `coverPath` is null; we show a gradient placeholder then).
- Play: `POST /api/items/<id>/play` `{ deviceInfo: { clientName, deviceId }, mediaPlayer: "html5", forceDirectPlay: true, supportedMimeTypes }` → session `{ id, audioTracks: [{ index, startOffset, duration, contentUrl, mimeType }], chapters, currentTime, duration, playMethod (0 = direct) }`. Multi-file books: one track per file, `startOffset` on the book time line, chapters per file when the files have none. `currentTime` is the saved position (resume).
- Sync: `POST /api/session/<id>/sync` `{ currentTime, timeListened, duration }` → `OK`, updates the user's progress immediately (checked via `/api/me`); `POST /api/session/<id>/close` same body. Opening a new session for the same item closes the old one. `PATCH /api/me/progress/<itemId>` `{ isFinished, currentTime, duration }` for the finished toggle.
- Tags: `PATCH /api/items/<id>/media` `{ tags: [...] }` → `{ updated, libraryItem }` (full replace of the tag list; also `metadata.genres`). Needs the update permission.
- Match: `POST /api/items/<id>/match` `{ provider: "audible.de", overrideDetails: false }` → `{ updated, libraryItem }` or `{ warning: "No audible.de match found" }` (shape from the source; **a real hit is unverified**, the test container had no internet).
- Import: `POST /api/upload` multipart `library`, `folder`, `title`, `author`, `series`, files as `0`, `1`, … → `OK`; ABS creates `<folder>/<author>/<series>/<title>/` and **adds the item a few seconds later** (the UI polls by folder name, because ABS may take the title from the files' ID3 tags instead of the folder; the upload "Gute Nacht Igel" became title "Teil 1"). 409 if the folder exists. `POST /api/libraries/<id>/scan` (admin). `POST /api/tools/item/<id>/encode-m4b` (admin) starts the M4B encoder; the task shows in `GET /api/tasks` (`action: "encode-m4b"`, `data.libraryItemId`) and **disappears when done**; then ABS rescans and the item has one m4b with chapters. Originals are moved to `/metadata/cache/items/<id>/` (lost when the cache is purged). We merge one book at a time to spare the DS225+.

## Notion tasks (all built in 0.1.0)

- **Sleep Timer**: minutes (5–90), end of chapter, end of book; 10 s fade-out, +5 min, off; badge in the mini player. iOS ignores `audio.volume`, so the fade does nothing there (stop still works).
- **Audiobook Import**: NAS folder + Scan; upload of files or whole folders (drag and drop or picker; grouped Author/Series/Title, several m4b in one folder = several books, `Author - Title` file names split); mass conversion = ABS M4B encoder over a checklist of multi-file books. DRM files (aax, aaxc, aa, m4p) are refused with a hint. **Audible**: files are DRM-protected; removing DRM is not allowed in Germany (§ 95a UrhG), so the tool never does it; Audible is used as metadata source (Fetch Metadata = match `audible.de`). **Spotify**: streaming-only inside the Spotify app, no download/export, so no import (stated in the UI; no Spotify API used). **Apple Books**: purchases usually DRM; DRM-free m4b works.
- **Categorization**: `categorize.js` suggests German tags (Kinder, Jugend, Hörspiel, Krimi, Thriller, Fantasy, Science-Fiction, Sachbuch, Biografie, Humor, Klassiker, Liebe) from genre/folder (3), title/series (2), publisher (2), description (1), short length for kids (1); threshold 3; explicit books never get Kinder. Own rules per browser. Applied on the book page (suggested chips), in Import › Categorize (plan with removable chips, Apply), and automatically after each load for books added since the switch was turned on (`ab-autotag`). Tags go into ABS, so its apps and filters see them.

## Kids, Music Assistant, HomePod

- Kids mode (profile, per browser) shows only books with the kids tag and hides Import. It is a convenience filter; a real limit is a separate ABS user with tag-based access (ABS user settings › tags).
- **Music Assistant has an Audiobookshelf provider** (audiobooks, podcasts, progress sync both ways, ABS ≥ 2.19; MA docs note that old-style tokens may stop working on ABS 2.26+, so give MA an API key). So HomePods (AirPlay players in MA) can play the same books with shared progress. Not built here: a "Play on speaker" button would hand over through Mace Music's MA connection; the MA item URI for ABS books is unverified.

## Tests

```bash
node --test "tools/audiobooks/tests/*.test.mjs"                       # logic + German dictionary coverage
NODE_PATH=$(npm root -g) node scripts/check-tools.mjs audiobooks --shots /tmp/shots
```

Against a real ABS (as done for 0.1.0): `docker compose --profile audiobooks up -d audiobookshelf` (or `docker run advplyr/audiobookshelf:2.39.0`; the ghcr.io image host may be blocked, Docker Hub works), `POST /init` `{ newRoot: { username, password } }`, create a Books library on `/audiobooks`, create an API key (`POST /api/api-keys` `{ name, expiresIn: 0, isActive: true, userId }`), generate sample audio with ffmpeg (sine + `;FFMETADATA1` chapters), serve the repo and proxy `/audiobookshelf` to the container from one origin.

## Header logo

The header logo is `launcherLogo()` from `tools/shared/launcher.js`: it opens the tool overview. There is no separate Home/Back-to-Dashboard button; do not add one.

## Hero image (0.3.0)
`heroImage()` (root `CLAUDE.md` "UI standards"), created once in `main.js`: full on Library and Import, slim (header backdrop only) on a book, which has its own cover.

## Browser Back
`backHistory()` from `tools/shared/history.js` (see root `CLAUDE.md`): Back closes an open sheet or dialog first, then goes to the previous view. Views route by hash already; the full player carries `data-np-route` so it is not treated as an overlay.

## Shared UI (Mace Design standards, see root `CLAUDE.md` "UI standards")

Profile menu = `profileMenu()` from `tools/shared/profile.js` (person, Dark Mode/Language, a section with this tool's settings, Switch Account/Log Out, version and notes in the footer; the demo shows the person "Dennis"). Dropdowns and date pickers are the Mace ones (`enhanceControls()` in `main.js`): keep using plain `<select>` / `<input type=date>` and read `.value` as before. The search is the shared header search (filters the library; from another view it returns to the library).
