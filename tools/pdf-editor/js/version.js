// Version of Mace PDF (bottom right and in the profile popover). Pre-launch 0.MINOR.PATCH:
// MINOR for a round of new features, PATCH for fixes. Keep the ?v= values in index.html in step.
//
// 0.1.0  First version: combine images, text files and PDFs; pages (thumbnails, move, rotate,
//        duplicate, delete, extract, undo/redo); fill and add form fields; place text, images,
//        signatures and stamps; replace text by covering it; Office to PDF and certificate
//        signature through an optional Stirling-PDF backend (mock with ?mock=1).
// 0.1.1  Title "Mace PDF"; Edit fills the window (no page scrollbar, panel and page scroll on their own
//        with a thin scrollbar); X/Y/Width/Height move the object live and no longer reset each other.
// 0.2.0  Header logo opens the tool overview (shared launcher); Home button removed
// 0.2.1  Tool overview links always open in the same window
// 0.2.2  Browser Back walks back through the tabs (#/<tab>) and closes open sheets and dialogs first (shared/history.js).
// 0.3.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), Mace dropdowns and date pickers instead of the browser ones.
// 0.3.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. One tab bar at every width.
// 0.3.2 Undo/Redo moved from the header into the toolbars of Files, Pages and Edit (shared editButtons, icon + text).
// 0.3.3 No Undo/Redo buttons any more, only Ctrl+Z / Ctrl+Y (shared/undo-keys.js); the snackbar after deleting keeps its Undo.
// 0.3.4 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.3.5 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.3.6 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.4.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.4.1 Files: the "Combine into One PDF" box moves up into the hero image as far as needed, so the page has no scrollbar.
// 0.4.2 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.4.3 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.4.4 Files and Convert & Sign: columns end on the same line (m-cols), the drop zone takes the free room.
//
// 0.4.5  New chart colors in the design tokens.
// 0.4.6  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
// 0.4.7  Dropping a folder lists the suitable files in it (subfolders included) instead of the folder itself.
export const VERSION = "0.4.7";
