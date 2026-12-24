// Shared by the tools with a big working area (Mace Family's tree, Mace Travel's map, Mace Home's plan): the
// Full Screen button. It hides the header, so the working area with its own bars and panels takes the whole
// window, and asks for the browser's own full screen where there is one (not on iPhones).
//
// const full = fullScreen({ root, label, onChange });
//   root       the tool's #app element (while on it carries aria-modal, so Back (history.js) leaves full screen first)
//   label      its name for screen readers (string or () => string)
//   onChange   (on) => …  after the layout has changed
// full.button({ size, cls })   → a round button for the zoom stack; every call gives a new one, all stay in step
// full.leave(), full.active
//
// Styles: body[data-m-full] in tools/design/bundle.css hides the header; the tool's CSS drops its own margins
// under the same selector. Escape closes what is open first (sheet, popover, panel: they prevent the default),
// then full screen. Labels are translated here (np-lang).

import { getLang } from "./prefs.js";

const DE = { "Full Screen": "Vollbild", "Exit Full Screen": "Vollbild beenden" };
const st = (s) => (getLang() === "de" && DE[s]) || s;
const PATH = {
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  shrink: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
};

export function fullScreen({ root, label = "", onChange }) {
  let on = false;
  const buttons = new Set();
  const paint = (b) => {
    const text = st(on ? "Exit Full Screen" : "Full Screen");
    b.setAttribute("aria-label", text); b.title = text;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${on ? PATH.shrink : PATH.expand}</svg>`;
  };
  const overlayOpen = () => [...document.querySelectorAll('[aria-modal="true"], dialog[open]')].some((el) => el !== root);

  function show(next) {
    if (next === on) return;
    on = next;
    document.body.toggleAttribute("data-m-full", on);
    for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-label", typeof label === "function" ? label() : label]]) {
      if (on) root.setAttribute(k, v); else root.removeAttribute(k);
    }
    for (const b of buttons) { if (b.isConnected) paint(b); else buttons.delete(b); }
    onChange?.(on);
  }
  function enter() {
    show(true);
    document.documentElement.requestFullscreen?.()?.catch?.(() => {});   // refused: the page alone fills the window
  }
  function leave() {
    if (!on) return;
    show(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  // the browser's own way out (Escape, F11); with a sheet open that Escape was meant for the sheet
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && !overlayOpen()) leave(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !on || e.defaultPrevented || overlayOpen()) return;
    e.preventDefault();
    leave();
    [...buttons].find((b) => b.isConnected)?.focus({ preventScroll: true });
  });

  return {
    button({ size = "sm", cls = "" } = {}) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `m-circle m-fullbtn ${cls}`.trim();
      if (size) b.dataset.size = size;
      b.addEventListener("click", () => (on ? leave() : enter()));
      for (const old of buttons) if (!old.isConnected) buttons.delete(old);
      paint(b);
      buttons.add(b);
      return b;
    },
    leave,
    get active() { return on; },
  };
}
