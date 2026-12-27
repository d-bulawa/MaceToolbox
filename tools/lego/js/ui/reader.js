// The instructions, one page at a time over the whole window (Dennis: page by page, no spread). Made for a child: two
// big arrows, swiping, a bar that fills up like bricks, a magnifier. The last page leads to the next booklet or to the
// star. A booklet that cannot be read here shows its cover, and the arrows go through all booklets of the set
// (Dennis 2026-12-27); the button with the number does that for every booklet. The place in every booklet is remembered on the device, and the screen stays on while building.
import { h, icon, iconButton, clear } from "./dom.js";
import { openBooklet } from "./pdf.js";
import { nameIn } from "../model/view.js";
import { legoPage, coverOf } from "./set.js";
import { t } from "../i18n.js";

const ZOOM = 2.2, MAX_ZOOM = 5;

export function mountReader(app, { id, book }) {
  const set = app.find(id), pdfId = set?.books[book - 1], total = set ? app.booklets(set) : 0, many = total > 1;
  const prevFocus = document.activeElement;
  let doc = null, leaf = 0, zoom = 1, gone = false, turn = 0, cache = new Map(), wake = null, finished = false, cover = false;

  const stage = h("div", { class: "lg-stage" });
  const prev = h("button", { type: "button", class: "lg-turn lg-prev", "aria-label": t("Page Back"), onclick: () => go(-1) }, icon("back"));
  const next = h("button", { type: "button", class: "lg-turn lg-next", "aria-label": t("Next Page"), onclick: () => go(1) }, icon("next"));
  const no = h("span", { class: "lg-pageno", role: "status" });
  const fill = h("i");
  const track = h("div", { class: "lg-track", "aria-hidden": "true" }, fill);
  const zoomBtn = iconButton("zoom", t("Bigger"), () => { zoom = zoom > 1 ? 1 : ZOOM; show(); }, { "aria-pressed": "false" });
  const splitBtn = app.grown ? iconButton("split", t("Cut Double Pages"), () => {
    const v = doc.split ? "0" : "1"; app.setSplit(id, book, v); cache.clear(); leaf = doc.setSplit(v, leaf); show();
  }, { "aria-pressed": "false" }) : null;
  const el = h("div", { class: "lg-reader", role: "dialog", "aria-modal": "true", "data-np-route": "", "aria-label": set ? `${nameIn(set)}, ${t("Booklet {n}", { n: book })}` : t("Instructions"), tabindex: "-1" },
    h("div", { class: "lg-readbar" }, iconButton("close", t("Close"), close, { class: "lg-closebtn" }),
      many ? h("button", { type: "button", class: "lg-bookno", title: t("Next Booklet"), "aria-label": `${t("Booklet {n}", { n: book })}, ${t("Next Booklet")}`, onclick: () => other(1) }, icon("book"), `${book}/${total}`) : null,
      track, no, splitBtn, zoomBtn),
    prev, stage, next);

  function close() { app.up({ view: "set", id }); }
  /** The next or previous booklet of the set, round and round. */
  const other = (d) => { if (many) app.go({ view: "build", id, book: ((book - 1 + d + total) % total) + 1 }); };
  const size = () => ({ w: stage.offsetWidth, h: stage.offsetHeight });
  /** Drawn pages around the current one; a page is drawn once per size and zoom. */
  function drawn(i, z = 1) {
    const { w, h: hh } = size(), key = `${i}/${z}/${w}x${hh}`;
    if (!cache.has(key)) { const p = doc.draw(i, w, hh, z); cache.set(key, p); p.catch(() => cache.delete(key)); while (cache.size > 6) cache.delete(cache.keys().next().value); }
    return cache.get(key);
  }
  const waiting = (p) => h("div", { class: "lg-wait", role: "status", "aria-label": t("Loading…") }, [0, 1, 2, 3].map((i) => h("span", { "data-on": p != null && p * 4 > i ? "" : null }, icon("brick"))));

  function controls() {
    const n = doc?.count || 0;
    prev.disabled = cover ? !many : !doc || (leaf === 0 && !finished); next.disabled = cover ? !many : !doc || finished;
    prev.setAttribute("aria-label", t(cover ? "Previous Booklet" : "Page Back")); next.setAttribute("aria-label", t(cover ? "Next Booklet" : "Next Page"));
    track.style.visibility = cover ? "hidden" : "";
    no.textContent = n ? String(Math.min(leaf + 1, n)) : "";
    if (n) no.setAttribute("aria-label", t("Page {n} of {of}", { n: leaf + 1, of: n }));
    fill.style.width = n ? `${((finished ? n : leaf + 1) / n) * 100}%` : "0";
    zoomBtn.disabled = !doc || finished; zoomBtn.setAttribute("aria-pressed", String(zoom > 1));
    clear(zoomBtn, icon(zoom > 1 ? "unzoom" : "zoom", ""));
    zoomBtn.title = t(zoom > 1 ? "Smaller" : "Bigger"); zoomBtn.setAttribute("aria-label", zoomBtn.title);
    if (splitBtn) { splitBtn.disabled = !doc || finished; splitBtn.setAttribute("aria-pressed", String(!!doc?.split)); }
  }
  async function show() {
    const mine = ++turn;
    finished = false;
    controls();
    app.setProgress(id, book, { leaf, of: doc.count });
    const slow = setTimeout(() => { if (mine === turn) clear(stage, waiting()); }, 250);
    try {
      const canvas = await drawn(leaf, zoom);
      if (gone || mine !== turn) return;
      canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", t("Page {n} of {of}", { n: leaf + 1, of: doc.count }));
      stage.toggleAttribute("data-zoom", zoom > 1);
      clear(stage, canvas);
      if (zoom > 1) { stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2; stage.scrollTop = 0; }
      else for (const i of [leaf + 1, leaf - 1]) if (i >= 0 && i < doc.count) drawn(i).catch(() => {});
    } catch (err) { if (!gone && mine === turn) failed(err); } finally { clearTimeout(slow); }
  }
  // Pinching (also on a touchpad: Ctrl + wheel) enlarges the page only, never the buttons (Dennis 2026-12-27).
  let settle = 0;
  /** Enlarges the page around a point of the screen; the picture is stretched at once and drawn sharp afterwards. */
  function zoomTo(z, x, y) {
    const canvas = stage.querySelector("canvas");
    if (!doc || finished || !canvas) return;
    z = Math.max(1, Math.min(MAX_ZOOM, z));
    const a = canvas.getBoundingClientRect(), k = z / zoom, fx = (x - a.left) / a.width, fy = (y - a.top) / a.height;
    if (k === 1) return;
    cache.clear();   // the kept drawing is about to be stretched
    turn++;   // a drawing still under way would undo this
    zoom = z;
    canvas.style.width = `${a.width * k}px`; canvas.style.height = `${a.height * k}px`;
    stage.toggleAttribute("data-zoom", zoom > 1);
    const b = canvas.getBoundingClientRect();
    stage.scrollLeft += b.left + fx * b.width - x; stage.scrollTop += b.top + fy * b.height - y;
    controls();
    clearTimeout(settle); settle = setTimeout(sharpen, 180);
  }
  async function sharpen() {
    if (gone || !doc || finished) return;
    if (zoom < 1.05) { zoom = 1; show(); return; }
    const mine = ++turn, { w, h: hh } = size();
    try {
      const canvas = await doc.draw(leaf, w, hh, zoom);   // not kept: every pinch has another size
      if (gone || mine !== turn) return;
      canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", t("Page {n} of {of}", { n: leaf + 1, of: doc.count }));
      const { scrollLeft, scrollTop } = stage;
      stage.querySelector("canvas")?.replaceWith(canvas);
      stage.scrollLeft = scrollLeft; stage.scrollTop = scrollTop;
    } catch { /* the stretched picture stays */ }
  }
  function go(d) {
    if (cover) { other(d); return; }
    if (!doc) return;
    if (finished) { if (d < 0) show(); return; }
    if (d > 0 && leaf >= doc.count - 1) { finish(); return; }
    const to = Math.max(0, leaf + d);
    if (to === leaf) return;
    leaf = to; zoom = 1; show();
  }
  function finish() {
    turn++; finished = true; zoom = 1;
    stage.removeAttribute("data-zoom");
    controls();
    const more = book < total;
    const button = more
      ? h("button", { type: "button", class: "lg-build", onclick: () => app.go({ view: "build", id, book: book + 1 }) }, icon("book"), h("b", {}, String(book + 1)), icon("next"))
      : h("button", { type: "button", class: "lg-build", onclick: () => { app.mark(id, "built", true); close(); } }, icon("star"), h("span", {}, t("Built!")), icon("check"));
    clear(stage, h("div", { class: "lg-finish" }, h("div", { class: "lg-party", "aria-hidden": "true" }, Array.from({ length: 24 }, (_, i) => { const b = h("i"); b.style.setProperty("--i", i); b.style.setProperty("--c", `var(--chart-${(i % 7) + 1})`); b.style.setProperty("--x", `${(i * 37) % 100}%`); return b; })),
      h("span", { class: "lg-bigstar" }, icon("star")), h("p", { class: "m-heading" }, more ? t("Great! On to booklet {n}.", { n: book + 1 }) : t("You did it!")), button));
    button.focus({ preventScroll: true });
  }

  /** LEGO does not let the browser read its file (no server) or there is no connection: the cover, and LEGO one tap away. */
  function failed(err) {
    if (err) console.warn("Mace Lego: booklet not shown:", err.message || err);
    doc?.close(); doc = null; cover = true; controls();
    const pick = h("input", { type: "file", accept: "application/pdf,.pdf", class: "lg-hidden", "aria-label": t("Choose the Booklet") });
    pick.addEventListener("change", async () => { const f = pick.files?.[0]; if (f) { await app.keepPdf(id, book, f); start(); } });
    clear(stage, h("div", { class: "lg-failed" },
      set ? h("div", { class: "lg-bigcover", role: "img", "aria-label": t("Booklet {n}", { n: book }) }, coverOf(app, set, book)) : h("span", { class: "lg-emptyico" }, icon("sad")),
      h("a", { class: "lg-build", href: pdfId ? `https://assets.prod.dbix.i.lego.com/pdf/${id}/${pdfId}.pdf` : legoPage(id), target: "_blank", rel: "noopener noreferrer" }, icon("book"), h("span", {}, t("Open at LEGO")), icon("external")),
      h("div", { class: "lg-forgrown" }, h("p", {}, app.server ? t("For grown-ups: the Lego server cannot be reached or could not fetch the booklet. A downloaded booklet works as well; it stays on this device.") : t("For grown-ups: without the home server, download the booklet at LEGO and choose the file here. It then opens page by page and stays on this device.")),
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => pick.click() }, icon("file", ""), t("Choose the Booklet")), pick,
        app.server ? h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => start() }, icon("sync", ""), t("Try Again")) : null)));
  }
  async function start() {
    cover = false;
    if (!app.opens(id, book)) { failed(); return; }
    clear(stage, waiting(0)); controls();
    try {
      const d = await openBooklet(await app.booklet(id, book), { split: app.split(id, book), onProgress: (p) => { if (!doc && !gone) clear(stage, waiting(p)); } });
      if (gone) { d.close(); return; }
      doc = d;
      const at = app.progress(id, book);
      leaf = at && at.of === doc.count && at.leaf < at.of - 1 ? at.leaf : 0;   // a finished booklet starts again
      await show();
    } catch (err) { if (!gone) failed(err); }
  }

  // swipe (not while enlarged: then the finger moves the page)
  let from = null;
  stage.addEventListener("pointerdown", (e) => { from = zoom === 1 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  stage.addEventListener("pointerup", (e) => { if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y; from = null; if (Math.abs(dx) > 45 && Math.abs(dx) > 1.4 * Math.abs(dy)) go(dx < 0 ? 1 : -1); });
  stage.addEventListener("pointercancel", () => { from = null; });
  let pinch = null;
  const span = ([a, b]) => ({ d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
  el.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { from = null; pinch = { d: span(e.touches).d, zoom }; } }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (e.touches.length < 2) return;
    if (e.cancelable) e.preventDefault();
    if (pinch && e.touches.length === 2) { const s = span(e.touches); zoomTo((pinch.zoom * s.d) / pinch.d, s.x, s.y); }
  }, { passive: false });
  for (const type of ["touchend", "touchcancel"]) el.addEventListener(type, (e) => { if (e.touches.length < 2) pinch = null; });
  el.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(zoom * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), e.clientX, e.clientY); }, { passive: false });
  el.addEventListener("gesturestart", (e) => e.preventDefault());   // Safari
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (zoom > 1) { zoom = 1; show(); } else close(); }
    else if (["ArrowRight", "PageDown"].includes(e.key) && zoom === 1) { e.preventDefault(); go(1); }
    else if (["ArrowLeft", "PageUp"].includes(e.key) && zoom === 1) { e.preventDefault(); go(-1); }
    else if (e.key === "Tab") {
      const items = [...el.querySelectorAll("button:not([disabled]), a[href]")].filter((x) => x.offsetParent !== null);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  };
  document.addEventListener("keydown", onKey, true);
  let timer = 0;
  const onResize = () => { clearTimeout(timer); timer = setTimeout(() => { if (doc && !finished) show(); }, 150); };
  window.addEventListener("resize", onResize);
  const awake = async () => { if (!document.hidden) try { const w = await navigator.wakeLock?.request("screen"); if (gone) w?.release(); else wake = w; } catch { /* not allowed */ } };
  document.addEventListener("visibilitychange", awake);
  awake();

  document.body.append(el);
  document.body.classList.add("lg-locked");
  el.focus({ preventScroll: true });
  start();
  return {
    destroy() {
      gone = true; doc?.close(); cache.clear(); clearTimeout(timer); clearTimeout(settle);
      wake?.release().catch(() => {});
      document.removeEventListener("keydown", onKey, true); document.removeEventListener("visibilitychange", awake); window.removeEventListener("resize", onResize);
      el.remove(); document.body.classList.remove("lg-locked");
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
    },
  };
}
