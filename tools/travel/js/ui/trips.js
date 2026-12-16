// Trips view: the visible visits grouped into journeys (model/stats.js journeys), newest first, by year.
// Each journey card lists its places; a click on a place edits the visit. A search filters by place or country.

import { h, clear, icon, personDot } from "./dom.js";
import { journeys } from "../model/stats.js";
import { countryName, fold } from "../model/geo.js";
import { visitRow } from "./panel.js";
import { t, tn, fmtRange, getLang } from "../i18n.js";

export function renderTrips(app, host) {
  const lang = getLang();
  const people = new Map(app.people().map((p) => [p.id, p]));
  const q = h("input", { class: "m-input tv-search", type: "search", placeholder: t("Search Places"), "aria-label": t("Search Places"), value: app.tripQuery || "" });
  const list = h("div", { class: "tv-tripsbody" });
  const name = (v) => (v.place.level === "country" ? countryName(app.geo.countries, v.place.country, lang) : v.place.name);

  function draw() {
    const k = fold(q.value);
    app.tripQuery = q.value;
    let visits = app.visits();
    if (k) visits = visits.filter((v) => fold(name(v)).includes(k) || fold(countryName(app.geo.countries, v.place.country, lang)).includes(k) || fold(v.place.regionName).includes(k) || fold(v.note).includes(k));
    const js = journeys(visits).sort((a, b) => (b.from || "0").localeCompare(a.from || "0"));
    if (!js.length) {
      clear(list, h("div", { class: "m-empty tv-empty" },
        h("b", {}, k ? t("Nothing found.") : t("No trips yet.")),
        k ? null : h("span", {}, t("Add the places you have been to, or connect Immich to find them in your photos.")),
        k ? null : h("button", { type: "button", class: "m-btn", onclick: () => app.editVisit(null) }, icon("plus", { cls: "" }), t("Add Visit"))));
      return;
    }
    const byYear = new Map();
    for (const j of js) { const y = j.from ? j.from.slice(0, 4) : t("No Date"); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(j); }
    clear(list, [...byYear].map(([year, arr]) => h("section", { class: "tv-year" },
      h("h2", { class: "tv-yearhead" }, h("span", {}, year), h("small", {}, tn(arr.length, "{n} trip", "{n} trips"))),
      arr.map((j) => {
        const places = [...new Set(j.visits.map(name).filter(Boolean))];
        const countries = [...new Set(j.visits.map((v) => v.place.country).filter(Boolean))];
        const days = j.from ? Math.round((Date.parse(j.to) - Date.parse(j.from)) / 864e5) + 1 : 0;
        const photos = j.visits.reduce((s, v) => s + (v.photos || 0), 0);
        return h("article", { class: "m-card tv-trip" },
          h("header", { class: "tv-triphead" },
            h("div", { class: "tv-triptitles" },
              h("h3", {}, places.slice(0, 3).join(", ") + (places.length > 3 ? ` +${places.length - 3}` : "")),
              h("span", {}, [fmtRange(j.from, j.to), days ? tn(days, "{n} day", "{n} days") : "", countries.length > 1 ? tn(countries.length, "{n} country", "{n} countries") : countryName(app.geo.countries, countries[0], lang), photos ? tn(photos, "{n} photo", "{n} photos") : ""].filter(Boolean).join(" · "))),
            h("span", { class: "tv-vpeople" }, [...j.people].map((id) => people.get(id)).filter(Boolean).map((p) => { const d = personDot(p); d.title = p.name; return d; }))),
          h("div", { class: "tv-visits" }, j.visits.map((v) => visitRow(app, v))));
      }))));
  }
  q.addEventListener("input", draw);
  clear(host, h("div", { class: "tv-tripsbar" }, q), list);
  draw();
}
