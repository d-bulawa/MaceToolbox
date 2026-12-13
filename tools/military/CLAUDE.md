# CLAUDE.md · Mace Military

Loaded when you work in `tools/military/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs military` before pushing) are in the root `CLAUDE.md`. Class prefix `mi-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Military" is a literal English string, never `t()`. Settings keys in `localStorage` start with `mi-`. Card "Military" in group Lifestyle, visible, in the Pages demo with sample data only (issued items from `js/data/ban-set.js`, no person data).

Reservist toolbox for Dennis (single user, sign-in with his Home Assistant token like `family-api`). A frame with modules (tabs). The full spec has four stages; **stage 1 is built** (frame, Equipment, Checklists). Stages 2–4 are planned below; build them each in its own session.

## Security (binding, from Dennis)

- **No classified material (Verschlusssachen).** Classified documents, also VS documents found freely on the internet, are never stored or uploaded. Every import checks text and markings (`js/model/markings.js`: VS-NfD, "Nur für den Dienstgebrauch", VS-Vertraulich, GEHEIM, CUI, FOUO, SECRET/CONFIDENTIAL/RESTRICTED in capitals, NOFORN, LES, US "Distribution Statement" B–F and "Distribution authorized to …"; Statement A and UNCLASSIFIED pass), holds hits in quarantine and asks; the mandatory checkbox "Contains no classified material" must be ticked before anything is kept. **The tool is a hint, not legal advice**: a missing hit does not mean a document is free to store; the user decides and is responsible. In stage 1 the BAN import is the only import; stages 2+ must use the same check for every document.
- **Personal data** (name, rank, personnel number, address, contacts, unit, dates, places) is sensitive: only in the backend (`military-api`, `./military-data`), never under `tools/` or in the repo, never in logs (the server logs no entry contents), store only what is needed. Sample data holds no person data (the issued item list of a real BAN, everything else invented).
- **No content to external AI services** without an opt-in per document (default off), always showing what is sent (stage 3).
- **Issued equipment:** from the BAN only the item list is kept (name, quantity, item number/size as key); the parser drops every personal line (name, rank, personnel number, unit, address, signature, sums), and the PDF pages are discarded right after parsing. The PDF itself is never uploaded.

## Structure

- `index.html`, `css/mi.css` (base copied from Mace Guns with `gn-` → `mi-`), `config.example.json` (`apiUrl`, `homeApiUrl`, `dashboardUrl`; `config.json` is gitignored, `{"demo": true}` on Pages), `vendor/pdfjs` (copy of `tools/money/vendor/pdfjs`), `data/defaults.json`.
- `js/main.js`: the frame. Params `?mock=1&state=empty|loading|offline|auth`; `config.json` `demo:true` acts like mock. Loads `data/defaults.json`, builds transport (`data/http.js` or `data/mock.js`), device store, repo and the Mace Home link; routes `#/<module>/<rest>` (also `?tab=`); `app` = { repo, kit, homeLink, transport, route, go, catName, categories, toast, snack, remove (delete with Undo), reconnect, wipeDevice }. Resyncs on `online` and when the page becomes visible. `window.__mi` for tests.
- `js/registry.js`: **module register** (contract in its header comment). A new module = folder `js/modules/<id>/` with `module.js` + `i18n-de.js` and one line in `MODULES`. Frame dictionary `js/i18n-de.js`, helpers `js/i18n.js` (`t`, `tn`, `num`, `date`, `kg`).
- `js/ui/`: `dom.js` (`h`, icons), `popover.js`, `sheet.js` (sheet on phones, dialog on desktop), `snack.js` (Undo), `forms.js` (stepper, select, armed buttons that act on the second tap, focus keeping), `photos.js`, `header.js` (brand with `launcherLogo`, tabs with badges, sync button, avatar), `syncpop.js` (sync state, conflicts with Keep Other Version / Dismiss, Sync Now, the https note), `profile.js` (dark mode, language, server, token, Mace Home server, Remove Data From This Device).
- `js/model/` (pure, tested): `kit.js` (sections, normalize*), `items.js` (deadlines, places tree, weights, search, `exercisesOf`), `checklist.js` (matching and checklist logic), `ban.js` (BAN parser and import proposal), `markings.js` (quarantine check), `ids.js`.
- `js/data/`: `local.js` (IndexedDB `mace-military`, store `state`, key `main`; memory fallback), `http.js`, `mock.js`, `sample.js` (demo kit), `ban-set.js` (issued item list of the demo), `sync.js` (merge), `repo.js` (device first + sync), `errors.js`.
- `js/home/link.js`: Mace Home storage pins (`list()`, `create()`), http and mock.
- `js/import/pdf-text.js`: pdf.js text with positions per page.
- `js/modules/equipment/`: `list.js` (filters, deadline notice, groups by category or place, columns Name/Quantity/Storage/Exercises), `item-form.js`, `exercises.js` (badge modal), `places.js`, `import.js` (BAN).
- `js/modules/checklists/`: `overview.js` (upcoming/past), `checklist.js` (one checklist), `templates.js` (template editor).
- `js/modules/knowledge/`: `module.js` (routes `#/knowledge`, `/add`, `/view/<docId>/<page>`), `kb.js` (app-level index service: loads the page texts from the device cache or the server, builds the index, `addNow` after an upload, re-indexes on tag changes), `search.js` (search field, filters document/tag/language, hits with marked snippet and page, library with edit sheet and delete with undo; exports `Q`, the last query), `upload.js` (multi-file upload with progress and Cancel, markings quarantine with per-file release, duplicate check by name+size, mandatory "Contains no classified information"), `viewer.js` (pdf.js page in Original mode plus the page text with the search words marked, Text mode, pager, arrow keys).
- `js/search/` (pure, tested): `text.js` (fold, words, light stemmers `stemDe`/`stemEn`, stopwords, `guessLang`, `sections` (≤1400 chars, never across pages), `textPages` for text files), `fuzzy.js` (OSA Damerau-Levenshtein, `allowedTypos`: ≤3 letters 0, ≤6 letters 1, else 2), `engine.js` (`createIndex`, `snippet`, `marks`).

## Data model (`kit`, document of `/api/kit`)

```
{ schema: 1,
  items:      { [id]: { id, name, category, qty, condition: new|good|worn|defective, weight (g), origin: issued|private,
                        deadlines: [{ id, label, due: YYYY-MM-DD }], notes, photo (file id), placeId, tags, banKey, updatedAt } },
  places:     { [id]: { id, name, kind: room|cabinet|shelf|box|backpack|bag|vehicle|other, parentId, storageRef: { kind: "home-pin", id, name } | null, updatedAt } },
  templates:  { [id]: { id, name, note, positions: [Position], updatedAt } },
  checklists: { [id]: { id, templateId, title, date, note, positions: [Position], checks: { [posId]: { on, at } }, updatedAt } },
  files:      { [id]: { id, name, type } },
  docs:       { [id]: { id, title, kind: pdf|text|md, name, size, fileId (original on the server), textId (page texts
                        as JSON file), pages, sections, emptyPages, lang: de|en, tags, noClassified: true,
                        markings (codes the user released), addedAt, updatedAt } } }
Position = { id, name, category, qty, required, match: [words], itemIds: [item ids], extra? }
```
Deleted entries are tombstones `{ id, deleted: true, updatedAt }`. Ids are stable (`newId(prefix)`), so a place keeps its id when renamed and Mace Home links stay valid. Categories, templates and abbreviations are **data** in `data/defaults.json` (category names are English and reach `t()`; the German names are in `js/i18n-de.js`). Templates are copied into the kit once (`seedTemplates`, only when the kit never had any and the first sync succeeded, so an offline start never overwrites the server's templates); after that they are the user's to edit.

Default templates (Dennis gave no item lists; I wrote typical ones, editable): Biwak, KLF/IGF, Schulschießen, Formaldienst, Wache, Streife, Häuserkampf, ABC. Abbreviations confirmed by Dennis: BAN = Bekleidungs- und Ausrüstungsnachweis, KLF/IGF = Körperliche Leistungsfähigkeit / Individuelle Grundfertigkeiten, RDL = Reservistendienstleistung, DVag = Dienstliche Veranstaltung.

## Storage and sync (offline)

- **Device first**: the whole kit lives in IndexedDB; every change is applied and stored on the device at once, marked pending, and synced (`repo.change/remove/restore`). Works offline (ticking, notes, items).
- **Merge** (`data/sync.js` `mergeKit`): per entry the newer `updatedAt` wins; checklists merge their ticks per position by the tick's `at`, so ticking on two phones never loses a tick. A pending local entry that lost to a newer server entry becomes a **visible conflict** (sync popover: keep the other version or dismiss). Save = PUT with `If-Match`; on 409 the server copy is merged and saved again (3 tries).
- Changes made while a sync runs stay pending (`during`), and `sync()` while one runs waits for it.
- **Service Worker / installable page: not built.** Browsers allow a Service Worker only on https (or localhost). Until the LAN has https (planned: Tailscale Serve in front of the gateway) the tool degrades: data stays available in IndexedDB, but the page itself needs a connection to load. When https exists, add `sw.js` (cache the app shell and `vendor/`, network first for `/military-api`) and a manifest; the sync popover already shows a note when the page is not on https.

## Mace Home link (storage pins)

A place may point to a Mace Home storage pin: `storageRef { kind: "home-pin", id, name }`; the link is shown only when set. In the place sheet: **Pick Pin** (list from `home-api` `/api/house` `storage`) or **Create Pin in Mace Home**: adds `{ id, name, kind, from: "military" }` to `house.storagePending` (PUT with If-Match, retry on 409, user "Mace Military"); Mace Home lists it in Place Pins as "Waiting to Be Placed" and keeps the id when it is placed (see `tools/home/CLAUDE.md`). Home's address: `mi-home-url` (default `/home-api` on https, else `:8792`), same HA token. The house document is only read for its pins; nothing else of it is kept.

## BAN import

`modules/equipment/import.js` → `import/pdf-text.js` → `model/markings.js` (quarantine) → `model/ban.js`. **Layout known since 2026-12-13** (Dennis's real BAN 2024, a scan with an OCR text layer, "Persönliches Bekleidungskonto" of the Bundeswehr Bekleidungsmanagement; the PDF is private and never in the repo): every page repeats a person block (PK, Name, Dienststelle, Status, barcode) above the table; columns **ASD-Nr.** (OCR often reads "ASO-Nr."; label stored as "ASD-Nr.") | **Bezeichnung** (size repeated at the end) | **Größe** (cut to 8 characters) | Ausgabegrund (empty) | **Ausgabe** (= quantity) | Verluste (Austragung) (two-line header; Dennis: ignore). The helmet row carries a barcode with a serial under it; the last page is the declaration with signature. Parser rules (`ban.js`): header names below; cells of the header's neighbour lines become extra columns (so losses never reach the quantity); rows are below the header, following pages reuse the columns; person/sum/signature/footer lines dropped (`NOT_ITEM`); wrapped name lines joined only if they hold lowercase letters (barcode and serial never join); `splitSize` takes the size off the name (also with OCR dots instead of commas, doubled size cells, "n.a."/"OHNE"/"ALL SIZE" = no size) and keeps the full size from the name; `fixItemNo` turns an OCR digit in the letter place back (`050308430` → `05030B430`); a row with a valid item number (`ITEM_NO`, 5 digits + letter + 3 digits) but an unreadable quantity is kept as 1 with `unsure` (preview: warning notice and "Not readable, please check"; an unsure quantity never overwrites a stored one). Older generic tables (Bezeichnung/Benennung + Anzahl/Menge, VersNr/NSN, Größe) still work. No header → clear error "unknown layout" (no guessing). Every row is matched by `banKey` (item number, else name + size): new → add, same → skip, changed quantity → update, similar name → link; the preview lets the user correct name, quantity and action. A re-import of the same BAN changes nothing. On the real scan: 98 rows, 11 with unreadable quantity, some OCR typos in names ("Slrickmütze", "8w Modell") to correct in the preview. Category of new items: `guessCategory`, the **longest** matching hint of `categoryHints` wins. Test layout: `tests/ban-synth.mjs` `synthRealBan` (invented person data). The **demo's issued items are the item list of that BAN** (`js/data/ban-set.js`, cleaned names, item list only, Dennis allowed it: standard set of an assigned reservist).

## Equipment list columns (Dennis)

Name (Bezeichnung), Quantity (Anzahl), Storage (Lagerung), Exercises (Übungen). Exercises shows a badge with the number of checklists the item was added to (by `itemIds` or matching); the badge opens a modal listing them with **Add to Exercise** (adds the item as an extra optional position, `addItemTo`).

## Checklists

From a template for a date: each position is compared with the stock (`positionStatus`): Not in Stock, Too Few, Deadline Passed (defective items do not count), Soon; ticking (`m-checklist`, rows 64 px for gloves), Packed / Required Open / Weight / Packed Weight, the place of the matched items ("In Kiste 3"), "Missing Last Time" (the previous checklist of the same template had it unticked), Print (print stylesheet), Untick All, delete with undo.

## Knowledge (stage 2a, 0.3.0)

Dennis chose "uploads and search first" (2026-12-13). **Built**: own uploads (PDF, `.txt`, `.md`, up to `MILITARY_MAX_FILE_MB`, default 100). The browser reads the text (pdf.js per page; text files cut into pages of 3000 chars), checks it with `markings.js` (a hit = quarantine, the file is only added when the user ticks "It is not classified, add it anyway"; the released codes are kept in `doc.markings`), then the mandatory checkbox "Contains no classified information" enables Add. Scans without text are refused with a clear message (no OCR); pages with almost no text are counted in `emptyPages` and shown. Stored on the server: the original (file id) and the page texts as a JSON file (`{ pages: [...] }`); on the device: page texts in IndexedDB `mace-military-texts` (store `texts`, key = textId), so search works offline for every document once loaded. The PDF itself is fetched for the viewer (not cached yet).

**Search engine: own code, not a library.** MiniSearch's fuzzy search is plain Levenshtein (its design doc: a transposition costs 2 edits) and FlexSearch has no edit distance at all (only phonetic encoders), so neither meets "Buchstabendreher = one error". `engine.js` is an inverted index over sections with BM25 and these matches per query word: exact 1, stem .9 (DE and EN stems), abbreviation .85 (both ways, from `defaults.json` `abbreviations`), prefix .6 (≥3 letters), compound part .55 (German compounds: "Schlafsack" finds "Sack" only as part), typo .5 (OSA distance via `allowedTypos`; never onto stopwords, so "night" does not match "nicht"). All words must match (AND); if no section has all, the sections with the most words come back and the UI says so. Filters: document, tag, language. Hits carry the matched keys so snippet and viewer mark exactly what matched (typos included).

**Still open** (stage 2b and later): Komga as source (tag "military", keep text/page refs/link, no copy), Paperless later, bookmarks and notes with tags, "Save for Offline" for the PDF itself plus an offline overview, user-editable abbreviation list (now only `defaults.json`), language per section (now per document).

## Stages still to build

2b. **Knowledge, rest**: see the open list above.
3. **AI summary with sources**: only from search hits, every statement with doc+page, unsupported statements hidden, no answer without hits. Providers behind an interface with order and health check: PC with RTX 4080 Super (Ollama/llama.cpp, not always on), small CPU model on the NAS (measure, write the numbers here), online service only with opt-in per document. Show who answered; propose (not silently build) a queue for later answers.
4. **Further modules** (each its own session): Forms (master data only in the backend, templates with field mapping, text sheet export until Mace PDF can fill forms), Pocket Cards (offline, printable double-sided), Address Book and organigram (sparse personal data).

## Tests

- `node --test tools/military/tests/*.test.mjs`: model (stock matching, checklist logic, weights, deadlines, places), BAN parser on synthetic pages (`ban-synth.mjs`: header, person block, sums, page break, re-import), markings (quarantine and Statement A passing), sync (merge, tick merge, conflicts, tombstones, repo offline/online), i18n (every UI string has a German entry, placeholders match), server (spawns `family-api/server.mjs` with `MACE_COLLECTION=military`, auth none: summary, If-Match/409, shape check, files = photos/PDF/text only, a kit with docs), search (`search.test.mjs`: stems, plural, typos, swapped letters, abbreviations both ways, compounds, stopwords, filters, AND/partial, sections, snippet/marks).
- `NODE_PATH=$(npm root -g) node tools/military/tests/e2e.mjs [shots dir]`: Playwright walk-through with `?mock=1` (list, filters, item add/edit/delete+undo, places and Mace Home pins, exercises badge modal, BAN import with generated PDFs: normal, quarantined, unknown layout, re-import; checklist create/tick/print, templates, Knowledge: sample docs, search with swapped letters and typos, viewer page and arrow keys, upload of a PDF + Markdown + a VS-NfD PDF (quarantine), search in the new PDF, offline state, German, phone dark).
- `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs military --shots /tmp/mshots`.
