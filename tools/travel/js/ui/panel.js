// Details of the selected country, region or city: who has been there, the visits behind it (a click edits one)
// and "Add Visit" with the place filled in. Floats over the map on wide screens, sits below it on phones.

import { h, clear, icon, iconButton, personDot } from "./dom.js";
import { countryName, regionLabel, continentOf, geoCentroid, loadRegions } from "../model/geo.js";
import { scratchIndex } from "../model/scratch.js";
import { daysOf } from "../model/travel.js";
import { t, tn, num, fmtRange, getLang } from "../i18n.js";

export const TRANSPORT_ICON = { auto: "auto", flight: "plane", car: "car", train: "train", ship: "ship" };
export const TRANSPORT_LABEL = { auto: "Automatic", flight: "Flight", car: "Car", train: "Train", ship: "Ship" };

/** One visit as a button row (also used in the trips list). */
export function visitRow(app, v, { showCountry = true } = {}) {
  const lang = getLang();
  const people = new Map(app.people().map((p) => [p.id, p]));
  const where = [v.place.level !== "country" && v.place.regionName && v.place.regionName !== v.place.name ? v.place.regionName : "", showCountry && v.place.level !== "country" ? countryName(app.geo.countries, v.place.country, lang) : ""].filter(Boolean).join(" · ");
  return h("button", { type: "button", class: "tv-visit", onclick: () => app.editVisit(v.id) },
    h("span", { class: "tv-vicon", title: t(TRANSPORT_LABEL[v.transport]) }, icon(TRANSPORT_ICON[v.transport] || "pin")),
    h("span", { class: "tv-vtext" },
      h("b", {}, v.place.level === "country" ? countryName(app.geo.countries, v.place.country, lang) : v.place.name || t("Unknown Place")),
      h("span", {}, [fmtRange(v.from, v.to), where].filter(Boolean).join(" · "))),
    h("span", { class: "tv-vmeta" },
      v.photos ? h("span", { class: "tv-vphotos", title: tn(v.photos, "{n} photo", "{n} photos") }, icon("photo"), num(v.photos)) : null,
      h("span", { class: "tv-vpeople" }, v.people.map((id) => people.get(id)).filter(Boolean).map((p) => { const d = personDot(p); d.title = p.name; return d; }))));
}

export function renderPanel(app, host) {
  const sel = app.state.get().selected;
  host.hidden = !sel;
  const scrim = host.parentElement?.querySelector(".tv-panelscrim");
  if (scrim) scrim.hidden = !sel;
  if (!sel) { host.replaceChildren(); host.closest(".tv-mapcard")?.removeAttribute("data-tv-panelfull"); return; }
  const lang = getLang();
  const { countries } = app.geo;
  const idx = scratchIndex(app.visits());
  let title = "", sub = "", entry = null, place = null;
  if (sel.kind === "country") {
    title = countryName(countries, sel.id, lang); sub = t(continentOf(countries, sel.id) || "");
    entry = idx.countries.get(sel.id);
    const fs = countries.byId.get(sel.id) || [];
    const c = fs.length ? geoCentroid(fs.reduce((a, b) => (b.box && a.box && (b.box.e - b.box.w) * (b.box.n - b.box.s) > (a.box.e - a.box.w) * (a.box.n - a.box.s) ? b : a))) : null;
    place = { name: countryName(countries, sel.id, "en"), country: sel.id, lat: c ? +c[1].toFixed(4) : null, lon: c ? +c[0].toFixed(4) : null, level: "country", region: "", regionName: "" };
  } else if (sel.kind === "region") {
    const f = app.geo.regions?.byId.get(sel.id);
    title = regionLabel(f, lang); sub = countryName(countries, sel.country || f?.properties.c, lang);
    entry = idx.regions.get(sel.id);
    const c = f ? geoCentroid(f) : null;
    place = { name: f?.properties.n || "", country: f?.properties.c || sel.country, region: sel.id, regionName: f?.properties.n || "", lat: c ? +c[1].toFixed(4) : null, lon: c ? +c[0].toFixed(4) : null, level: "region" };
    if (!app.geo.regions) loadRegions().then((r) => { app.geo.regions = r; renderPanel(app, host); });
  } else {
    title = sel.place.name; sub = [sel.place.regionName, countryName(countries, sel.place.country, lang)].filter(Boolean).join(" · ");
    entry = idx.cities.get(sel.id);
    place = { ...sel.place };
  }
  const people = app.people();
  const been = entry ? people.filter((p) => entry.people.has(p.id)) : [];
  const visits = entry ? [...entry.visits].sort((a, b) => (b.from || "").localeCompare(a.from || "")) : [];
  const days = visits.reduce((s, v) => s + daysOf(v), 0);
  const photos = visits.reduce((s, v) => s + (v.photos || 0), 0);

  clear(host,
    h("div", { class: "tv-panelhead" },
      h("div", { class: "tv-paneltitles" }, h("h2", { class: "m-panel-name" }, title || t("Unknown Place")), sub ? h("div", { class: "m-panel-sub" }, sub) : null),
      iconButton("close", t("Close"), () => app.select(null), { cls: "tv-panelclose" })),
    h("div", { class: "tv-panelbody" },
      been.length
        ? h("div", { class: "tv-been" }, been.map((p) => h("span", { class: "m-tag tv-persontag" }, personDot(p), p.name)))
        : h("p", { class: "tv-muted" }, t("Not scratched yet. Add a visit to scratch it free.")),
      visits.length ? h("div", { class: "m-kpis tv-panelkpis" },
        h("div", { class: "m-kpi" }, h("b", {}, num(visits.length)), h("span", {}, t("Visits"))),
        h("div", { class: "m-kpi" }, h("b", {}, num(days)), h("span", {}, t("Days"))),
        h("div", { class: "m-kpi" }, h("b", {}, num(photos)), h("span", {}, t("Photos")))) : null,
      visits.length ? h("div", { class: "tv-visits" }, visits.map((v) => visitRow(app, v, { showCountry: sel.kind !== "country" }))) : null),
    h("div", { class: "tv-panelbar" },
      h("button", { type: "button", class: "m-btn", onclick: () => app.editVisit(null, { place }) }, icon("plus", { cls: "" }), t("Add Visit Here")),
      place?.lat != null ? h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => app.mapView?.focusOn(place, sel.kind === "country" ? 2.5 : 6) }, icon("target", { cls: "" }), t("Zoom")) : null));
  // the zoom buttons only move left when the (content-sized) panel reaches down to them
  requestAnimationFrame(() => {
    const card = host.closest(".tv-mapcard"), zoom = card?.querySelector(".tv-zoom");
    if (card && zoom) card.toggleAttribute("data-tv-panelfull", host.getBoundingClientRect().bottom > zoom.getBoundingClientRect().top - 8);
  });
}
