---
name: new-tool
description: Build a new own tool for the Mace Toolbox (tools/<name>/) in the shared design and wire it into the dashboard. Use when the user wants a new tool/app/UI for the dashboard.
---

# New Mace tool

Goal: a tool that looks and behaves like the others and costs little context. Do not read the other tools' code
wholesale: copy the skeleton named below and read only the files named here.

The rules themselves are in the root `CLAUDE.md` ("UI standards", "Own tools"); this file is the order of work and the
checklist. Where the two differ, the root `CLAUDE.md` wins: follow it and correct this file in the same PR.

Two names: `<folder>` = folder under `tools/`, hero image, screenshot (`family`); `<slug>` = card name in lowercase,
special chars → `-`, for card image and icon (`family-tree`). Often the same, not always.

## 1. Read (only this)
- Root `CLAUDE.md`: "Tool registry" (which tools exist and what they offer: reuse them, e.g. Mace Home storage pins or Mace PDF form filling, instead of rebuilding), all of "UI standards", the bullets "Own tools" and "Tool icons", "Design system".
- The design system artifact `project/README.md` for the component classes (`m-*`).
- `tools/status/` (the smallest tool: `index.html`, `js/main.js`, `js/ui/header.js`, `js/ui/profile.js`) as the skeleton. For more, only the matching part of: `tools/health` (tabs in the header, routed by hash), `tools/military` (list pages with view tools, alerts, Add button, own data with sync), `tools/travel` (full-width working area with Full Screen).
- The usage comment at the top of each `tools/shared/*.js` you use.
- Nothing from `tools/family` or `tools/meals` unless the new tool reuses their data model.

**Ask Dennis early for the three pictures** (he makes them; build on with the fallback meanwhile and say what is missing):
hero (1920 × 500 px, dark, motif near the middle or right), round orange icon, card image (1280 × 640, name and icon baked in on the left).

## 2. Create `tools/<folder>/`
- `index.html`: viewport meta, pre-paint theme script, preload of the hero, `../design/tokens.css`, `../design/bundle.css`, own `css/<prefix>.css`, `<script type="module" src="js/main.js">`, all own files with `?v=<version>`; favicon `../../images/icons/<slug>.png`. Paths always relative (GitHub Pages).
- `css/<prefix>.css`: free class prefix of two letters (taken: `grep -rhoE "^\.[a-z]{2,3}-version" tools/*/css | sort -u`). Colors, radii, shadows and spacing only from `var(--…)` in `tools/design/tokens.css`; a missing token goes into `tools/design/tokens.json` (then `node scripts/sync-design.mjs --write`), never as a literal. No own header sizes, page `max-width`, dark colors or scrollbars: they come from `bundle.css`.
- `js/`: plain ES modules, no build. Data behind an interface with a **mock implementation** reachable by `?mock=1` (and `&state=empty|loading|offline`), so the tool can be tested without a backend.
- UI text: English Title Case in US spelling, German in `js/i18n-de.js` (exact English → German). The title ("Mace <Name>" in header and `document.title`) is a literal English string, never `t()`. No emoji, no `alert/confirm/prompt`, red only for real errors.
- Version: `js/version.js` (`VERSION`, starts at `0.1.0`, `?v=` in `index.html` in step) and the small `<prefix>-verbadge` bottom right (copy from status: `main.js` and CSS). Bump it with every change to the tool.
- `PREFIXES` in `tools/shared/account.js`: add the tool's `localStorage` prefix, so Log Out also forgets its stored token.
- `config.example.json` (add the real `tools/<folder>/config.json` to `.gitignore`).
- `CLAUDE.md` of the tool: registry pointer first (copy it from another tool), then structure, data model, gotchas, test commands.

### Shared parts every tool uses
| Part | How |
|---|---|
| Start | `enhanceControls()`, `backHistory()` (with `{read, apply}` unless views route by hash), `initLang()`, `initTheme()` |
| Hero image | `heroImage({ src: "../../images/heroes/<folder>.webp", focus })`, `hero.set("full")`, `hero.attach(header)`, `hero.space` after the header; `hero.toStart()` on a new view; `"slim"` for editors, detail pages with their own picture and full-height views. Until the picture exists leave `heroImage` and its preload out (plain header) |
| Page width | `m-main` on `main` and on banner/toolbar hosts |
| Boxes side by side | `m-cols` on the grid, `m-col` on columns with several boxes, `m-stick` for content that stays in sight: all columns end on the same line |
| Header | `.m-header`; left `launcherLogo(logo, { current: "<Card Name>", dashboardUrl })`, no Home button; center tabs with icons; right save/sync state, search, bell, tool buttons, primary button, avatar |
| Profile menu | the avatar (`paintAvatar`) opens `profileMenu()`; the tool's options as `settings`, storage and demo hints as `notes`, `wipe` when data is kept on the device. No other settings menu |
| Popovers, sheets | `popover.js` (bottom sheet with a working grip on phones); own sheets need `sheetGrip()` + `sheetDrag()`, `aria-modal="true"` and close on Escape |
| Rounded lists that scroll | class `m-scrollbox` (popovers, dialogs and cards do it themselves), the scrolling body at the round bottom of a dialog `m-scrollend`: the scrollbar stays inside the corners |
| A view that covers the whole window (reader, player, own full screen) | `html:has(<view>) { scrollbar-gutter: auto; }` in the tool CSS: `bundle.css` keeps the room of the page scrollbar free so nothing shifts, such a view gives it back |

### Use when the tool has it
| Has | Use | Never |
|---|---|---|
| Search | `headerSearch()`, bound per view | search field on the page |
| "Add …" | `headerAdd()`, bound per view | button on the page or floating |
| Alerts | `headerAlerts()` (bell) | counters or dots on tabs |
| Lists with filter, sort, group | `viewBar()`, `foldState`/`foldGroup` in the title line | text buttons spread over the page |
| Second level of views | `m-seg m-subnav` in `m-subnavwrap`, title in `m-pagehead`; filter chips with `m-glass` | grouping on the second level, values in the header |
| Map, plan, graph, tree | full-width working area: `m-herofill` and `hero.fill(el)`, `fullScreen()`, dot matrix (`m-viewport`/`m-dots`), details to the right (bottom sheet on phones) | details on top of the area |
| Something undoable | `undoKeys()`, `undoHint()` | undo/redo buttons |
| Tags or categories | `tagPicker()` | comma-separated text field |
| Any chart | `tools/shared/chart.js`: `mark()`/`scrub()` (tooltip per value), one `crossFilter()` per view with `m-xf` chips, `areaPath()`/`barFill()`/`m-bar` gradients, `CHART_ORDER` | chart without tooltip or cross-filter, flat fill, own tooltip |
| Value with a history (key figure, list row) | `sparkline()` | number alone |
| Canvas or 3D | colors read from the tokens, redrawn on theme change | fixed colors |
| Unsaved edits | save state in the header only while unsaved, `beforeunload` warning | permanent "Saved" |
| Something read or followed for a long time | `keepAwake()` while it is open | own wake lock code |
| Change log | `logName()` for the person | a name field |

### Persistent data
Prefer the existing backend: a collection in `family-api/server.mjs` (`DOC` table and its check, see `family-api/CLAUDE.md`), a service in `docker-compose.yml`, the `/<name>-api/*` route in `gateway/Caddyfile` with its `…_API_UPSTREAM`, variables in `.env.example`, the data folder in `.gitignore`. Data never goes under `tools/` (served without login); addresses and tokens only in `.env` or the tool's own `localStorage` keys.

## 3. Integrate into the dashboard
- Card in `config/services.yaml` (group that fits, alphabetical, English description, name without "Mace"), `href: /tools/<folder>/index.html`; group names must match `settings.yaml`. KPIs via `customapi` on `/api/summary`, with sample values in `SAMPLE` of `scripts/build-demo.py`.
- `config/custom.js`: `I18N.de` entries for the card's texts; card name in `CONFIG.titledImages` (picture with the name in it) and `CONFIG.toolIcons` (icon exists).
- Pictures: `images/tiles/<slug>.webp` (until then an `.svg` placeholder), `images/icons/<slug>.png` via `python3 scripts/build-icons.py <sheet>.png <slug>` (until then favorites show a crop of the card image and the header the Toolbox logo), `images/heroes/<folder>.webp`.
- `OWN` in `tools/shared/launcher.js`, so the tool menu knows it before the dashboard was opened once. The menu always shows the English tool name of the title "Mace <Name>", never a translation; if the card is named differently, add it to `CONFIG.menuNames` too.
- Public demo, only with invented sample data or local mode: `href_of` in `scripts/build-demo.py`; in `.github/workflows/tools-pages.yml` the `paths`, the `cp` line, the demo `config.json`, the removal of `tests/` and, with a backend, its data folder in the safety net.
- Docs in German: section in `docs/HANDBUCH.md` (plus table of contents), a row in the README section "Die Tools" with `docs/screenshots/<folder>.webp` (sample data only).

## 4. Verify before pushing
```bash
node scripts/sync-design.mjs                       # tokens in sync
NODE_PATH=$(npm root -g) node scripts/check-tools.mjs <folder> --shots /tmp/shots   # lint + light/dark × desktop/phone
```
A missing file fails the check; while Dennis' icon is pending, its 404 is the only one allowed. Look at the screenshots and compare them with another tool. Also scroll once (hero turns into the header backdrop, sub-tabs stick below it), press Back in every view and with a sheet open, and switch to German. A shared module change needs `check-tools.mjs` for all tools.

## 5. Finish
- Root `CLAUDE.md`: row in "Tool registry", the tool's `CLAUDE.md` in the list "Tools have their own `CLAUDE.md`" and, with a backend, the compose service in "Architecture".
- `node scripts/bump-version.mjs minor "New tool <Name>"` before committing (the pre-commit hook would only add a patch).
- Open the PR and merge it.
- A step here was missing, wrong or outdated? Correct this file in the same PR.
