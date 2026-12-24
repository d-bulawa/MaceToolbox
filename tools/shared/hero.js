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
// Sets on <html>: data-m-hero, --m-head (height of the header) and --m-hero-p (0 = picture open, 1 = scrolled
// away). Sticky parts of a page sit at top: var(--m-head) and fade their background in with --m-hero-p.

const div = (cls) => { const d = document.createElement("div"); d.className = cls; d.setAttribute("aria-hidden", "true"); return d; };

export function heroImage({ src, focus = "50%" }) {
  const root = document.documentElement;
  const el = div("m-heroimg"), space = div("m-herospace");
  let header = null, height = 0, head = 0, last = null;
  root.style.setProperty("--m-hero-img", `url("${new URL(src, document.baseURI).href}")`);
  root.style.setProperty("--m-hero-x", focus);

  /** How far the picture is scrolled away; the backdrop is complete just before the content reaches the header. */
  function update() {
    let p = 1;
    if (root.dataset.mHero === "full") {
      const rest = height - head - window.scrollY;
      const from = Math.min(230, (height - head) * 0.75), to = 90;
      p = Math.min(1, Math.max(0, (from - rest) / Math.max(1, from - to)));
    }
    p = p.toFixed(3);
    if (p !== last) { last = p; root.style.setProperty("--m-hero-p", p); }
  }
  function measure() {
    height = el.offsetHeight;
    head = header?.offsetHeight || 0;
    if (head) root.style.setProperty("--m-head", `${head}px`);
    update();
  }
  const size = new ResizeObserver(measure);
  size.observe(el);
  window.addEventListener("scroll", update, { passive: true });

  return {
    el, space,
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
    toStart() {
      const away = root.dataset.mHero === "full" ? space.getBoundingClientRect().bottom + window.scrollY - head : 0;
      window.scrollTo({ top: Math.min(window.scrollY, Math.max(0, away)) });
    },
  };
}
