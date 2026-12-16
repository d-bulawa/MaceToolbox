// Place search box: countries, regions and cities from the map data (model/geo.js searchPlaces), offline.
import { h, clear } from "./dom.js";
import { searchPlaces } from "../model/geo.js";
import { t, getLang } from "../i18n.js";

const KIND = { city: "City", region: "Region", country: "Country" };

export function placeSearch({ onPick, autofocus = false, placeholder = "City, region or country", kinds = null }) {
  const lang = getLang();
  const q = h("input", { class: "m-input", type: "search", autocomplete: "off", spellcheck: "false", placeholder: t(placeholder), "aria-label": t("Search Place"), "data-autofocus": autofocus || null, role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false" });
  const list = h("div", { class: "tv-results", role: "listbox" });
  let timer = 0, seq = 0;
  q.addEventListener("input", () => {
    clearTimeout(timer);
    const v = q.value;
    timer = setTimeout(async () => {
      const mine = ++seq;
      let hits = await searchPlaces(v, lang).catch(() => []);
      if (kinds) hits = hits.filter((x) => kinds.includes(x.kind));
      if (mine !== seq) return;
      q.setAttribute("aria-expanded", String(!!hits.length));
      clear(list, hits.map((hit) => h("button", { type: "button", class: "tv-result", role: "option", onclick: () => onPick({ ...hit.place }) },
        h("span", { class: "m-tag" }, t(KIND[hit.kind])),
        h("span", { class: "tv-resulttext" }, h("b", {}, hit.label), hit.sub ? h("span", {}, t(hit.sub)) : null))));
      if (!hits.length && v.trim().length > 1) list.append(h("p", { class: "tv-muted" }, t("No place found. Try the region or the country.")));
    }, 180);
  });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); list.querySelector("button")?.click(); }
    if (e.key === "ArrowDown") { e.preventDefault(); list.querySelector("button")?.focus(); }
  });
  list.addEventListener("keydown", (e) => {
    const items = [...list.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); (i <= 0 ? q : items[i - 1]).focus(); }
  });
  return h("div", { class: "tv-placesearch" }, q, list);
}
