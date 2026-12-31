// Version of Mace Family, shown small at the bottom right. Pre-launch: 0.MINOR.PATCH.
// Bump MINOR for a round of new features, PATCH for fixes and small changes, and add a line below.
// Also update the ?v= in index.html, so browsers do not mix a cached stylesheet with new code.
//
// 0.1.0  first version: tree, list, panel, attachments, Immich, family server
// 0.2.0  emergency password while Home Assistant is down
// 0.3.0  usable on the staging PC, iPad layout, data folder ownership
// 0.4.0  local mode (IndexedDB) and GitHub Pages
// 0.5.0  form rework, partial dates, gendered labels, sibling layout, folding branches
// 0.6.0  clearer lines, hover tooltips with kinship, month shortcuts, list grouping
// 0.7.0  birth line from the birth parents' union, people without a name
// 0.8.0  relationship type separated, in-laws only through marriage
// 0.8.1  clicking the background clears the selection
// 0.9.0  simpler panel head, home person picker, second parent question
// 0.9.1  version number at the bottom right
// 0.9.2  lines no longer drawn as black areas when an old stylesheet is cached (phones)
// 0.9.3  no steps in lines: step-parent line joins at the same height, straight line to an only child
// 0.9.4  view stays on the tree (pan and zoom limited to it), overview frame correct when zoomed out
// 0.10.0 add dialog with all fields of the edit form (photo, death, notes, tags, private); asks about unclear inherited relationships
// 0.11.0 "Other family" tab (family by surname or birth name), double spacing between panel sections
// 0.11.1 panning: the tree may leave the screen until one card is left (no longer held inside the overview), zoom free again
// 0.11.2 relation pills for blood relatives of any degree (great-great-grandfather, grand-niece, cousins ...)
// 0.12.0 Statistics view, cause of death, display translation of occupations, causes and places
// 0.13.0 Title Case UI text, table layout in the list, short "Great²-" pills, more occupations, equal statistics cards, pyramid of the deceased
// 0.14.0 "My Family": highlight the direct blood line (ancestors and descendants by birth)
// 0.14.1 family filter and list family groups by surname or birth name only, without partners
// 0.14.2 list grouping "Familie" instead of "Herkunft" in German
// 0.14.3 step-parent line: no second birth line when the child is also under the birth parents' union; the dashed line drops straight onto the birth bar
// 0.14.4 timeline events and eras from 1618 to 1870
// 0.15.0 favourites in the home person picker; focus person with its own frame and pill, tooltips relative to it
// 0.15.1 photo preview fits the whole picture on screen (only shrinks, never enlarges)
// 0.15.2 shared modules moved to tools/shared (no visible change)
// 0.15.3 mouse wheel zooms again with page zoom or display scaling (wheel notches recognised by wheelDelta)
// 0.16.0 profile photo opens in full size; the uncropped upload is kept (photoOriginal)
// 0.16.1 wheel always zooms (Shift+wheel or sideways swipe pans), smaller Ctrl+wheel steps; no dark fringe around photos
// 0.16.2  bar heights from the bars' own spans, lane order with fewest crossings, line jumps at unavoidable crossings
// 0.16.3 hovering a child's line also lights up the parents' line and dot; highlighted lines on top; solid grey lines
// 0.16.4 backdrop colour from the new --scrim design token (no visible change)
// 0.16.5 brand title is never translated
// 0.17.0 Header logo opens the tool overview (shared launcher); Home button removed
// 0.17.1  Tool overview links always open in the same window
// 0.18.0 profile photo opens as the first picture of a gallery with the image attachments
// 0.19.0 arrow at the top of a card folds away the branches above (ancestors and their families)
// 0.19.1 upper fold arrow on the right as well (badge steps aside), "Unfold All" button at the top left while anything is folded
// 0.19.2 profile photo: only the crop is kept again (now 640 × 640 px), the lightbox shows the crop
// 0.19.3  Browser Back walks back through the views and the open person (#/<view>/<id>) and closes open sheets and dialogs first (shared/history.js).
// 0.20.0 Shared profile menu (person, Dark Mode/Language, Mace Family section with Changes and Backups, Export, Import, connection; account; version), the "..." menu is gone; header search (shared) previews people in focus first and filters the list; save state only while unsaved, left of the search; Mace dropdowns and date pickers.
// 0.20.1 Profile menu: the big Export/Import buttons under "This Device" are gone (the menu entries above stay).
// 0.20.2 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Add Person is in the header on phones too (no floating button); undo/redo float at the bottom right on phones while there is something to undo.
// 0.20.3 Undo/Redo moved from the header into the focus bar (shared editButtons, icon + text). Profile menu: no name field (change log: signed-in person, else Dennis), storage info and last export in the footer above the version, Delete All Data below Log Out.
// 0.20.4 Tab (and Shift+Tab) moves on from a changed date field: the panel saves after the focus has moved and also restores it on dropdowns.
// 0.20.5 A click right after typing in the panel counts the first time (month dropdown, buttons); typing a number picks the month again.
// 0.20.6 The Undo and Redo buttons in the focus bar are gone; Ctrl+Z / Ctrl+Shift+Z still work, earlier versions are under Changes and Backups.
// 0.21.0 Full Screen button for the tree (shared/fullscreen.js), also on phones; list and statistics have the page width of every tool (1240 px).
// 0.22.0 Hero image behind the header (shared/hero.js): the page scrolls until it is only the header backdrop, then tree, list and statistics fill the window. The wheel scrolls the picture away first and zooms after that; opening a person makes room by itself.
// 0.22.1 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.22.2 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.22.3 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.22.4 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.23.0  Statistics: a segment picked in one chart filters all others and the key figures; shared tooltip, gradient bars.
// 0.23.1  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
// 0.23.2  Attachment form: date and tag each have their own full-width row (day and year were covered by the tag).
//        Dates: "between" with one date still empty is no longer called invalid; the hint says that a year is enough.
// 0.23.3  Attachments: documents and images in separate groups, each sorted by name (was: one list by date).
export const VERSION = "0.23.3";
