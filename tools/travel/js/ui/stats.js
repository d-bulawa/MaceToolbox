// Statistics view: key figures and fun facts over the visible people (model/stats.js). Plain HTML bars with
// direct value labels; people in their layer colour (--chart-N), single series in --accent.

import { h, clear, icon, personDot } from "./dom.js";
import { computeStats, WORLD_COUNTRIES } from "../model/stats.js";
import { countryName, languageName, continentOf } from "../model/geo.js";
import { t, tn, num, pct, fmtRange, getLang } from "../i18n.js";

const CONTINENTS = ["Europe", "Asia", "Africa", "North America", "South America", "Oceania", "Antarctica"];

function fact(title, big, sub, ...rest) {
  return h("section", { class: "m-card tv-fact" },
    h("h3", { class: "tv-facttitle" }, title),
    big != null ? h("div", { class: "tv-factbig" }, big) : null,
    sub ? h("p", { class: "tv-factsub" }, sub) : null,
    ...rest);
}
function bar(label, value, max, text, color) {
  const fill = h("i", {});
  fill.style.width = `${max ? Math.max(2, (value / max) * 100) : 0}%`;
  if (color) fill.style.setProperty("--bar", color);
  return h("div", { class: "tv-bar" }, h("span", { class: "tv-barlabel" }, label), h("span", { class: "tv-bartrack" }, fill), h("b", { class: "tv-barval" }, text));
}
function progress(value, label) {
  const fill = h("i", {});
  fill.style.width = `${Math.min(100, Math.max(0.6, value * 100))}%`;
  return h("div", { class: "tv-progress", role: "img", "aria-label": label }, fill);
}

export function renderStats(app, host) {
  const lang = getLang();
  const { countries, facts } = app.geo;
  const people = app.people().filter((p) => app.state.get().visible.has(p.id));
  const visits = app.visits();
  const home = app.home();
  if (!visits.length) {
    clear(host, h("div", { class: "m-empty tv-empty" }, h("b", {}, t("No statistics yet.")), h("span", {}, t("Statistics appear once the people shown have visits."))));
    return;
  }
  const s = computeStats({ visits, people, home, countries, facts });
  const cname = (iso) => countryName(countries, iso, lang);
  const pname = (v) => (v.place.level === "country" ? cname(v.place.country) : `${v.place.name}, ${cname(v.place.country)}`);
  const km = (x) => `${num(Math.round(x))} km`;

  // countries per continent (all on the map)
  const totals = new Map();
  for (const iso of countries.byId.keys()) { const c = continentOf(countries, iso); if (facts.countries[iso]?.un || iso === "VA" || iso === "PS") totals.set(c, (totals.get(c) || 0) + 1); }

  const kpis = h("div", { class: "tv-kpis" },
    [[num(s.countryCount), t("Countries"), t("{p} of the world", { p: pct(s.worldPct) })],
      [`${s.continents.size}/7`, t("Continents"), ""],
      [num(s.regions.size), t("Regions"), ""],
      [num(s.cities.size), t("Cities"), ""],
      [num(Math.round(s.flightKm)), t("Km Flown"), t("{n} miles", { n: num(Math.round(s.flightMiles)) })],
      [num(s.journeys), t("Trips"), tn(s.days, "{n} day", "{n} days")]].map(([b, l, sub]) => h("div", { class: "m-kpi tv-kpi" }, h("b", {}, b), h("span", {}, l), sub ? h("small", {}, sub) : null)));

  const cards = [];
  cards.push(fact(t("Share of the World"), pct(s.areaPct, 1), t("of the Earth's land scratched free ({n} km²)", { n: num(Math.round(s.areaKm2)) }),
    progress(s.areaPct, pct(s.areaPct)),
    h("p", { class: "tv-factsub" }, t("{n} of {m} countries", { n: num(s.unCount), m: WORLD_COUNTRIES })),
    progress(s.worldPct, pct(s.worldPct))));
  if (s.topCountry) cards.push(fact(t("Most Visited Country"), cname(s.topCountry.iso), tn(s.topCountry.trips, "{n} trip", "{n} trips")));
  if (s.topContinent) cards.push(fact(t("Favorite Continent"), t(s.topContinent.name), [tn(s.topContinent.countries, "{n} country", "{n} countries"), s.topContinent.days ? tn(s.topContinent.days, "{n} day", "{n} days") : ""].filter(Boolean).join(" · ")));
  cards.push(fact(t("Distance Flown"), km(s.flightKm), t("{n} miles · {x}× around the Earth · {m} of the way to the Moon", { n: num(Math.round(s.flightMiles)), x: num(s.aroundEarth, 1), m: pct(s.moonPct) }),
    h("div", { class: "tv-bars" }, ["car", "train", "ship"].filter((m) => s.byMode[m] > 0).map((m) => bar(t({ car: "Car", train: "Train", ship: "Ship" }[m]), s.byMode[m], Math.max(s.byMode.car, s.byMode.train, s.byMode.ship), km(s.byMode[m])))),
    home ? null : h("p", { class: "m-hint" }, t("Set your home in the profile to count the way there and back."))));
  if (s.languages.length) {
    const names = s.languages.map((c) => languageName(facts, c, lang)).sort((a, b) => a.localeCompare(b, lang));
    cards.push(fact(t("Languages Heard"), num(names.length), t("official languages of the countries visited"),
      h("div", { class: "tv-chips" }, names.slice(0, 16).map((n) => h("span", { class: "m-tag" }, n)), names.length > 16 ? h("span", { class: "m-tag" }, `+${names.length - 16}`) : null)));
  }
  if (s.currencies.length) cards.push(fact(t("Currencies Used"), num(s.currencies.length), null, h("div", { class: "tv-chips" }, s.currencies.map((c) => h("span", { class: "m-tag", title: (() => { try { return new Intl.DisplayNames([lang], { type: "currency" }).of(c); } catch { return c; } })() }, c)))));
  if (s.farthest) cards.push(fact(t("Farthest From Home"), km(s.farthest.km), pname(s.farthest.visit)));
  const ex = s.extremes;
  if (ex.north) cards.push(fact(t("Compass Points"), null, null, h("dl", { class: "m-facts tv-compass" },
    [["Northernmost", ex.north], ["Southernmost", ex.south], ["Easternmost", ex.east], ["Westernmost", ex.west]].flatMap(([l, v]) => [h("dt", {}, t(l)), h("dd", {}, pname(v))]))));
  if (s.longest) cards.push(fact(t("Longest Trip"), tn(s.longest.days, "{n} day", "{n} days"), [fmtRange(s.longest.journey.from, s.longest.journey.to), [...new Set(s.longest.journey.visits.map((v) => v.place.level === "country" ? cname(v.place.country) : v.place.name))].slice(0, 3).join(", ")].join(" · ")));
  const hemi = s.hemispheres;
  cards.push(fact(t("Hemispheres"), `${Object.values(hemi).filter(Boolean).length}/4`, null,
    h("div", { class: "tv-hemi" }, [["N", "North"], ["S", "South"], ["E", "East"], ["W", "West"]].map(([k, l]) => h("span", { "data-on": hemi[k] ? "" : null }, t(l))))));
  if (s.together != null) cards.push(fact(t("All Together"), num(s.together), t("countries where everyone shown was there on the same visit")));
  if (s.first) cards.push(fact(t("First and Latest"), null, null, h("dl", { class: "m-facts" }, h("dt", {}, t("First")), h("dd", {}, `${pname(s.first)} · ${fmtRange(s.first.from, s.first.to)}`), h("dt", {}, t("Latest")), h("dd", {}, `${pname(s.last)} · ${fmtRange(s.last.from, s.last.to)}`))));

  // wide cards
  const wide = [];
  if (s.perPerson.length > 1) {
    const max = Math.max(...s.perPerson.map((x) => x.countries), 1);
    wide.push(fact(t("Who Traveled Most"), null, null, h("div", { class: "tv-bars" }, s.perPerson.slice().sort((a, b) => b.countries - a.countries).map((x) =>
      bar(h("span", { class: "tv-barperson" }, personDot(x.person), x.person.name), x.countries, max, tn(x.countries, "{n} country", "{n} countries"), `var(--chart-${x.person.color})`))),
    h("table", { class: "tv-table" }, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, t("Countries")), h("th", {}, t("Regions")), h("th", {}, t("Cities")), h("th", {}, t("Km Flown")))),
      h("tbody", {}, s.perPerson.map((x) => h("tr", {}, h("th", {}, personDot(x.person), x.person.name), h("td", {}, num(x.countries)), h("td", {}, num(x.regions)), h("td", {}, num(x.cities)), h("td", {}, num(Math.round(x.flightKm)))))))));
  }
  const conts = CONTINENTS.filter((c) => totals.get(c));
  wide.push(fact(t("Continents"), null, null, h("div", { class: "tv-bars" }, conts.map((c) => {
    const n = s.continents.get(c)?.countries.size || 0;
    return bar(t(c), n, totals.get(c), `${n}/${totals.get(c)}`, "var(--accent)");
  }))));
  if (s.perYear.length) {
    const max = Math.max(...s.perYear.map((y) => y.trips), 1);
    wide.push(fact(t("Trips per Year"), null, t("Bar: trips. Label: new countries that year."), h("div", { class: "tv-years" }, s.perYear.map((y) => {
      const col = h("i", {}); col.style.height = `${Math.max(4, (y.trips / max) * 100)}%`;
      return h("div", { class: "tv-yearcol", title: `${y.year}: ${tn(y.trips, "{n} trip", "{n} trips")}, ${tn(y.newCountries, "{n} new country", "{n} new countries")}` },
        h("b", {}, y.newCountries ? `+${y.newCountries}` : ""), h("span", { class: "tv-yeartrack" }, col), h("small", {}, `’${y.year.slice(2)}`));
    }))));
  }

  clear(host, kpis, h("div", { class: "tv-facts" }, cards), h("div", { class: "tv-wide" }, wide));
}
