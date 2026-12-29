// Mace Travel version, shown bottom right and in the profile popover. Pre-launch 0.MINOR.PATCH like the
// other tools: MINOR for a feature round, PATCH for fixes and small additions. Bump with every change to the
// tool and update the ?v= values in index.html (cache busting).
//
// 0.1.0  First version: scratch map (country, region, city) with one layer per person, visits by hand,
//        Immich import (photo places of tagged people, linked albums), trips list, fun facts.
// 0.1.3  Browser Back walks back through the views (#/map|trips|stats) and closes open sheets and dialogs first (shared/history.js).
// 0.2.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.2.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. One tab bar at every width.
// 0.3.0 The place panel and the visit form stand right of the map, which gets narrower (like Mace Family); dot matrix behind the map, Full Screen button, trips and statistics 1240 px wide.
// 0.3.1 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.3.2 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.4.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.4.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.4.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.4.3 Trip cards of a row have the same height; Statistics: a single last box takes the full width.
//
// 0.5.0  Statistics: tooltip per bar; person, continent or year picked in one chart filters the others; new person colors.
// 0.5.1  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.5.1";
