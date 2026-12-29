// Version of Mace Health (shown in the profile popover). Pre-launch 0.MINOR.PATCH:
// MINOR for a round of new features, PATCH for fixes. Keep ?v= in index.html in step.
// 0.4.2  Browser Back closes open sheets and dialogs first (shared/history.js); views already routed by hash.
// 0.5.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), Mace dropdowns and date pickers instead of the browser ones.
// 0.5.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Tabs with icons.
// 0.6.0 Exercise illustrations replaced by open drawings (Everkinetic, Workout Guide; CC BY-SA 4.0), steps matched to them; page width limited like the other tools.
// 0.6.1 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.7.0 Hero image behind the header (shared/hero.js), scrolls away until it is only the backdrop; the header stays in place now, tabs and buttons in frosted glass.
// 0.7.1 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.7.2 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.7.3 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.7.4 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.7.5 Columns end on the same line (m-cols) in every tab; Show More sits below both columns.
//
// 0.8.0  Trained Zones: shared tooltip with the number of workouts.
// 0.8.1  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.8.1";
