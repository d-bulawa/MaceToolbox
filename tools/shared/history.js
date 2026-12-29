// Browser Back inside a tool. Two parts, both on the page's own history (no reload, same document):
// 1. Views: the tool describes where it is as a short path ("targets/library"); every change of that path
//    adds an entry with the URL hash "#/<path>", Back/Forward hand the old path to apply(). A reload or a
//    link with the hash opens that view, and Back from the next tool lands on it again.
// 2. Overlays: every open modal (an element with aria-modal="true", or a <dialog open>) gets an entry of its
//    own, found by a MutationObserver, so Back closes the sheet or dialog first (an Escape keydown on it, the
//    same key every tool's dialogs already close on; native dialogs get requestClose). Closed in the UI, its
//    entry is taken back with history.go. A modal that is itself a view (reader, full player) carries
//    data-np-route and is left to part 1. Overlay entries share the URL, so a tool's own hashchange routing
//    never sees them; their popstate events are stopped before the tool's own listeners.
//
// Usage:  const nav = backHistory({ read: () => path, apply: (path) => setState(path) });
//         store.subscribe(() => nav.sync());          // after every change of the view state
//         nav.leave();                                // optional, before a view is taken down: Back returns to this scroll position
//         backHistory();                              // overlays only (tools that route by hash already)
// Call it once, early in start(), before the tool adds popstate listeners of its own.

const MODALS = '[aria-modal="true"]:not([data-np-route]), dialog[open]:not([data-np-route])';

let started = false;
let ignore = 0;          // popstate events caused by our own history.go
let route = null;        // { read, apply }
let lastPath = null;
let timer = 0;
let acted = false;       // view changes before the first tap or key (loading, defaults) replace the entry
let leftY = null;        // scroll position noted by leave(), until the new view has its entry
let lateHash = null;     // a hash set while our history.go was on its way (a sheet that closes and opens a view)

const depth = () => history.state?.npOv || 0;
const modals = () => [...document.querySelectorAll(MODALS)].filter((el) => el.isConnected);
const pathOf = () => { const m = location.hash.match(/^#\/(.*)$/); return m ? decodeURI(m[1]) : ""; };
const urlOf = (path) => `${location.pathname}${location.search}${path ? `#/${encodeURI(path)}` : ""}`;

/** Entries for overlays that opened, history.go back over those that closed in the UI; then the view. */
function reconcile() {
  if (ignore > 0) return;                          // runs again when our history.go has arrived
  const open = modals().length, d = depth();
  if (open > d) for (let n = d + 1; n <= open; n++) history.pushState({ ...history.state, npOv: n, npY: undefined }, "");
  else if (open < d) { ignore++; history.go(open - d); return; }
  if (!open) syncNow();
}

function closeTop(n) {
  for (const el of modals().slice(-n).reverse()) {
    if (el instanceof HTMLDialogElement) { if (el.requestClose) el.requestClose(); else el.close(); continue; }
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  }
  // A modal that refused (unsaved input, a confirm) keeps its place: it gets its entry back.
  requestAnimationFrame(reconcile);
}

function onPop(e) {
  // a hash the tool sets while our history.go is on its way fires a popstate of its own (state null, our
  // entries always carry npOv): it is not the go, which will still undo it, so remember it and set it again
  if (ignore > 0 && history.state == null) { lateHash = location.hash; return; }
  if (ignore > 0) {
    ignore--;
    e.stopImmediatePropagation();
    if (!ignore) {
      reconcile();
      if (!ignore && lateHash != null) {
        const h = lateHash; lateHash = null;
        if (location.hash !== h) location.hash = h;
      }
    }
    return;
  }
  const d = depth(), open = modals().length;
  if (d > open) {                                   // Forward onto an overlay that is gone: skip it
    e.stopImmediatePropagation();
    ignore++; history.go(open - d);
    return;
  }
  if (open > d) {                                   // Back with a sheet or dialog open: close it first
    closeTop(open - d);
    if (!route || pathOf() === lastPath) { e.stopImmediatePropagation(); return; }
  }
  if (!route) return;
  const path = pathOf();
  if (path === lastPath) return;
  lastPath = path;
  route.apply(path);
  const y = history.state?.npY || 0;
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
}

/** The view entry: waits while an overlay is open or our own history.go is on its way. */
function syncNow() {
  if (!route || ignore > 0 || depth() > 0 || modals().length) return;
  const path = route.read() || "", y = leftY ?? window.scrollY;
  leftY = null;
  if (path === lastPath) return;
  lastPath = path;
  if (!acted) { history.replaceState({ ...history.state }, "", urlOf(path)); return; }
  history.replaceState({ ...history.state, npY: y }, "");
  history.pushState({ npOv: 0 }, "", urlOf(path));
}
/** Notes the scroll position while the old view still stands; hiding a hero or drawing the new view moves it. */
function leave() { leftY ??= window.scrollY; }
/** After a view change; runs after the same task's DOM changes (a sheet that closes with it). */
function sync() { clearTimeout(timer); timer = setTimeout(syncNow, 0); }

/**
 * Starts Back handling for this page (once). With { read, apply } also for the tool's views:
 * read() → the current path ("" = start view), apply(path) puts the tool into that view (unknown paths
 * should fall back to the start view). Returns { sync, leave, path }: sync() after a view change (cheap, batched);
 * leave() before it, when the change itself moves the page;
 * path = the path the page was opened with (already applied when not empty).
 */
export function backHistory(opts = null) {
  if (!started) {
    started = true;
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.addEventListener("popstate", onPop);
    for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => { acted = true; }, { capture: true, once: true });
    new MutationObserver(reconcile).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", "open"] });
    // reload on an overlay entry; and every entry of ours carries a state, so a bare hash change (state null) is told apart
    if (depth() > 0 || history.state == null) history.replaceState({ ...history.state, npOv: 0 }, "");
  }
  if (opts?.read && opts?.apply && !route) {
    route = opts;
    const start = pathOf();
    if (start) route.apply(start);
    lastPath = route.read() || "";
    history.replaceState({ ...history.state, npOv: 0 }, "", urlOf(lastPath));
  }
  return { sync, leave, path: pathOf() };
}
