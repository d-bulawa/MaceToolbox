// Shared by every tool with a hero image (Mace Design standard, Dennis 2026-12-24): the full-width picture of
// the tool behind the header. It scrolls away with the page until only its lower edge is left as the backdrop
// of the header, which stays in place. Looks: "Hero image" in tools/design/bundle.css.
//
// const hero = heroImage({ src: "../../images/heroes/meals.webp", focus: "50%" });   src relative to the page
// app.prepend(hero.el);  header.after(hero.space);      picture behind the page, room between header and content
// hero.attach(header);                                  again after the header was built anew
// hero.set("full" | "slim");                            slim: only the header backdrop (detail pages, editors)
// hero.toStart();                                       top of a new view; a hero that is scrolled away stays away
//
// hero.collapse({ smooth });                            scrolls the picture away (a details panel needs the room); resolves when it is gone
//
// Tools that fill the window (Mace Family): <html data-m-hero-open> while the picture is not scrolled away yet;
// inner scroll areas and wheel zoom wait until it is gone.
//   .m-herofill       wraps everything below the header; as high as the window below it, and shorter by what the
//                     picture still takes (--m-hero-rest), so nothing at its lower edge is ever below the fold
//   hero.fill(el)     for an element that zooms with the wheel or is dragged (plan, map, graph): the wheel scrolls
//                     the picture away first and zooms after a short pause, dragging makes room by itself
// Sets on <html>: data-m-hero, --m-head (height of the header) and --m-hero-p (0 = picture open, 1 = scrolled
// away), --m-hero-room (height of the open picture below the header) and --m-hero-rest (what is left of it). Sticky parts of a page sit at top: var(--m-head) and fade their background in with --m-hero-p.

const div = (cls) => { const d = document.createElement("div"); d.className = cls; d.setAttribute("aria-hidden", "true"); return d; };

export function heroImage({ src, focus = "50%" }) {
  const root = document.documentElement;
  const el = div("m-heroimg"), space = div("m-herospace");
  let header = null, height = 0, head = 0, room = 0, last = null, lastRest = null;
  root.style.setProperty("--m-hero-img", `url("${new URL(src, document.baseURI).href}")`);
  root.style.setProperty("--m-hero-x", focus);

  /** How far the picture is scrolled away; the backdrop is complete just before the content reaches the header. */
  function update() {
    let p = 1;
    if (root.dataset.mHero === "full") {
      const rest = height - head - window.scrollY;
      const to = height - head - space.offsetHeight + 2, from = to + Math.min(80, space.offsetHeight * 0.4);   // late: only over the last stretch
      p = Math.min(1, Math.max(0, (from - rest) / Math.max(1, from - to)));
    }
    root.toggleAttribute("data-m-hero-open", p < 1);
    const rest = p < 1 ? Math.max(0, Math.round(room - window.scrollY)) : 0;
    if (rest !== lastRest) { lastRest = rest; root.style.setProperty("--m-hero-rest", `${rest}px`); }
    p = p.toFixed(3);
    if (p !== last) { last = p; root.style.setProperty("--m-hero-p", p); }
  }
  function measure() {
    height = el.offsetHeight;
    head = header?.offsetHeight || 0;
    if (head) root.style.setProperty("--m-head", `${head}px`);
    room = space.offsetHeight;
    root.style.setProperty("--m-hero-room", `${room}px`);
    update();
  }
  /** Scroll position at which the content has reached the header. */
  const away = () => (space.offsetHeight ? Math.max(0, space.getBoundingClientRect().bottom + window.scrollY - head) : 0);
  const size = new ResizeObserver(measure);
  size.observe(el);
  window.addEventListener("scroll", update, { passive: true });

  async function collapse({ smooth = false } = {}) {
    if (window.scrollY < away()) window.scrollTo({ top: away(), behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    for (const end = performance.now() + 700; root.hasAttribute("data-m-hero-open") && performance.now() < end;) await new Promise(requestAnimationFrame);
  }

  return {
    el, space, collapse,
    /** Height the open picture takes below the header (0 when slim or in full screen). */
    get room() { return space.offsetHeight; },
    fill(area) {
      let paged = 0, from = null;   // paged: last wheel event that scrolled the page; the same turn of the wheel does not zoom
      area.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        if (root.hasAttribute("data-m-hero-open")) { paged = e.timeStamp; e.stopImmediatePropagation(); return; }
        if (e.timeStamp - paged < 250) { paged = e.timeStamp; e.stopImmediatePropagation(); e.preventDefault(); }
      }, { capture: true, passive: false });
      area.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY }; }, true);
      area.addEventListener("pointermove", (e) => {
        if (!from || !e.buttons || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
        from = null;
        if (root.hasAttribute("data-m-hero-open")) collapse({ smooth: true });
      }, true);
    },
    attach(next) {
      if (header) size.unobserve(header);
      header = next;
      size.observe(header);
      measure();
    },
    set(mode) {
      if (root.dataset.mHero === mode) return;
      root.dataset.mHero = mode;
      measure();
    },
    toStart() { window.scrollTo({ top: Math.min(window.scrollY, away()) }); },
  };
}
