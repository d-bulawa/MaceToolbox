// Shared by every tool with alerts: the Alerts button in the header (Mace Design standard, Dennis 2026-12-22).
//
// A round bell button right of the search with a dot while something needs attention, like on the dashboard.
// A tap opens the list; a tap on an entry goes to it. Counts never sit on the header tabs.
//
// const alerts = headerAlerts({ onOpen: () => items });     items are read again on every opening
// header.append(alerts.el);
// alerts.update(items);                                      after every data change (dot and label)
// item = { title, detail, level: "warn" (default) | "critical", onClick }     "critical" (red) only for real failures

import { h } from "./dom.js";
import { getLang } from "./prefs.js";
import { openPopover, closePopover } from "./popover.js";

const DE = { "Alerts": "Hinweise", "Alerts ({n})": "Hinweise ({n})", "Nothing needs your attention.": "Alles in Ordnung." };
const st = (s, v = {}) => ((getLang() === "de" && DE[s]) || s).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

function bell() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>';
  return s;
}

export function headerAlerts({ onOpen }) {
  const dot = h("span", { class: "m-alertdot", "aria-hidden": "true", hidden: true });
  const el = h("button", { type: "button", class: "m-circle m-alertbtn", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => {
    const items = onOpen();
    openPopover({ id: "alerts", anchor: el, label: st("Alerts"), width: 340, content: () => h("div", { class: "m-alerts" },
      h("div", { class: "m-pop-title" }, st("Alerts")),
      items.length ? items.map((a) => h("button", { type: "button", class: "m-alert", "data-level": a.level || "warn", onclick: () => { closePopover(); a.onClick?.(); } },
        h("span", { class: "m-alert-dot", "aria-hidden": "true" }), h("span", { class: "m-alert-text" }, h("b", {}, a.title), a.detail ? h("span", {}, a.detail) : null)))
        : h("div", { class: "m-pop-empty" }, st("Nothing needs your attention."))) });
  } }, bell(), dot);
  function update(items) {
    const label = items.length ? st("Alerts ({n})", { n: items.length }) : st("Alerts");
    el.setAttribute("aria-label", label); el.title = label;
    dot.hidden = !items.length;
    dot.dataset.level = items.some((a) => a.level === "critical") ? "critical" : "warn";
  }
  update([]);
  return { el, update };
}
