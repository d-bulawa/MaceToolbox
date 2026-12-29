// Version of Mace Lego (shown in the profile menu and bottom right). Pre-launch 0.MINOR.PATCH: MINOR for a round of
// new features, PATCH for fixes. Keep ?v= in index.html and the row in the root CLAUDE.md in step.
// 0.1.0 First version: collection by category with filter, sort and group, set search by number pad or text,
//       official instructions page by page (spreads cut in half), favorites and built stars, lego-api.
// 0.2.0 Search in all LEGO sets by number or words, English and German, also without a server; booklets from files for
//       sets whose official booklets are not known on the device.
// 0.3.0 Search and names by LEGO's German titles; a booklet that cannot be read here shows its
//       cover, and the arrows go through all booklets of the set.
// 0.3.1 Pinching enlarges only the booklet page.
// 0.3.2 Bigger pictures in the collection: three sets per row, two on narrow screens.
// 0.3.3 The screen reliably stays on while instructions are open (asked again with every tap, silent video as a fallback).
// 0.3.4 "Add Set" takes the number from the number keys and the numpad too.
// 0.4.0 Tags instead of one category (a set can have several, also own ones), filter, sort, group and small tag pictures
//       stay while scrolling, choosing booklets only in Grown-Up Mode, previews of booklets from files, button "BUILD",
//       a crossed-out booklet marks sets without instructions.
// 0.5.0 Set page: add booklets from files with a plus box and sort them by drag and drop (Grown-Up Mode), LEGO's page and
//       removing next to heart and star, tags in a row of their own. Files and progress belong to a booklet, not its number.
// 0.5.1 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.5.2  New chart colors in the design tokens.
// 0.5.3 Back from a set to the list returns to the same place in it (Back, arrow and tab).
// 0.5.4  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.5.4";
