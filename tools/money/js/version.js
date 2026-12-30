// Mace Money version, shown small bottom right and in the profile popover. Pre-launch 0.MINOR.PATCH like
// the other tools: MINOR for a feature round, PATCH for fixes. Bump with every change to the tool and
// keep the ?v= values in index.html in step (cache busting).
//
// 0.1.0  Stage 1: import of statement PDFs (Sparkasse, comdirect), CSV and CAMT.053 with preview,
//        correction, sum check against opening/closing balance and duplicate detection; accounts;
//        booking list; backend money-api (Home Assistant sign-in, rights per account); mock for ?mock=1.
//
// 0.2.0  Stage 2: Overview (income/expenses by month, spending by category, balance curve, each with a
//        table twin), categories with rule set (built-in rules, own rules, "remember for similar
//        bookings", own categories, own-account transfers left out), shared filters (period, accounts,
//        categories, search; bottom sheet on phones), Categories section.
//
// 0.3.0  Stage 3: Recurring section (contracts and subscriptions detected from the bookings: weekly,
//        monthly, quarterly, yearly; cost per month and year, next expected debit, price changes,
//        cancellation hint, own filters).
//
// 0.4.0  Stage 4: anomalies (high booking per category, double charge, fees, price increase, new recurring
//        cost, overdraft / low balance) with explanation, "In Order" dismissal, Alerts section in the
//        Overview and a bell in the header.
//
// 0.5.0  Stage 5: sharing dialog (owner: who has access, add/remove people, role "Read Only" or "Can Edit"),
//        owner sees the people per account; rights stay enforced by money-api.
//
// 0.6.0  Stage 6: enrichment. Paperless-ngx link per booking (suggestions by amount, date, correspondent),
//        PayPal activity and Amazon order history files add shop details to booking notes. No bank link.
//
// 0.6.1  Alert boxes in the Overview all have the same width; "Show Contract" / "Show Bookings" and the
//        category jump filter only the view they open (filters are undone when you leave it).
//
// 0.6.2  The "Income and Expenses by Month" card keeps its full width when switched Table → Chart.
//
// 0.7.0  Header logo opens the tool overview (shared launcher); Home button removed
// 0.7.1  Tool overview links always open in the same window
//
// 0.7.2  Area under the balance line is a gradient (opaque top, transparent bottom).
// 0.7.3  German: "Share" button and dialog say "Teilen"/"teilen" (was "Anteil"/"freigeben"); the
//        category table column keeps "Anteil" via its own key "Share %".
// 0.7.4  Browser Back walks back through the tabs (#/<tab>) and closes open sheets and dialogs first (shared/history.js).
// 0.8.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.8.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Add Account moved into the header; one tab bar at every width.
// 0.8.2 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.8.3 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.8.4 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.9.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.9.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.10.0 Assets section: digital (stocks, funds, crypto, NFTs …) and physical (real estate, land, gold, jewelry …) with quantity,
//        value history, purchase price, allocation and value curve, shared like an account; Total Wealth on the Overview.
// 0.10.1 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.10.2 Charts beside each other end on the same line (m-cols), the chart fills its box; the last month label is no longer cut off.
//
// 0.11.0  Trend graphs in the key figures, total wealth, category rows, assets, accounts and recurring costs.
//        Every chart has a tooltip per value; month, category, type or day picked in one chart filters the others.
// 0.12.0  Owner for accounts and assets (Group By Owner in Assets); alerts in a dialog behind the bell, one summary line on the Overview;
//        a category keeps its color in every tab and period; an account box opens its bookings; areas in the color of their line.
// 0.12.1  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
// 0.13.0  Expenses of 200 € or more stand in orange in Transactions and Recurring; the amount is set in the profile menu.
//        Alert summary line: a number only when there is more than one of a kind.
// 0.13.1  Paperless-ngx 3 no longer refuses the request (it answered 406 to the old API version).
export const VERSION = "0.13.1";
