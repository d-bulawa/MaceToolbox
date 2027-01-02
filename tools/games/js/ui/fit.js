// Two pieces of the game details that fit themselves to their width: tags on one line with a "+X" badge,
// and a text cut to a few lines with "… read more" at its end.
import { h } from "./dom.js";
import { t } from "../i18n.js";

/** Call fn when el has its first size and whenever its width changes (not for height changes fn causes itself). */
function onWidth(el, fn) {
  let width = -1;
  new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fn(); } }).observe(el);
}

/** One line of tags; what does not fit is counted in a "+X" badge, a tap on it shows them all. */
export function tagLine(names) {
  const tags = names.map((text) => h("span", { class: "gm-tag", text }));
  const more = h("button", { type: "button", class: "gm-tag gm-tagmore", hidden: true });
  const box = h("div", { class: "gm-tags gm-tagline", tabindex: "-1" }, tags, more);
  let all = false;
  const fits = () => box.scrollWidth <= box.clientWidth;
  function fit() {
    if (all) return;
    for (const x of tags) { x.hidden = false; delete x.dataset.shrink; }
    more.hidden = true;
    let shown = tags.length;
    while (!fits() && shown > 1) {
      tags[--shown].hidden = true;
      more.hidden = false;
      more.textContent = `+${tags.length - shown}`;
    }
    if (!fits()) tags[0].dataset.shrink = "";   // a single tag wider than the line is cut
    const rest = names.slice(shown).join(", ");
    more.title = rest;
    more.setAttribute("aria-label", t("Show {n} more: {names}", { n: tags.length - shown, names: rest }));
  }
  more.addEventListener("click", () => {
    all = true;
    for (const x of tags) { x.hidden = false; delete x.dataset.shrink; }
    more.hidden = true;
    box.dataset.all = "";
    box.focus({ preventScroll: true });
  });
  onWidth(box, fit);
  return box;
}

/** Paragraph cut to `lines` lines at a word, followed by "… read more"; expanded it ends with "show less". */
export function readMore(text, lines = 3) {
  const words = String(text).trim().split(/\s+/);
  const body = document.createTextNode(""), dots = document.createTextNode("");
  const toggle = h("button", { type: "button", class: "gm-readmore" });
  const p = h("p", { class: "gm-summary" }, body, dots, toggle);
  let open = false;
  function fit() {
    body.data = open ? String(text).trim() : words.join(" ");
    dots.data = " ";
    toggle.hidden = !open;
    toggle.textContent = t(open ? "show less" : "read more");
    toggle.setAttribute("aria-expanded", String(open));
    if (open) return;
    const max = Number.parseFloat(getComputedStyle(p).lineHeight) * lines + 2;
    const fits = () => p.getBoundingClientRect().height <= max;
    if (fits()) return;
    toggle.hidden = false;
    dots.data = " … ";
    let lo = 1, hi = words.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      body.data = words.slice(0, mid).join(" ");
      if (fits()) lo = mid; else hi = mid - 1;
    }
    body.data = words.slice(0, lo).join(" ").replace(/[\s.,;:–-]+$/, "");
  }
  toggle.addEventListener("click", () => { open = !open; fit(); });
  onWidth(p, fit);
  return p;
}
