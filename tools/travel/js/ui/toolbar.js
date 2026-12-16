// The bar above every view: one layer chip per person (shown or hidden, all on by default, stored per browser
// in tv-hidden) and, on the map, how far is scratched: City | Region | Country (tv-level).

import { h, personDot, personColor, seg } from "./dom.js";
import { t } from "../i18n.js";

export function layerChips(app) {
  const people = app.people();
  const vis = app.state.get().visible;
  const wrap = h("div", { class: "tv-layers", role: "group", "aria-label": t("Layers: people shown") });
  if (!people.length) {
    wrap.append(h("button", { type: "button", class: "m-chip tv-nopeople", onclick: () => app.openSettings("people") }, t("Add People")));
    return wrap;
  }
  for (const p of people) {
    const on = vis.has(p.id);
    const chip = h("button", { type: "button", class: "m-chip tv-lchip", "aria-pressed": String(on), title: on ? t("Hide {name}", { name: p.name }) : t("Show {name}", { name: p.name }),
      onclick: () => app.toggleLayer(p.id) }, personDot(p), p.name);
    chip.style.setProperty("--pc", personColor(p));
    wrap.append(chip);
  }
  return wrap;
}

export function levelSeg(app) {
  return seg([["city", t("City")], ["region", t("Region")], ["country", t("Country")]], app.state.get().level, (v) => app.setLevel(v), t("Scratch By"));
}

export function toolbar(app, { level = false } = {}) {
  return h("div", { class: "tv-toolbar" }, layerChips(app), level ? h("div", { class: "tv-levelwrap" }, h("span", { class: "tv-levellabel" }, t("Scratch By")), levelSeg(app)) : null);
}
