# CLAUDE.md · Mace Travel

> **Other Mace tools:** which tools exist, their state (Pages demo vs. NAS live, nothing is NAS live yet) and what they offer each other (Mace Home storage pins, Mace PDF form filling, Komga via Library, …) is in the root `CLAUDE.md`, section "Tool registry". Check it before planning an integration or saying a tool does not exist; when this tool's version or integrations change, update its row there.

Loaded when you work in `tools/travel/`. Repo-wide rules (tokens only from `tools/design`, UI text English + German dictionary, `node scripts/check-tools.mjs travel` before pushing) are in the root `CLAUDE.md`. Class prefix `tv-`, version in `js/version.js` (bump with `?v=` in `index.html`). The title "Mace Travel" is a literal English string, never `t()`. Card "Travel" in group Lifestyle.

A scratch map of the world (Dennis, 2026-12-16): unvisited land is gold foil, visited places are scratched free in the colour of the person who was there (several people: diagonal stripes of their colours). One layer per person, shown or hidden by the chips above the map (all on by default, hidden ids per browser in `tv-hidden`). "Scratch By" City | Region | Country (`tv-level`). Visits come from the visit dialog or automatically from Immich photos of the linked people. Views: Map (place panel on click), Trips (journeys by year), Statistics (fun facts).

## Structure

- `data/` (built by `scripts/build-travel-geo.mjs`, instructions at its top; never edited by hand): `countries.topo.json` (Natural Earth 50m admin-0, id = ISO alpha-2; N. Cyprus → CY, Somaliland → SO, Siachen → IN; props `n`, `de`, `ct` continent), `regions.topo.json` (10m admin-1 simplified to 4 %, id = `adm1_code`, props `n`, `de`, `c` country; loaded only for region mode, place search and lookups), `cities.json` (~7300 populated places `[name, iso2, region, lat, lon, pop]`), `facts.json` (mledoze/countries, ODbL: area, languages ISO 639-3, currencies, UN member). Attribution line in the profile popover.
- `vendor/geo.min.js`: d3-geo 3.1.2 + topojson-client 3.1.0 (ISC), bundled once with esbuild (`export { geoPath, geoNaturalEarth1, geoContains, … } from "d3-geo"; export { feature, mesh } from "topojson-client"`).
- `js/model/` (pure, unit tested in `tests/model.test.mjs`): `travel.js` (document shape, normalize, visible visits), `geo.js` (data loading, projection, names via Natural Earth/Intl, `countryAt`/`regionAt`/`nearestCity`/`nearestRegion`/`locatePlace`, offline `searchPlaces`), `scratch.js` (what is scratched per country/region/city and who), `stats.js` (journeys, legs, fun facts), `immich-import.js` (photos → stays → candidates → visits).
- `js/data/`: `repo.js` + `sync.js` + `local.js` + `http.js` + `errors.js` (device-first IndexedDB `mace-travel` with entry-wise merge, the same scheme as Mace Military), `mock.js` + `sample.js` (?mock=1 / demo: three invented people, ~24 trips, sample Immich), `immich.js` (client over the server proxy), `immich-sync.js`.
- `js/ui/`: `header.js`, `toolbar.js`, `map.js` (SVG map), `panel.js` (place details + `visitRow`), `visit-dialog.js`, `place-search.js`, `trips.js`, `stats.js`, `profile.js` (popover + settings dialog: people, home, connection, Immich), `sheet.js` (dialog/bottom sheet), `popover.js` (prefix `tv`), `dom.js`.

## Data model (`travel.json` in `travel-api`)

`{ schema: 1, people, visits, meta, dismissed }`, each a map id → entry with `updatedAt`; deletes are tombstones `{ id, deleted: true }`.
- person `{ id, name, color 1..7 (= --chart-N), immichId, immichName, order }`. No people are built in (names stay out of the repo): `config.json` `"people": [...]` seeds them once, else the toolbar shows "Add People".
- visit `{ id, people[], place, from, to (YYYY-MM-DD, optional), transport auto|flight|car|train|ship, note, albums [{id,name}], assets [≤8 Immich ids], photos, source manual|immich, key, edited }`; place `{ name, lat, lon, country, region (adm1 code), regionName, level city|region|country }`. A country-level visit scratches only the country; a city visit scratches city, region and country.
- `meta.main { home: place, homeRadiusKm (30), lastImmichSync }`. `dismissed[key] { placeKey, from, to }`: deleted Immich visits that a sync must not add again.

## Map

`makeProjection()`: Natural Earth 1 fitted to 1000 units wide; all paths computed once, zoom/pan by changing the `viewBox` (wheel/pinch around the pointer, drag, +/-, arrow keys, 1×–60×; phones start zoomed in on home). Layers: ocean (no fill), land (one path, `url(#tv-foil)` gradient + `#tv-grain` hatch), revealed fills, region mesh (region mode), country borders, transparent hit paths per country, city circles (radius 25 km, at least 5.5 px), selection, home ring, scratch animation (`reveal()`: a foil copy masked by an animated zig-zag stroke). Stripe patterns and city radii are rescaled on zoom so they keep their size on screen. Region hover/click resolves the region by point-in-polygon on the inverted pointer position. **Gotchas:** coastal cities can fall just outside the simplified shapes, so `locatePlace` falls back to the nearest city's country and the nearest region centroid; one Natural Earth region (Maldives, Noonu) has reversed rings, so `withBox` rewinds any feature larger than a hemisphere. Mask colours in CSS carry `lint-ok`.

## Immich (NOT yet verified against a running Immich)

Through `travel-api`'s read-only proxy `/api/immich/*` (Immich has no CORS), key in `X-Immich-Key`, address `X-Immich-Url` or `TRAVEL_IMMICH_URL`; both only in `tv-immich-url`/`tv-immich-key`. Per linked person `POST /api/search/metadata` with `withExif: true`, 1000 per page (Immich ≥ 3.2 body with `filter.personIds.any` + `cursor` like Mace Family, else `personIds` + `page`), reads `exifInfo.latitude/longitude` and `localDateTime`. Photos within `homeRadiusKm` of home are skipped; a stay = photos at the same place (nearest city within 40 km, else region) with ≤ 3 days between them and ≥ 2 photos; stays of several people that overlap merge into one visit. Existing visits at the same place and dates gain people/photos (Immich visits not edited by hand also their dates). New visits get the albums holding their first photo (`GET /api/albums?assetId=`). Auto sync once a day on open (`tv-immich-auto`, only with a working server). Check on go-live: `withExif` in the search body, the exif field names, `assetId` filter on albums, web links `/albums/<id>` and `/photos/<id>`.

## Statistics

Over the visible people only. Journeys = visits sharing a person within two days; legs home → places → home, transport per visit ("auto" = flight from 700 km). Countries counted against 195 (UN members + VA + PS), land share from `facts.json` areas, languages = official languages of visited countries (names via `Intl.DisplayNames`, fallback mledoze English name), currencies, compass extremes, hemispheres, longest trip, per person table, continents bars, trips per year (label = first-time countries).

## Settings and keys

`localStorage` `tv-server` (default `config.serverUrl` or `/travel-api`), `tv-token` (own HA long-lived token), `tv-immich-url`, `tv-immich-key`, `tv-immich-auto`, `tv-hidden`, `tv-level`. `config.json` (gitignored, template `config.example.json`): `dashboardUrl`, `serverUrl`, `immichUrl`, `people`, `demo`. Without a server the map works only on this device (IndexedDB).

## Map height and place panel (0.1.2)
The map never makes the page taller than the screen: `fitMap()` in `main.js` sets `--tv-map-h` to the visible viewport height (`visualViewport`) minus the map's top and the padding below it, on render and resize (`100vh` on iPad/iPhone is taller than the visible area). **Since 0.3.0 (Dennis: like Mace Family)** map and place panel stand side by side in `.tv-work` (flex): the open panel (400 px) makes the map narrower, it never covers it; on phones it is a bottom sheet with scrim (`.tv-panelscrim`, tap closes). On a size change `map.js` refits the whole world, or, zoomed in, keeps scale and left edge and moves only as far as the tapped place (`lastClick`) needs to stay visible. The visit form uses the same place (`openSheet({dock: true})`, `.tv-dock`, not modal): tapping another place closes an untouched form, a touched one stays with a message; `redock` keeps it when the map is redrawn, `undock` turns it into the normal dialog when the view changes. Full Screen: `app.full` (`shared/fullscreen.js`). The sea has no fill, so the dot matrix of `m-viewport` shows (no graticule). Between 761 and 1000 px the header tabs sit below the header (`.tv-phonetabs`) so they never overlap the brand or the add button.

## Phone dialogs
The add/edit sheet must never scroll sideways (Dennis, 0.1.1): `overflow-x: hidden` plus `touch-action: pan-y` on the sheet, inputs 16px under 760px (iOS zooms into smaller inputs and then pans), date inputs `appearance: none` with `min-width: 0`, long names wrap (`overflow-wrap: anywhere`), From/To stacked. Keep that when adding fields.

## Tests

`node --test tools/travel/tests/*.test.mjs` (model, Immich import, sync merge). `NODE_PATH=$(npm root -g) node scripts/check-tools.mjs travel --shots /tmp/shots`. Manual: `index.html?mock=1` (`&state=empty|loading|offline|auth`, `&immich=off`, `&view=map|trips|stats`); `window.tvApp` exposes the app.

## Browser Back
`backHistory()` from `tools/shared/history.js` (see root `CLAUDE.md`): Back closes an open sheet or dialog first, then goes to the previous view. Path `#/map|trips|stats` (`main.js`); `?view=` still works as start view.

## Shared UI (Mace Design standards, see root `CLAUDE.md` "UI standards")

Profile menu = `profileMenu()` from `tools/shared/profile.js` (person, Dark Mode/Language, a section with this tool's settings, Switch Account/Log Out, version and notes in the footer; the demo shows the person "Dennis"). Dropdowns and date pickers are the Mace ones (`enhanceControls()` in `main.js`): keep using plain `<select>` / `<input type=date>` and read `.value` as before. The search is the shared header search, bound by the Trips view (place filter), hidden on Map and Statistics.

## Hero image (0.4.0)
`hero` in `js/main.js` (`heroImage()`, root `CLAUDE.md` "UI standards"). Open on all three views. `fitMap()` measures the map height as if the picture were already gone (`hero.room`); until then `--m-hero-rest` shortens `.tv-work`, so its buttons stay inside the window. `hero.fill(host)`: wheel and drag scroll the picture away first.

## Interactive charts

Rules in root CLAUDE.md "Charts". Statistics: dimensions `person`, `continent`, `year`; key figures and fact cards follow every pick.
