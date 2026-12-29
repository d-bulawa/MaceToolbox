// Mace Meals version, shown bottom right. Pre-launch 0.MINOR.PATCH: MINOR for a feature
// round, PATCH for fixes. Bump with every change to the tool and update the ?v= values in
// index.html (cache busting).
//
// 0.1.0  First version: overview, recipe view with scaling and units, editor with links,
//        autosave, undo, export/import, meals-api, local mode, mock data.
// 0.2.0  Phase 2: shopping list, week plan, cooking mode with timers and wake lock, recipe
//        import from web pages (via the meals server) or pasted text; cups are never
//        converted; bottom tab bar on phones.
// 0.2.1  Recipe page: notes under the steps, nutrition and rating in the header; card
//        KPI "Level" ("Niveau").
// 0.3.0  Import from Körbchen: import/koerbchen-export.js saves your recipes in the browser,
//        the archive import reads that file.
// 0.3.1  Körbchen import: more unit words ("Zehe(n)", "etwas", "evtl."), plain "Zutaten"
//        lists ungrouped, Auflauf/Pasta/… as mains, photos past the cache and from thumbnails;
//        clearer message for a file that cannot be read.
// 0.3.2  Recipe cards: a click on the title or rating chip opens the recipe (no text
//        selection).
// 0.3.3  Körbchen import: "Karotte(n)" becomes "Karotte"/"Karotten" by amount, serving
//        headings ("3 Personen") are no ingredient group.
// 0.4.0  Counted ingredients show singular or plural for the amount shown, also scaled
//        ("1 Ei" / "3 Eier"): recipe page, cooking mode, shopping list (model/plural.js).
// 0.4.1  Back from a recipe, the overview returns to where it was scrolled (same search,
//        filters and grouping).

// 0.4.2  Backdrop colour from the new --scrim design token (no visible change)
// 0.4.3  Brand title is never translated
// 0.5.0  Header logo opens the tool overview (shared launcher); Home button removed
// 0.5.1  Tool overview links always open in the same window
// 0.5.2  Browser Back closes open sheets and dialogs first (shared/history.js); views already routed by hash.
// 0.6.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.6.1 Changes and Backups, Export Archive and Import Archive moved from the "…" menu into the profile menu as entries; the big Export/Import buttons under "This Device" are gone (no duplicates).
// 0.6.2 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. The "…" menu is gone: Import Recipe sits in the new recipe form (until something is entered). Save state only while unsaved; Add Recipe in the header on phones too; undo/redo float on phones.
// 0.7.0 Overview: the groupings (Category, Cuisine, Ingredients, Cooking Time) are the header tabs with their own address, their values the second level in the sticky toolbar. "Plan" joins week plan (2/3) and shopping list (1/3), each scrolls on its own; phones switch. Every category has its own placeholder picture, the editor shows it at once. Undo/Redo as chips in the page toolbar (shared editButtons). Profile menu: no name field (change log: signed-in person, else Dennis), local data info and last export in the footer, Delete All Data below Log Out. The first recipe of an empty book is no longer created twice.
// 0.7.1 Plan is a tab in the header next to the groupings instead of a round button; the count of open items sits in the tab.
// 0.7.2 The search leaves out the text of the cooking steps (title, description, tags, cuisine and ingredients stay).
// 0.7.3 No Undo/Redo buttons any more, only Ctrl+Z / Ctrl+Y (shared/undo-keys.js); they also work while a button, a checkbox or a field nobody typed in has the focus.
// 0.7.4 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.8.0 Hero image: full-width picture behind the header (shared/hero.js), scrolls away until it is only the backdrop of the sticky header; frosted tabs, buttons, sections and filters. Recipe, editor and plan show only the backdrop.
// 0.8.1 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.8.2 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.8.3 New hero picture.
// 0.8.4 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.8.5 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.8.6 Recipe, editor and plan: columns end on the same line (m-cols); Duplicate and Delete sit below both editor columns.
//
// 0.8.7  New chart colors in the design tokens.
// 0.8.8  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.8.8";
