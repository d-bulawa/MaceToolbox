// Version of Mace Military (shown bottom right and in the profile popover). Pre-launch 0.MINOR.PATCH:
// MINOR for a stage of new features, PATCH for fixes. Keep ?v= in index.html in step.
// 0.1.0  Stage 1: frame with a module register (tabs with own routes and dictionaries), device-first storage
//        (IndexedDB) with sync and visible conflicts, module Equipment (inventory, storage places with a link to
//        Mace Home storage pins, deadlines, photos, BAN import with preview and quarantine of classified
//        documents), module Checklists (templates per exercise as data, target vs. stock, ticking, weight,
//        "missing last time", print).
// 0.2.0  BAN import for the real layout (ASD-Nr., Ausgabe, losses ignored, sizes taken off the names, OCR fixes,
//        unreadable quantities kept as 1 to check); category guess by the longest hint; demo with the real item list.
// 0.2.1  The floating add button only shows on phones (on desktop it was an unstyled grey box) and carries its
//        label ("Add Item", "New Checklist"); more room below the list on phones.
// 0.3.0  Stage 2a: module Knowledge. Own uploads (PDF, text, Markdown) with classification check (quarantine,
//        mandatory "contains no classified information"), text per page via pdf.js, full-text search in the
//        browser (stems DE/EN, typos and swapped letters, abbreviations both ways), hits with marked text and
//        page, viewer that opens the page. Komga, notes/bookmarks and offline copies of files come later.
// 0.3.1  Filter and group options behind one Filter button next to the search (sheet; badge with the number of
//        active filters, chips that clear with a tap), in Equipment and Knowledge: the phone list starts at once.
// 0.3.2  Notion tasks: typing in the search no longer runs backwards (keepFocus keeps the caret); in light mode
//        search fields and notices on the page get the card surface; equipment groups collapse one by one or all
//        at once (stored per device, a search opens all); sheets keep their button footer visible while only the
//        content scrolls (also fixes the knowledge Edit sheet, which did not open).
// 0.3.3  Browser Back closes open sheets and dialogs first (shared/history.js); views already routed by hash.
// 0.4.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.5.0  Knowledge: documents get a category; the library groups by category or tag (or not), groups collapse
//        like in Equipment; category filter; category and tags are picked in the Mace tag picker (shared
//        tagPicker: earlier values in a dropdown, new ones typed and added to the list).
// 0.5.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Add buttons (item, place, checklist, template, documents) moved from the pages and the floating button into the header; title and sync button no longer overlap on phones.
// 0.5.2 Profile menu: Remove Data From This Device sits below Log Out like in every tool (orange text, asks in the menu).
// 0.6.0  Alerts button in the header (shared/alerts.js) instead of counters on the tabs; Filter and Group By as two
//        icon buttons in one line with Storage Places and Collapse All (shared/viewbar.js), the same in Knowledge
//        (its own search row is gone); Import BAN moved to the settings menu; Checklists has the tabs Events and
//        Templates; phones hide the save state while everything is synced.
// 0.6.1 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.6.2 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.6.3 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.7.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.7.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.7.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.7.3  New chart colors in the design tokens.
// 0.7.4  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.7.4";
