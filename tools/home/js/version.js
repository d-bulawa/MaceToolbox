// Version of Mace Home (shown bottom right and in the profile popover). Pre-launch 0.MINOR.PATCH:
// MINOR for a stage of new features, PATCH for fixes. Keep ?v= in index.html in step.
// 0.1.0  Stage 1: 3D viewer of the sample house (floors, walls, openings, rooms), top view, floor choice,
//        2D fallback without WebGL.
// 0.2.0  Stage 2: floor plan editor (plan picture or PDF page, calibrate, walls, doors, windows, rooms,
//        floors, shell floors, undo/redo, SVG/DXF wall proposals), storage in home-api, connection settings.
// 0.3.0  Stage 3: Home Assistant connection (WebSocket, mock HA), device buttons with live state on the
//        plan, tap toggles, details, device placement in the editor, link to Home Assistant.
// 0.4.0  Stage 4: control in the device details (long press, right click): switch, brightness, colour
//        temperature, colour, blind position and buttons, thermostat, scenes, media; hold-to-confirm for
//        locks, garage doors and the alarm; rejections inline and as a toast.
// 0.5.0  Stage 5: rooms: room names as buttons with temperature and a room popover (facts, Lights Off,
//        devices), light glow, temperature colours, status chips (windows open, lights on), list view.
// 0.6.0  Isometric 3/4 view (orthographic, 50° from above) that turns in 90° steps to all four sides
//        instead of free orbit; light style with thick floor slabs and soft ground shadows; device
//        buttons that project onto the same spot are pushed apart; house file load/save in the editor.
// 0.7.0  No floor plan editor any more (Place Devices only; house file load/save stays); cutaway: front
//        outer walls cut to 0.9 m on the top floor; floor coverings wood/tile/stone with patterns; warmer
//        light; the roof sits on the highest floor that has one (attic underneath).
// 0.7.1  Load House File also takes home-api's house.json (the house inside { version, house }).
// 0.7.2  The editor module is loaded with ?v= so a cached old editor cannot linger after an update.
// 0.7.3  Room names sit on the room's front edge (towards the camera, bottom edge in the top view) instead
//        of the middle; device buttons are pushed off them.
// 0.7.4  Room names all around the house, outside the walls, with a dotted leader line to the room.
// 0.7.5  Turning pivots on the centre of the building, not on the middle of the screen (a panned view
//        keeps the building where it is).
// 0.7.6  Start view fills the free screen with the chosen floor (zoom and centre between the button
//        columns; turns and resizes keep it filled until panned or zoomed by hand). Status chips
//        ("2 Lights On") moved from the top into the left button column.
// 0.8.0  Room clusters (Dennis: many buttons get confusing): a room with 3 or more devices shows one
//        button (count, up to three icons, on/alert state) until it covers 7500 px² per device on
//        screen; a tap zooms into the room. ?group=0 turns clusters off (tests).
// 0.9.0  Light moods (after the "Andon" reference): Day, Golden Hour, Blue Hour, Night, or Auto from HA's
//        sun.sun (clock fallback); lamps that are on in HA throw a pool of light on their room's floor
//        and glow, lit rooms and windows glow in the evening. Mood bar bottom centre (phone top left).
// 0.10.0 Furniture from code (floor.furniture: desk, table, chair, sofa, bed, shelf, cabinet with glass
//        top, drawers, wardrobe, monitor, rug, radiator, plant, printer, box), merged into one mesh per
//        floor; rooms may carry wallColor (paint of their side of the walls) and floorColor. The sample
//        house is furnished; Dennis's office is furnished privately from his photos.
// 0.11.0 Sloped ceilings (floor.slopes: knee height and pitch along a line): wall tops follow the
//        ceiling, so knee walls are low and gable and inner walls come out pointed; windows under a slope
//        end at the ceiling. Roof with eave height and eave rectangle. Sample attic has knee walls.
// 0.11.1 Phones: the page itself no longer zooms (pinch, double tap); a pinch that starts on a device
//        button or room name zooms the plan.
// 0.12.0 Flooring "boards" (long old floorboards, 22 cm, knots, no end joints); furniture kinds stairs
//        (open treads on stringers) and railing (handrail on balusters). Sample hall has a staircase.
// 0.12.1 Stairs may carry a handrail that rises with them (rail: -1 | 1 | 2 = local −x, +x, both).
// 0.13.0 Furniture kinds plaster (patchy bare plaster panel on a wall, ends with the wall in the
//        cutaway) and floorlamp (arc lamp with shades).
// 0.14.0 Furniture kinds panel (flat board on a wall, e.g. tiles or a mirror; ends at the cut like
//        plaster), toilet (cistern at local -z) and basin (rim at h, tap at the back).
// 0.15.0 Outside and ground floor (Dennis): shell floors keep furniture (outdoor pieces) and get a
//        closed flat top, their walls in the wall colour (a smooth facade); roof.parts (hip, flat,
//        gable bodies below the main roof); kinds tree, carport, bin, paving, lawn, archdoor, fence;
//        stair balusters end under the rail, newel posts at both ends.
// 0.16.0 Storage layer (Dennis): header switches Top View/3D, List button, Devices/Storage; storage pins
//        (cabinet, shelf, box, drawer) placed in the editor ("Place Pins"), filled in a pin popover with
//        categorised items and quantities, saved at once (retried on a conflict); list with a search over
//        every item. model/storage.js, ui/storage.js.
// 0.16.1 Furniture kinds loftbed (posts, rails, mattress, ladder at −x on the front) and cubeshelf
//        (cube grid with bins in the accent colour), for Dennis's kids room.
// 0.16.2 Loft bed ladder stringers lean the right way (were mirrored); new furniture kind beanbag.
// 0.17.0 Outdoor pieces may sit below ground level (z down to −3 m) for a lower garden; the ground
//        shadow catcher follows the lowest piece.
// 0.18.0 Furniture kind slats (acoustic slat panel), low platform bed without headboard, flooring checker
//        (diagonal black and white tiles).
// 0.19.0 Storage places waiting to be placed (house.storagePending, created by Mace Military): listed in
//        Place Pins under the Storage tool ("Waiting to Be Placed"); a tap on the plan places the chosen one
//        with its id kept; a notice in the plan says how many are waiting.
// 0.19.1  Browser Back walks back through the plan, list and editor (#/list, #/edit) and closes open sheets and dialogs first (shared/history.js).
// 0.20.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), Mace dropdowns and date pickers instead of the browser ones.
// 0.20.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. View and layer switch look like the tabs of the other tools.
// 0.20.2 Place Pins: no Undo/Redo buttons any more, only Ctrl+Z / Ctrl+Y (shared/undo-keys.js), which now work wherever the focus is, not just on the plan.
// 0.21.0 Dot matrix behind the plan, Full Screen button for the view and Place Pins (shared/fullscreen.js); the list is 1240 px wide.
// 0.21.1 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.21.2 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.22.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.22.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.23.0 Roof and walls redone (Dennis's screenshots): model/roof.js cuts all roof bodies against each other (new
//        kinds lean and dormer, overhangs go on down the slope, edges with a thickness); outer walls reach the
//        storey above or the roof, so no gaps, open gables or spikes; corners close flush. Stair handrail and
//        stringers rise the right way. Facade floors (lived in and still the closed base of the house), cellars
//        (shown only when chosen), furniture kind stool. The demo keeps a saved house in this browser.
// 0.24.0 Outside paint: house.outside (wall, roof, cladding), wall.outside, window surrounds and mouldings; new
//        ground pieces grasspaver (lawn grid) and manhole; pavers are 24 × 16 cm.
// 0.24.1 A wall split in two along its line (two paints on one side of the house) meets without overlap.
// 0.24.2 Smooth facades: no hairlines at corners, between storeys and beside windows.
// 0.25.0 Stairs may turn a quarter at the bottom with wedge-shaped steps (turn), closed or open (riser), with
//        their own handrail colour (railColor); geometry in model/stairs.js.
// 0.25.1 Straight stairs may have closed steps too (riser): same strings, newel and handrail, open below.
// 0.25.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
// 0.25.3 Device list: rooms of a row have the same height.
//
// 0.25.4  New chart colors in the design tokens.
// 0.25.5  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.25.5";
