// Drag and drop for the booklets of a set (Grown-Up Mode): with the mouse at once, with a finger after a short press
// (a quick swipe still scrolls the page), Alt + arrow keys on the keyboard. The others make room while dragging.

const HOLD = 280, MOVE = 6;

/** box: the grid; its children with data-key can be moved. onDrop(keys) after a change, onMove() after every step. */
export function reorderable(box, { onDrop, onMove, onBusy }) {
  const items = () => [...box.querySelectorAll(":scope > [data-key]")];
  const keys = () => items().map((x) => x.dataset.key);
  let drag = null;   // { el, id, x, y, dx, dy, on, before, timer }

  function lift() {
    if (!drag.el.isConnected) { end(false); return; }   // the page was built anew meanwhile
    const r = drag.el.getBoundingClientRect();
    drag.on = true; drag.before = keys().join(); drag.dx = drag.x - r.left; drag.dy = drag.y - r.top;
    drag.el.setAttribute("data-drag", "");
    onBusy?.(true);
    follow(drag.x, drag.y);
  }
  function follow(x, y) {
    const { el } = drag;
    const over = items().find((o) => { if (o === el) return false; const r = o.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; });
    if (over) {
      const list = items();
      over[list.indexOf(over) > list.indexOf(el) ? "after" : "before"](el);
      onMove?.();
    }
    el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${x - drag.dx - r.left}px, ${y - drag.dy - r.top}px) scale(1.05)`;
  }
  function end(drop) {
    const d = drag;
    if (!d) return;
    drag = null;
    clearTimeout(d.timer);
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); document.removeEventListener("keydown", esc, true);
    if (!d.on) return;
    d.el.removeAttribute("data-drag"); d.el.style.transform = "";
    // the click after letting go must not open the booklet
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, true), 60);
    if (!drop) { const by = new Map(items().map((x) => [x.dataset.key, x])); for (const k of d.before.split(",").reverse()) box.prepend(by.get(k)); onMove?.(); }
    onBusy?.(false);
    if (drop && keys().join() !== d.before) onDrop(keys());
  }
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.on) { e.preventDefault(); follow(e.clientX, e.clientY); return; }
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < MOVE) return;
    if (e.pointerType === "touch") { end(false); return; }   // a swipe
    lift(); if (drag) follow(e.clientX, e.clientY);
  };
  const up = (e) => { if (e.pointerId === drag?.id) end(true); };
  const cancel = (e) => { if (e.pointerId === drag?.id) end(false); };
  const esc = (e) => { if (drag?.on && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(false); } };

  box.addEventListener("pointerdown", (e) => {
    const el = e.target.closest("[data-key]");
    if (!el || !box.contains(el) || !e.isPrimary || e.button !== 0 || drag || e.target.closest("[data-nodrag]")) return;
    drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    if (e.pointerType === "touch") drag.timer = setTimeout(() => { if (drag) lift(); }, HOLD);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); document.addEventListener("keydown", esc, true);
  });
  box.addEventListener("touchmove", (e) => { if (drag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  box.addEventListener("dragstart", (e) => e.preventDefault());
  box.addEventListener("contextmenu", (e) => { if (drag) e.preventDefault(); });
  box.addEventListener("keydown", (e) => {
    const el = e.target.closest("[data-key]"), d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!el || !d || !e.altKey) return;
    e.preventDefault();
    const list = items(), to = list[list.indexOf(el) + d];
    if (!to) return;
    to[d > 0 ? "after" : "before"](el); onMove?.(); onDrop(keys());
  });
}
