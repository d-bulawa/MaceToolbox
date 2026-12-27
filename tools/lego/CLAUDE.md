# CLAUDE.md · Mace Lego

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/lego/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs lego` before pushing) are in the root `CLAUDE.md`. Class prefix `lg-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Lego" is a literal English string, never `t()`. Card "Lego" in group Lifestyle.

The Lego collection of a five-year-old (Dennis, 2026-12-27): look through the sets by category, filter, group and sort them, open the official instructions **page by page, never as a spread**, find sets by words or by the number on the box and add them. **Child-proof: pictures before text.** Every action has a big icon (≥ 44 px, main actions far bigger), text is only the second line, nothing destructive is reachable without Grown-Up Mode.

## Structure

- `js/main.js`: app object, views and hash paths `""` | `favorites` | `built` | `add` | `set/<num>` | `build/<num>/<booklet>`, `trail` (pages before this one: `app.up(target)` goes back in the browser history when the target is on the way here, so closing a booklet and Back never loop).
- `js/model/` (pure, unit tested): `book.js` (document, `normSet`, `enrich`), `categories.js` (category from the words in name and theme, **first match wins, order matters**; a grown-up can override it), `view.js` (filter, sort, group, search), `catalog.js` (search in the list of all sets), `pages.js` (leaves of a booklet, spread cutting).
- `js/data/`: `repo.js` + `sync.js` + `local.js` (device-first IndexedDB `mace-lego`, entry-wise merge as in Mace Military; second store `pdf` for booklets chosen from a file), `http.js` (`httpTransport` → `lego-api`; `directTransport` → no server), `mock.js` + `sample-pdf.js` (`?mock=1`, drawn booklets, some with double pages), `starter.js` (15 known sets with LEGO's booklet ids; `OWNED` = the 10 the collection starts with, #60419, #60317 and similar police sets).
- `js/ui/`: `collection.js`, `add.js` (number pad), `set.js`, `reader.js`, `pdf.js` (pdf.js wrapper), `picture.js` (box picture, else a drawn pile of bricks whose size follows the piece count), `profile.js`, `sheet.js`, `dom.js` (icons).
- `vendor/pdfjs/`: same build as Mace PDF.

## Data (`lego.json` in `lego-api`)

`{ schema: 1, sets: { "60419": { id, name, nameDe, year, pieces, age, theme, cat, img, books: [pdf ids], fav, built, added, updatedAt } } }`; removed sets are tombstones. The starting sets are added once: only when the collection never held a set, with a server only after a successful sync. Reading progress stays on the device (`lg-progress`: `"60419/1" → { leaf, of }`).

## Sources (server part: `family-api/lego.mjs`, see `family-api/CLAUDE.md`)

- **Set list and search** (Dennis 2026-12-27: search all sets by number or words): Rebrickable's free `sets.csv.gz`/`themes.csv.gz` (free for any use, credited in the profile menu), made small by `compactCatalog()` and searched **on the device** by `js/model/catalog.js` (names are English; German finds the category words: "Polizei", "Feuerwehr"). On the public page it is `catalog.json`, written by `scripts/build-lego-catalog.mjs` in the Pages workflow (every deploy and every Monday, falls back to the last published file; never in the repo); at home `lego-api` serves `/api/lego/catalog` and looks up numbers too new for the list at LEGO. Not used on purpose: Brickset's list of instructions (its robots.txt forbids automatic reading) and LEGO's internal search service (needs a key that is not ours). Set page and booklets: LEGO's public building instructions page, `https://assets.prod.dbix.i.lego.com/pdf/<num>/<id>.pdf`.
- **No LEGO material in the repo or on the Pages site** (pictures and booklets are LEGO's); the profile menu says it is not a LEGO product. The hero and card pictures are Dennis' own.
- **Without a server** (GitHub Pages, `config.json` `"storage": "local"`): the collection lives in the browser, the search covers all sets, but the booklet ids are known only for `starter.js`: any other set opens LEGO's own page, and a grown-up can keep the downloaded booklets on the device (`app.booklets(set)` counts them, `fileButton` in `set.js`); box pictures and covers are loaded from LEGO by `<img>`; the PDF is tried directly and needs LEGO's CORS permission. If it fails the reader offers LEGO's own page and "Choose the Booklet" (file kept on this device, then page by page).
- **NOT verified** (the hosts are blocked in the build container): CORS of LEGO's PDFs, hot-linking of the pictures, the raw HTML of LEGO's page against `parseSetPage`, Rebrickable's download, and whether real booklets hold double pages. Check on the first real run.

## Reader

`leavesOf()` cuts a PDF page in the middle when an inner page is about twice as wide as the cover (0.7 → 1.4); Grown-Up Mode has a button to force or stop it per booklet (`lg-split-<num>-<book>`). One leaf at a time, arrows, swipe, arrow keys, magnifier (2.2×, then the finger scrolls), wake lock, neighbors drawn ahead, at most 8 megapixels per canvas. The last page leads to the next booklet or to the star ("Built"). The reader is a view (`data-np-route`), not an overlay.

## Deliberate deviations from the UI standards

- Phones keep the tab icons and hide the tab text (elsewhere the other way round): the child finds the tabs by picture.
- The categories stand as big picture buttons below the title, in addition to filter, sort and group in `viewBar()`; the menus there have icons (`viewBar` options take a third element, a function returning a node).
- Sort, group and filter labels stay as small text for grown-ups.

## Settings and keys

`localStorage` `lg-server` (default `config.serverUrl` or `/lego-api`), `lg-token` (own HA long-lived token), `lg-grown`, `lg-sort`, `lg-group`, `lg-closed`, `lg-progress`, `lg-split-*`. `config.json` (gitignored, template `config.example.json`): `dashboardUrl`, `serverUrl`, `storage: "local"`, `demo`.

## Tests

`?mock=1` with `&state=empty|loading|offline|auth|nopdf`. `node --test tools/lego/tests/*.test.mjs` (model, starting sets, `lego.mjs` with a fake internet), `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs lego`.
