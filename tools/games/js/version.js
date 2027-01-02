// Version of Mace Games (shown in the profile popover and bottom right). Pre-launch 0.MINOR.PATCH:
// MINOR for a round of new features, PATCH for fixes. Keep ?v= in index.html in step.
// 0.1.0 Extracted from Home Assistant (games-dashboard-v3): own backend games-api, Mace design, header with
//       centered tabs (Games, Free, Assets), sort and filter as icon buttons, free games tab, sample data demo.
// 0.2.0 Free games from Amazon Luna (Prime claims) via a public JSON feed, "With Prime" label.
// 0.2.1  Browser Back walks back through the libraries (#/games|free|assets) and closes open sheets and dialogs first (shared/history.js).
// 0.3.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.4.0 Steam wishlist in the Free tab: "Wishlist Sales" (discounted games, new discounts marked) and
//       "Wishlist Releases" (games coming out within 90 days), from games-api (IWishlistService + IStoreBrowseService).
// 0.4.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Phones: search in the first row, filter/sort/view next to the tabs (two rows instead of three).
// 0.4.2 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.4.3 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.4.4 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.5.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.5.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.5.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.5.3  New chart colors in the design tokens. Badge text mixed with the text color for contrast.
// 0.5.4  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
// 0.6.0  Details: own links to guides and interactive maps per game (stored in games-api), and an online search
//        that adds the game's title to the words typed in.
// 0.7.0  Details rearranged: age rating first, genres and themes side by side with "+X", favorite as an icon button,
//        summary preview with "read more", guides and maps at the end. Official USK colors.
// 0.8.0  Tab "Free" is now "Monitor" with the sections Free Games (one column per store with its logo) and
//        Wishlist; free games can be marked as redeemed (stored in games-api).
export const VERSION = "0.8.0";
