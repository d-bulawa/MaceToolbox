# CLAUDE.md · Mace Lego

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/lego/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs lego` before pushing) are in the root `CLAUDE.md`. Class prefix `lg-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Lego" is a literal English string, never `t()`. Card "Lego" in group Lifestyle.

The Lego collection of a five-year-old (Dennis, 2026-12-27): look through the sets by tag, filter, group and sort them, open the official instructions **page by page, never as a spread**, find sets by words or by the number on the box and add them. **Child-proof: pictures before text.** Every action has a big icon (≥ 44 px, main actions far bigger), text is only the second line, nothing destructive is reachable without Grown-Up Mode.

## Structure

- `js/main.js`: app object, views and hash paths `""` | `favorites` | `built` | `add` | `set/<num>` | `build/<num>/<booklet>`, `trail` (pages before this one: `app.up(target)` goes back in the browser history when the target is on the way here, so closing a booklet and Back never loop).
- `js/model/` (pure, unit tested): `book.js` (document, `normSet`, `enrich`), `tags.js` (a set has several tags: every tag whose words are in name or theme, order = display order, the first gives color and drawn picture; `KNOWN` = tags Dennis named for a set; grown-ups change them and may type own ones, `tagId()`/`tagOf()`), `view.js` (filter, sort, group, search), `catalog.js` (search in the list of all sets), `pages.js` (leaves of a booklet, spread cutting).
- `js/data/`: `repo.js` + `sync.js` + `local.js` (device-first IndexedDB `mace-lego`, entry-wise merge as in Mace Military; second store `pdf` for booklets chosen from a file), `http.js` (`httpTransport` → `lego-api`; `directTransport` → no server), `mock.js` + `sample-pdf.js` (`?mock=1`, drawn booklets, some with double pages), `starter.js` (15 known sets with LEGO's booklet ids; `OWNED` = the 10 the collection starts with, #60419, #60317 and similar police sets).
- `js/ui/`: `collection.js`, `add.js` (number pad; `addKeys()`: number keys, numpad, Backspace, Delete do the same), `set.js`, `reader.js`, `pdf.js` (pdf.js wrapper), `picture.js` (box picture, else a drawn pile of bricks whose size follows the piece count), `profile.js`, `sheet.js`, `dom.js` (icons).
- `vendor/pdfjs/`: same build as Mace PDF.

## Data (`lego.json` in `lego-api`)

`{ schema: 1, sets: { "60419": { id, name, nameDe, year, pieces, age, theme, tags, img, books: [pdf ids], fav, built, added, updatedAt } } }`; removed sets are tombstones. `tags` holds ids (`police`, `ships`, …) or typed text; an entry without `tags` (before 0.4.0, with `cat`) gets its old category plus the tags from the words when it is read. The starting sets are added once: only when the collection never held a set, with a server only after a successful sync. Reading progress stays on the device (`lg-progress`: `"60419/1" → { leaf, of }`).

## Sources (server part: `family-api/lego.mjs`, see `family-api/CLAUDE.md`)

- **Set list and search** (Dennis 2026-12-27: search all sets by number or by the **German titles**): LEGO's own German instructions search (`/de-de/service/building-instructions/search-results?searchString=…&page=…`, 20 sets a page; it finds whole numbers only). The words are matched against the German title, the English one only counts for sets without; `nameIn()` shows the German title in both interface languages. On the public page the browser may not ask LEGO, so `scripts/build-lego-catalog.mjs` writes `catalog.json` in the Pages workflow: all sets from Rebrickable's free list (`sets.csv.gz`/`themes.csv.gz`, credited in the profile menu) plus German titles, box pictures and booklet ids from LEGO (`--titles`: every Monday; booklets at most 8 minutes then, 12 on a manual run, 1 on any other deploy, each set page once, new sets without booklets again; titles are taken over from the published file otherwise; never in the repo). `js/model/catalog.js` searches it on the device. At home `lego-api` asks LEGO live, Rebrickable fills in the pieces, beginnings of numbers, and everything while LEGO is away. Not used on purpose: Brickset's list of instructions (its robots.txt forbids automatic reading) and LEGO's internal search service (needs a key that is not ours).
- **No LEGO material in the repo or on the Pages site** (pictures and booklets are LEGO's); the profile menu says it is not a LEGO product. The hero and card pictures are Dennis' own.
- **Without a server** (GitHub Pages, `config.json` `"storage": "local"`): the collection lives in the browser. Pictures and booklet covers (320 × 205, there is no bigger one) come from LEGO by `<img>`. **LEGO refuses to let the browser read its PDFs and pages (no CORS)**, so page by page needs `lego-api` or a file a grown-up chose (`app.opens(id, book)`). A booklet that does not open shows its cover in the reader, the arrows, swiping and the number button cycle through all booklets of the set, with "Open at LEGO" below. **Choosing a booklet file and its explanation only show in Grown-Up Mode** (set page and reader, Dennis 2026-12-29). A chosen booklet gets its first page as preview (`app.thumb()`, stored next to the PDF as `thumb:60419/1`) wherever LEGO's cover is missing. A set in the collection without any booklet carries a quiet crossed-out booklet (`noBooklets()`, card and set page); search results do not, because their booklets may just not be read yet. The button to the instructions always says "BUILD"/„BAUEN“.
- Checked in a real browser on 2026-12-27: CORS (blocked), pictures and covers (load), the JSON in LEGO's search and set pages (`__NEXT_DATA__`, read by `parseSearchPage`/`parseSetPage`). **Not verified:** `lego-api` against LEGO from the home network, and whether real booklets hold double pages.

## Reader

`leavesOf()` cuts a PDF page in the middle when an inner page is about twice as wide as the cover (0.7 → 1.4); Grown-Up Mode has a button to force or stop it per booklet (`lg-split-<num>-<book>`). One leaf at a time, arrows, swipe, arrow keys, magnifier (2.2×, then the finger scrolls), pinch and Ctrl + wheel up to 5× (`zoomTo`: only the page grows; `touch-action` without `pinch-zoom` keeps the browser from zooming the interface), the screen stays on (`keepAwake()` from `tools/shared/awake.js`), neighbors drawn ahead, at most 8 megapixels per canvas. The last page leads to the next booklet or to the star ("Built"). The reader is a view (`data-np-route`), not an overlay.

## Deliberate deviations from the UI standards

- Phones keep the tab icons and hide the tab text (elsewhere the other way round): the child finds the tabs by picture.
- The tags stand as big picture buttons below the title, in addition to filter, sort and group in `viewBar()`; the menus there have icons (`viewBar` options take a third element, a function returning a node).
- Big pictures (Dennis 2026-12-27): three sets per row (`.lg-grid`, pictures 4:3), two up to 900 px and on phones, where three would make them smaller; the search results next to the number pad fit as many as are at least 260 px wide.
- The row with title, filter, sort and group sticks below the header (Dennis 2026-12-29, as in Mace Meals). When the big tag pictures have scrolled away, small ones take the place of the title in it (`data-stuck`): two sets of buttons, so its height never changes and nothing jumps; `.lg-list` has a minimum height so a short list does not push the row away. Grouped by tag, a set stands in the group of each of its tags.
- Sort, group and filter labels stay as small text for grown-ups.

## Settings and keys

`localStorage` `lg-server` (default `config.serverUrl` or `/lego-api`), `lg-token` (own HA long-lived token), `lg-grown`, `lg-sort`, `lg-group`, `lg-closed`, `lg-progress`, `lg-split-*`. `config.json` (gitignored, template `config.example.json`): `dashboardUrl`, `serverUrl`, `storage: "local"`, `demo`.

## Tests

`?mock=1` with `&state=empty|loading|offline|auth|nopdf`. `node --test tools/lego/tests/*.test.mjs` (model, starting sets, `lego.mjs` with a fake internet), `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs lego`.
