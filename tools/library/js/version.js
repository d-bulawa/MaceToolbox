// Version of Mace Library (shown in the profile popover). Pre-launch 0.MINOR.PATCH:
// MINOR for a round of new features, PATCH for fixes. Keep ?v= in index.html in step.
// 0.2.2  Browser Back closes open sheets and dialogs first (shared/history.js); views already routed by hash.
// 0.3.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.3.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Tabs with icons.
// 0.3.2 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.3.3 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.3.4 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.4.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.4.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.5.0 Search: the first hit opens the same query on BatCave in a new tab (cover reference).
// 0.5.1 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.5.2  New chart colors in the design tokens.
// 0.5.3  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.5.3";
