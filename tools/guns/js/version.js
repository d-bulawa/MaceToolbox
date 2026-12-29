// Mace Guns version, shown small bottom right and in the profile popover. Pre-launch 0.MINOR.PATCH like the
// other tools: MINOR for a stage, PATCH for fixes. Bump with every change to the tool and keep the ?v= values
// in index.html in step (cache busting).
//
// 0.1.0  Stage 1: inventory. Guns (serial number masked by default, permit entry, disciplines, photos made
//        small and stripped of EXIF/GPS in the browser), accessories per gun, ammunition with bookings
//        (purchase, use, correction, count) and history; cost per shot. Backend guns-api (Home Assistant
//        sign-in, fixed user list, write/read). Mock with ?mock=1.
//
// 0.2.0  Stage 2: sessions. Trainings and competitions (date, range or club, gun, ammunition, discipline, shots,
//        result per series, weather, notes; competitions with event, organizer, place and participants).
//        A session books its ammunition out (one use booking, kept in step) and counts for the gun's rounds.
//        Sessions is the start tab; the gun page lists its last sessions.
//
// 0.3.0  Stage 3: statistics. Result trend per discipline and gun (average per series, min–max whisker as
//        spread, SD in the table), best values, shots and costs per month, per gun, ammunition range at the
//        pace of the last six months, maintenance meters; every chart with a table twin. Service log per gun
//        ("Log Service" stores the round count of that day). New design-system pieces m-chart-*, m-meter.
//
// 0.4.0  Stage 4: targets. Target types as JSON from the ISSF rules (sources in each file; BDS unverified),
//        scoring with gauge (touch counts higher) and tenths, group (centre, extreme spread, enclosing circle,
//        mean radius, correction hint), photo → mark 4 ring points or sheet corners → rectification in the
//        browser → hits by tap/drag, series; automatic suggestions on request (zone-aware, ring-line mask,
//        overlapping holes split, optional empty-target reference, "unsure" asks to check). Photos are never
//        stored or uploaded. Heat-map overlay. New design-system pieces m-target-*.
//
// 0.4.1  Hit suggestions tuned on Dennis' real target photos: holes count lighter or darker than their zone
//        (white or dark backing), printed ring numbers masked, mean without the holes (no halo), ring-line
//        arcs and the photo edge ignored, round torn holes no longer split. New type BDS precision target
//        (black ring with paper inside; unverified).
//
// 0.4.2  Pages demo with sample data (config.json { "demo": true } = mock); sample guns CZ Shadow 2 OR and
//        Schmeisser AR15 M5FL.
//
// 0.4.3  BDS targets from Sporthandbuch Teil Z (2025): Z1, Z2, Z4, Z5, Z8, Z9 (verified now), Z16, Z17
//        (unverified), Z18, Z19, Z20 (corrected black), Z21.
//
// 0.5.0  Disciplines tab (BDS Sporthandbuch Teil Z Anhang 1): filter "With My Guns" / all, gun ↔ discipline fit
//        read from the names; gun field "action"; gun picture left of the facts.
//
// 0.5.1  Gun page: the placeholder opens the upload dialog, any photo can be made the profile picture (moved to
//        the front of photos[]), the profile picture is scaled to fit instead of cropped.
//
// 0.6.0  Disciplines from the full BDS rule set (Kennziffernliste 11/2026, Sporthandbuch parts A, K, L, Z, LR, S, P,
//        F, IPSC, W, WS, SC, J): all 292 codes with programme, class rules, WBK colour, cartridge lists K8/L17 and
//        references (part, section, page); a sheet per discipline (course of fire in own words, class rules, allowed
//        cartridges, target faces, references); group by programme/distance/part/gun type/WBK, filters; fit uses
//        cartridge lists and the 47 mm case limit. New vector target types Z6, Z10, Z11, Z12 (150/200), Z15.
//
// 0.7.0  Target library: browse all target types (BDS/ISSF filter, distance, search) as vector faces; a type page
//        with sizes, zones, sources, the disciplines that use it and your evaluated targets. New tab Drills:
//        23 well-known drills in 9 categories (own-word summaries, English and German), filters for your guns,
//        live/dry fire; drill sheet with course, standard, tips, target, par timer and "Log as Session".
// 0.8.0  Reference faces in the library: IPSC (classic, mini, rifle), USPSA metric, IDPA, Bundeswehr figure
//        targets Nr. 4/7/8/9/10 and the service T-Scheibe, traced from the owner's drawings to the official sizes
//        (library only, § 7 AWaffV note on human figures); Bundeswehr ring targets Nr. 2, 2 klein, 3 (evaluable,
//        unverified). Disciplines: rulebook switch BDS | Bundeswehr with 56 exercises of the Zentralrichtlinie
//        A2-222/0-0-4750 (Vor-, Schul-, Wachschießübungen, Wertungsübungen marked) and the Schützenschnur
//        then and now. Drills: 47 more (70 in all).
// 0.8.1  Browser Back walks back through the views (#/<tab>/<view>) and closes open sheets and dialogs first (shared/history.js).
//
// 0.9.0  New structure: Home (interactive node graph of guns, accessories, ammunition, fitting disciplines and
//        drills, product photos as node thumbnails), Log (was Sessions: one compact list of training,
//        competition, cleaning, maintenance and purchases with type markers and filters), Armory (Guns, Ammo,
//        Accessories), Library (Targets, Disciplines, Drills), Statistics (Overview, Evaluated Targets).
//        Accessories get their own section and photos (new kinds hearing and eye protection), ammunition gets
//        photos, service entries a kind (cleaning does not reset the interval). Demo with product photos.
// 0.9.1  Home graph: nodes clustered by category (gun kind, accessory kind, caliber, discipline, drill category,
//        with names), most recently used nearest the centre; zoom glides when new nodes appear. Sub-section tabs
//        look like the Home focus switch and sit centred in the title row, add buttons on its right.
// 0.9.2  Graph zoom: one continuous glide (ease in and out, zoom on a log scale, target followed live) instead
//        of two glides that restarted each other.
// 0.9.3  Adding an accessory to a gun offers "Existing | New": pick an existing accessory by kind (it moves to
//        this gun, since an accessory belongs to one gun or is general gear).
// 0.10.0 Accessory details (Dennis 2026-12-21): purchase date with age, "Requires Maintenance" with a due
//        date or a cycle in months (due/soon tags, Mark as Maintained), kind fields (safe security class, weight,
//        slots; suppressor shot count; optic magnification …). New kind Gun Safe (never location, code or key).
//        Ammunition: optional ballistics (V0 maker/measured with gun, SD, BC G1/G7, OAL); energy is calculated.
// 0.11.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.11.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. Add buttons moved from the pages and the floating button into the header.
// 0.12.0 View tools like Mace Military on every page (ui/listview.js on shared/viewbar.js): Filter, Sort By and Group By
//        as icon buttons, chips for active filters, collapsible groups with Collapse All; sort, group and closed
//        groups are kept per device. The BDS | Bundeswehr switch and "With My Guns" are filter options now.
//        Page titles level with the sub-section tabs, more room below them. Home: graph in full screen.
// 0.13.0 Evaluated Targets, step 3: zoom (wheel, pinch, buttons, + − 0) and pan, sharper photo when zoomed in, hits
//        can be placed right beside or over each other (a tap selects only on the marker itself), a dragged hit no
//        longer jumps to the finger, markers let the hole show through. Home: the focus tabs stay in full screen,
//        the graph fits the window on wide screens (no page scrollbar).
// 0.13.1 Statistics: cards in pairs of the same kind and height (shots | costs, best values | per gun, ammunition |
//        maintenance), totals and legend in the title row; the maintenance meters show their level again.
// 0.13.2 Home graph: a photo with a plain background (white, gray …) fills its whole node with that colour instead of
//        ending in a hard line; same for the picture in the panel. Transparent pictures are uploaded on white, not black.
// 0.13.3 Page body 1240 px wide (.m-main, --page-w), the same in every tool; dot matrix behind the graph.
// 0.13.4 Armory: item photos are always shown whole in their box (cards, detail pictures, Photos section), the rest of the
//        box takes the photo's own plain background colour.
// 0.13.5 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.13.6 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.14.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.14.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.14.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.14.3 Graph and list on Home, target pages: columns end on the same line (m-cols).
//
// 0.15.0  Statistics: tooltip per value, a month picked in one chart filters the page; new chart colors.
// 0.15.1  Area of the result trend in the color of its line.
// 0.15.2  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.15.2";
