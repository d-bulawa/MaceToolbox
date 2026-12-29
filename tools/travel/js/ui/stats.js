// Statistics view: key figures and fun facts over the visible people (model/stats.js). Plain HTML bars with
// direct value labels; people in their layer colour (--chart-N), single series in --accent. A person, continent or
// year picked in a chart filters everything else on the page (crossFilter).

import { h, clear, personColor, personDot } from "./dom.js";
import { chartTip, crossFilter, mark, tipOn } from "../../../shared/chart.js";
import { filterChips } from "../../../shared/viewbar.js";
import { computeStats, journeys, WORLD_COUNTRIES } from "../model/stats.js";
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
/** One bar row. tip = tooltip rows, seg = { key, on, off, pick } when it can be picked. */
function bar(label, value, max, text, { color, tip, seg, name = label } = {}) {
  const fill = h("i", { class: "m-bar" });
  fill.style.width = `${max ? Math.max(2, (value / max) * 100) : 0}%`;
  if (color) fill.style.setProperty("--c", color);
  const el = h("div", { class: "tv-bar" }, h("span", { class: "tv-barlabel" }, label), h("span", { class: "tv-bartrack" }, fill), h("b", { class: "tv-barval" }, text));
  const content = () => ({ title: name, rows: tip || [{ value: text, color: color || "var(--accent)" }] });
  return seg ? mark(el, { ...seg, tip: content, label: `${name}: ${text}` }) : tipOn(el, content);
}
let redraw = () => {};
const xf = crossFilter(() => redraw());

function progress(value, label) {
  const fill = h("i", {});
  fill.style.width = `${Math.min(100, Math.max(0.6, value * 100))}%`;
  return h("div", { class: "tv-progress", role: "img", "aria-label": label }, fill);
}

export function renderStats(app, host) {
  redraw = () => renderStats(app, host);
  chartTip.hide();
  const lang = getLang();
  const { countries, facts } = app.geo;
  const people = app.people().filter((p) => app.state.get().visible.has(p.id));
  const visits = app.visits();
  const home = app.home();
  if (!visits.length) {
    clear(host, h("div", { class: "m-empty tv-empty" }, h("b", {}, t("No statistics yet.")), h("span", {}, t("Statistics appear once the people shown have visits."))));
    return;
  }
  const all = computeStats({ visits, people, home, countries, facts });
  if (xf.get("person") && !people.some((p) => p.id === xf.get("person"))) xf.drop("person");
  if (xf.get("continent") && !all.continents.has(xf.get("continent"))) xf.drop("continent");
  if (xf.get("year") && !all.perYear.some((y) => y.year === xf.get("year"))) xf.drop("year");
  const inYear = xf.get("year") ? new Set(journeys(visits).filter((j) => j.from.startsWith(xf.get("year"))).flatMap((j) => j.visits)) : null;
  /** The figures with every pick applied except the one of dimension `own` (a chart keeps all its own segments). */
  const statsFor = (own) => (xf.size === (xf.get(own) ? 1 : 0) ? all : computeStats({ people, home, countries, facts, visits: visits.filter((v) =>
    (own === "person" || !xf.get("person") || v.people.includes(xf.get("person")))
    && (own === "continent" || !xf.get("continent") || continentOf(countries, v.place.country) === xf.get("continent"))
    && (own === "year" || !inYear || inYear.has(v))) }));
  const s = statsFor(null), byPerson = statsFor("person").perPerson, byContinent = statsFor("continent").continents;
  const yearly = new Map(statsFor("year").perYear.map((y) => [y.year, y])), perYear = all.perYear.map((y) => yearly.get(y.year) || { year: y.year, trips: 0, newCountries: 0 });
  const segment = (dim, key, label) => ({ key: `${dim}:${key}`, on: xf.on(dim, key), off: xf.off(dim, key), pick: () => xf.toggle(dim, key, label) });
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
  if (byPerson.length > 1) {
    const max = Math.max(...byPerson.map((x) => x.countries), 1);
    wide.push(fact(t("Who Traveled Most"), null, null, h("div", { class: "tv-bars" }, byPerson.slice().sort((a, b) => b.countries - a.countries).map((x) =>
      bar(h("span", { class: "tv-barperson" }, personDot(x.person), x.person.name), x.countries, max, tn(x.countries, "{n} country", "{n} countries"), {
        name: x.person.name, color: personColor(x.person), seg: segment("person", x.person.id, x.person.name),
        tip: [{ color: personColor(x.person), value: num(x.countries), label: t("Countries") }, { value: num(x.regions), label: t("Regions") }, { value: num(x.cities), label: t("Cities") }, { value: num(Math.round(x.flightKm)), label: t("Km Flown") }] }))),
    h("table", { class: "tv-table" }, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, t("Countries")), h("th", {}, t("Regions")), h("th", {}, t("Cities")), h("th", {}, t("Km Flown")))),
      h("tbody", {}, byPerson.map((x) => h("tr", {}, h("th", {}, personDot(x.person), x.person.name), h("td", {}, num(x.countries)), h("td", {}, num(x.regions)), h("td", {}, num(x.cities)), h("td", {}, num(Math.round(x.flightKm)))))))));
  }
  const conts = CONTINENTS.filter((c) => totals.get(c));
  wide.push(fact(t("Continents"), null, null, h("div", { class: "tv-bars" }, conts.map((c) => {
    const e = byContinent.get(c), n = e?.countries.size || 0;
    return bar(t(c), n, totals.get(c), `${n}/${totals.get(c)}`, { color: "var(--chart-3)", seg: all.continents.has(c) ? segment("continent", c, t(c)) : null,
      tip: [{ color: "var(--chart-3)", value: `${n}/${totals.get(c)}`, label: t("Countries") }, e?.days ? { value: tn(e.days, "{n} day", "{n} days") } : null] });
  }))));
  if (perYear.length) {
    const max = Math.max(...perYear.map((y) => y.trips), 1);
    wide.push(fact(t("Trips per Year"), null, t("Bar: trips. Label: new countries that year."), h("div", { class: "tv-years" }, perYear.map((y) => {
      const col = h("i", { class: "m-bar", "data-up": "" }); col.style.height = `${y.trips ? Math.max(4, (y.trips / max) * 100) : 0}%`;
      const el = h("div", { class: "tv-yearcol" }, h("b", {}, y.newCountries ? `+${y.newCountries}` : ""), h("span", { class: "tv-yeartrack" }, col), h("small", {}, `’${y.year.slice(2)}`));
      return mark(el, { ...segment("year", y.year, y.year), label: `${y.year}: ${tn(y.trips, "{n} trip", "{n} trips")}, ${tn(y.newCountries, "{n} new country", "{n} new countries")}`,
        tip: () => ({ title: y.year, rows: [{ color: "var(--accent)", value: tn(y.trips, "{n} trip", "{n} trips") }, { value: tn(y.newCountries, "{n} new country", "{n} new countries") }] }) });
    }))));
  }

  const picks = xf.size ? h("div", { class: "m-xf tv-xf", role: "status" }, filterChips(xf.chips())) : null;
  clear(host, picks, kpis, h("div", { class: "tv-facts" }, cards), h("div", { class: "tv-wide" }, wide));
}
