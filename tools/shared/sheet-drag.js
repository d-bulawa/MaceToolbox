// Shared by every tool: touch on a bottom sheet (Dennis 2026-12-24). Two jobs:
// 1. The sheet is pulled down to close it: always at the grip bar (sheetGrip()) or an element that `handle`
//    names, with `anywhere` also at its content while that is scrolled to the top.
// 2. The page behind stays still. A pull that nothing in the sheet can scroll would otherwise move the page and
//    start the browser's pull to refresh; CSS alone (overscroll-behavior) does not stop that on a sheet that
//    has nothing to scroll, nor in Chrome on iPhones.
//
// sheetDrag({ sheet, backdrop, close, handle, anywhere, when });
//   sheet      the element that moves
//   backdrop   optional scrim: fades with the pull, never scrolls the page
//   close      closes the sheet; without it only job 2 (dialogs without a grip, panels with their own drag)
//   handle     selector of further areas that pull like the grip bar, e.g. the title row
//   anywhere   true for menus and filters; forms leave it out so that scrolling up never throws away input
//   when       () => bool, for elements that are a sheet on phones only
// Styles: .m-sheet-bar in tools/design/bundle.css.

const GRIP = ".m-sheet-bar";
const CLOSE_PX = 110;       // pulled this far (or a third of a small sheet): closes on release
const FLICK = 0.4;          // px per ms at release: a short quick pull closes too
const FLICK_MS = 100;       // speed counts over this last stretch, so holding still before release is no flick
const MS = 200;

/** The grip at the top of a sheet: a wide bar that is easy to hit and stays visible while the sheet scrolls. */
export function sheetGrip(cls = "m-sheet-grip") {
  const bar = document.createElement("div"), grip = document.createElement("div");
  bar.className = "m-sheet-bar"; grip.className = cls;
  bar.setAttribute("aria-hidden", "true");
  bar.append(grip);
  return bar;
}

/** What the browser may do with a touch at `from`: "own" = the element handles it, "scroll" = something scrolls. */
function nativeUse(from, sheet, dx, dy) {
  const sideways = Math.abs(dx) > Math.abs(dy);
  for (let el = from; el; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (cs.touchAction === "none" || el.matches('input[type="range"]')) return "own";
    const over = sideways ? cs.overflowX : cs.overflowY;
    if (over === "auto" || over === "scroll") {
      const room = sideways ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
      const at = Math.abs(sideways ? el.scrollLeft : el.scrollTop), d = sideways ? dx : dy;
      if (room > 1 && (sideways || (d > 0 ? at > 0 : at < room - 1))) return "scroll";
    }
    if (el === sheet) break;
  }
  return null;
}

export function sheetDrag({ sheet, backdrop = null, close = null, handle = "", anywhere = false, when = null }) {
  let g = null;             // the running touch: { x, y, from, mode, dy, moves: [{ y, t }] }
  let leaving = false;
  const grips = handle ? `${GRIP}, ${handle}` : GRIP;

  const move = (dy, animate) => {
    const how = animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? `${MS}ms ease-out` : "";
    sheet.style.transition = how && `translate ${how}`;
    sheet.style.translate = dy ? `0 ${dy}px` : how ? "0 0" : "";
    if (!backdrop) return;
    backdrop.style.transition = how && `opacity ${how}`;
    backdrop.style.opacity = dy ? String(Math.max(0, 1 - dy / sheet.offsetHeight)) : how ? "1" : "";
  };
  const reset = () => { if (!g) move(0, false); };

  function start(e) {
    if (e.touches.length > 1) { stop(false); return; }   // a second finger: not a pull
    if (leaving || (when && !when()) || (window.visualViewport?.scale || 1) > 1.01) { g = null; return; }
    const p = e.touches[0];
    g = { x: p.clientX, y: p.clientY, from: e.target, mode: null, dy: 0, moves: [{ y: p.clientY, t: e.timeStamp }] };
  }

  function track(e) {
    if (!g || e.touches.length > 1) return;
    const p = e.touches[0], dx = p.clientX - g.x, dy = p.clientY - g.y;
    if (!g.mode) {                                        // decided on the first move: later the browser has taken over
      if (!dx && !dy) return;
      const inside = sheet.contains(g.from);
      if (inside && close && g.from.closest(grips)) g.mode = "pull";
      else {
        const use = inside ? nativeUse(g.from, sheet, dx, dy) : null;
        if (use) g.mode = "native";
        else g.mode = inside && close && anywhere && dy > Math.abs(dx) ? "pull" : "hold";
      }
    }
    if (g.mode === "native") return;
    if (e.cancelable) e.preventDefault();
    if (g.mode !== "pull") return;
    g.moves = [...g.moves.filter((m) => e.timeStamp - m.t < FLICK_MS), { y: p.clientY, t: e.timeStamp }];
    g.dy = Math.max(0, dy);
    move(g.dy, false);
  }

  function stop(release, now = 0) {
    const was = g;
    g = null;
    if (was?.mode !== "pull") return;
    const far = was.dy > Math.min(CLOSE_PX, sheet.offsetHeight / 3);
    const recent = was.moves.filter((m) => now - m.t < FLICK_MS), first = recent[0], last = recent[recent.length - 1];
    const flick = was.dy > 20 && recent.length > 1 && (last.y - first.y) / Math.max(1, now - first.t) > FLICK;
    if (!release || !(far || flick)) {
      if (was.dy) { move(0, true); setTimeout(reset, MS + 20); }
      return;
    }
    leaving = true;
    move(sheet.offsetHeight, true);
    setTimeout(() => { leaving = false; close(); move(0, false); }, MS);   // a panel that is used again starts in place
  }

  for (const el of [sheet, backdrop]) {
    if (!el) continue;
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", track, { passive: false });
    el.addEventListener("touchend", (e) => stop(true, e.timeStamp));
    el.addEventListener("touchcancel", () => stop(false));
  }
}
