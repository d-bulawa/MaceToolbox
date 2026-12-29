// Shared by every tool: the header logo opens the tool overview (app launcher), the same grid the
// dashboard shows when its logo is clicked. Dashboard tile first, then the favorites in their order
// ("np-favorites"), then all other cards alphabetically by the shown name. The list comes from the dashboard
// (custom.js writes "np-apps" to localStorage on the same origin); before the dashboard has been
// opened once (or on GitHub Pages without it), a built-in list of the own tools is used.
// Styles: launcher.css next to this file (loaded once by launcherLogo, tokens only).

import { h } from "./dom.js";
import { getLang } from "./prefs.js";
import { openPopover, closePopover, isOpen } from "./popover.js";

const TEXT = {
  en: { open: "All tools", dashboard: "Dashboard", favorites: "Favorites", all: "All Tools" },
  de: { open: "Alle Tools", dashboard: "Dashboard", favorites: "Favoriten", all: "Alle Tools" },
};
const tx = (k) => (TEXT[getLang()] || TEXT.en)[k];

// [card name, shown name, folder, icon/picture]. The shown name is the English tool name of the title
// "Mace <Name>", in every UI language, never translated.
// Fallback without the dashboard's list: own tools only, relative to this file (works under /<repo>/ too)
const OWN = [
  ["Audiobooks", "Audiobooks", "audiobooks", "audiobooks"], ["Family Tree", "Family", "family", "family-tree"], ["Games", "Games", "games", "games"],
  ["Health", "Health", "health", "health"],
  ["Lego", "Lego", "lego", "lego"], ["Library", "Library", "library", "library"], ["Meals", "Meals", "meals", "meals"], ["Military", "Military", "military", "military"],
  ["Money", "Money", "money", "money"], ["Music Player", "Music", "music-player", "music-player"],
  ["PDF Editor", "PDF", "pdf-editor", "pdf-editor"], ["Smart Home", "Home", "home", "smart-home"],
  ["Status", "Status", "status", "status"], ["Travel", "Travel", "travel", "travel"],
];
// tools whose card image is still an svg placeholder without the name baked in
const SVG_TILES = new Set([]);
const here = (p) => new URL(p, import.meta.url).href;

function readApps() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem("np-apps") || "null"); } catch { /* ignore */ }
  if (data && Array.isArray(data.items) && data.items.length) {
    // lists stored before Toolbox 0.27 still name the removed .webp icons
    data.items.forEach((it) => { if (it.icon) it.icon = it.icon.replace(/(\/images\/icons\/[^/]+)\.webp$/, "$1.png"); });
    return data;
  }
  return {
    dashboard: null,
    items: OWN.map(([name, label, dir, slug]) => ({
      name, label, href: here(`../${dir}/index.html`), img: here(`../../images/tiles/${slug}.${SVG_TILES.has(slug) ? "svg" : "webp"}`), titled: !SVG_TILES.has(slug),
      icon: here(`../../images/icons/${slug}.png`),
    })),
  };
}
function readFavorites() {
  try { const f = JSON.parse(localStorage.getItem("np-favorites") || "null"); return Array.isArray(f) ? f : []; } catch { return []; }
}

let cssDone = false;
function ensureCss() {
  if (cssDone) return;
  cssDone = true;
  document.head.append(h("link", { rel: "stylesheet", href: here("./launcher.css") }));
}

function tile({ name, label, href, img, icon: cut, titled, colors, current, logo }) {
  const icon = h("span", { class: "lx-icon", "aria-hidden": "true" });
  if (colors) { icon.style.setProperty("--lx-g1", colors[0]); icon.style.setProperty("--lx-g2", colors[1]); }
  if (logo) { icon.classList.add("lx-logo"); icon.append(h("img", { src: logo, alt: "" })); }
  else if (cut) { icon.classList.add("lx-cut"); icon.append(h("img", { src: cut, alt: "" })); }
  else if (img) {
    // only show the picture once it really loads (the fallback list may name a file that is missing)
    const probe = new Image();
    probe.onload = () => { icon.classList.add("lx-has-img"); icon.style.setProperty("--lx-img", `url("${img}")`); };
    probe.src = img;
    if (titled) icon.classList.add("lx-titled");
  }
  return h("a", { class: "lx-app", href,
    title: label, "aria-current": current ? "page" : null, onclick: () => closePopover({ restoreFocus: false }) },
  icon, h("span", { class: "lx-name", text: label }));
}

/**
 * launcherLogo(img, { current, dashboardUrl }) → the header logo as a button that opens the overview.
 * It shows the orange icon of the tool and turns into the Toolbox logo (img) on hover, focus or while open.
 * current: card name of this tool (names the icon file, marked in the grid). dashboardUrl: fallback address of the dashboard.
 */
export function launcherLogo(img, { current = "", dashboardUrl = "" } = {}) {
  ensureCss();
  // orange icon of this tool in front, the Toolbox logo on the back (bundle.css .m-logo-coin); without
  // a file for the tool the logo stays visible
  const coin = h("span", { class: "m-logo-coin", "aria-hidden": "true" });
  if (current) {
    const icon = h("img", { alt: "" });
    icon.addEventListener("error", () => { coin.dataset.noicon = ""; });
    icon.src = here(`../../images/icons/${current.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`);
    coin.append(h("span", { class: "m-logo-front" }, icon));
  } else coin.dataset.noicon = "";
  coin.append(h("span", { class: "m-logo-back" }, img));
  const btn = h("button", { type: "button", class: "m-logo lx-btn", "aria-haspopup": "dialog", "aria-expanded": "false",
    "aria-label": tx("open"), title: tx("open") }, coin);
  btn.addEventListener("click", () => {
    if (isOpen("launcher")) { closePopover(); return; }
    btn.setAttribute("aria-label", tx("open"));
    btn.title = tx("open");
    openPopover({ id: "launcher", anchor: btn, label: tx("open"), width: 392, focus: false, content: () => content(current, dashboardUrl) });
  });
  return btn;
}

function content(current, dashboardUrl) {
  const data = readApps();
  const favs = readFavorites();
  const byName = new Map(data.items.map((it) => [it.name, it]));
  // lists stored before Toolbox 0.29.2 have no label
  const labelOf = (it) => it.label || OWN.find(([name]) => name === it.name)?.[1] || it.name;
  const mk = (it) => tile({ ...it, label: labelOf(it), current: it.name === current });
  const favItems = favs.filter((n) => byName.has(n)).map((n) => byName.get(n));
  const rest = data.items.filter((it) => !favs.includes(it.name))
    .sort((a, b) => labelOf(a).localeCompare(labelOf(b), "en"));
  const dash = data.dashboard || dashboardUrl || here("../../");
  const root = h("div", { class: "lx-root" },
    h("div", { class: "lx-grid lx-top" }, tile({ label: tx("dashboard"), href: dash, logo: here("../../images/logo.png") })));
  [[tx("favorites"), favItems], [tx("all"), rest]].forEach(([title, list]) => {
    if (!list.length) return;
    root.append(h("div", { class: "lx-title", text: title }), h("div", { class: "lx-grid" }, list.map(mk)));
  });
  return root;
}
