// Builds the map data of Mace Travel (tools/travel/data/*.json) from Natural Earth (public domain) and
// mledoze/countries (ODbL). Not part of any run: only needed when the data should be refreshed.
//
//   mkdir /tmp/geo && cd /tmp/geo && npm i mapshaper
//   B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
//   for f in ne_50m_admin_0_countries ne_10m_admin_1_states_provinces ne_10m_populated_places_simple; do curl -sSfLO $B/$f.geojson; done
//   curl -sSfLO https://raw.githubusercontent.com/mledoze/countries/master/countries.json
//   node <repo>/scripts/build-travel-geo.mjs /tmp/geo <repo>/tools/travel/data
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const [src = "/tmp/geo", out = "tools/travel/data"] = process.argv.slice(2);
const J = (f) => JSON.parse(fs.readFileSync(path.join(src, f), "utf8"));
const ms = path.join(src, "node_modules/.bin/mapshaper");
const tmp = (f) => path.join(src, f);

// parts without an ISO code count for the country they belong to
const FIX = { "N. Cyprus": "CY", Somaliland: "SO", "Siachen Glacier": "IN" };

// 1. countries: iso2 (id), name, German name, continent
const c = J("ne_50m_admin_0_countries.geojson");
for (const f of c.features) {
  const p = f.properties;
  const iso = p.ISO_A2_EH !== "-99" ? p.ISO_A2_EH : FIX[p.NAME] || p.ADM0_A3;
  f.properties = { id: iso, n: p.NAME_EN, de: p.NAME_DE, ct: p.CONTINENT === "Seven seas (open ocean)" ? "Africa" : p.CONTINENT };
}
fs.writeFileSync(tmp("c.json"), JSON.stringify(c));
execFileSync(ms, ["-i", tmp("c.json"), "-simplify", "35%", "keep-shapes", "-o", path.join(out, "countries.topo.json"), "format=topojson", "quantization=100000", "id-field=id"]);

// 2. regions (admin-1): id, name, German name, country
const a = J("ne_10m_admin_1_states_provinces.geojson");
for (const f of a.features) {
  const p = f.properties;
  f.properties = { id: p.adm1_code, n: p.name || p.name_en || p.adm1_code, de: p.name_de && p.name_de !== p.name ? p.name_de : undefined, c: p.iso_a2 !== "-99" ? p.iso_a2 : p.adm0_a3 };
}
fs.writeFileSync(tmp("a.json"), JSON.stringify(a));
execFileSync(ms, ["-i", tmp("a.json"), "-simplify", "4%", "keep-shapes", "-o", path.join(out, "regions.topo.json"), "format=topojson", "quantization=60000", "id-field=id"]);

// 3. cities: [name, iso2, region name, lat, lon, population]
const p = J("ne_10m_populated_places_simple.geojson");
const cities = p.features.map(({ properties: q }) => [q.name, q.iso_a2, q.adm1name || "", +q.latitude.toFixed(3), +q.longitude.toFixed(3), q.pop_max | 0])
  .filter((x) => x[1] && x[1] !== "-99").sort((x, y) => y[5] - x[5]);
fs.writeFileSync(path.join(out, "cities.json"), JSON.stringify(cities));

// 4. country facts: iso2 → { area km², languages (ISO 639-3), currencies, UN member, capital, lat/lng }
const m = J("countries.json");
const langs = {};
const facts = {};
for (const x of m) {
  for (const [k, v] of Object.entries(x.languages || {})) langs[k] = v;
  facts[x.cca2] = { a: Math.round(x.area || 0), l: Object.keys(x.languages || {}), cu: Object.keys(x.currencies || {}), un: x.unMember ? 1 : 0, cap: (x.capital || [])[0] || "", ll: x.latlng };
}
fs.writeFileSync(path.join(out, "facts.json"), JSON.stringify({ languages: langs, countries: facts }));
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(path.join(out, f)).size);
