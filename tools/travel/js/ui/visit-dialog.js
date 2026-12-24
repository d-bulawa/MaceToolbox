// Add or edit a visit: place (search over countries, regions and cities, name editable), who was there, from/to,
// how they got there, a note, linked Immich albums and the photos found there. Delete with an inline confirm.

import { h, clear, icon, personDot, personColor } from "./dom.js";
import { openSheet, closeSheet, field, input, textarea } from "./sheet.js";
import { toast } from "./popover.js";
import { countryName } from "../model/geo.js";
import { placeSearch } from "./place-search.js";
import { TRANSPORTS } from "../model/travel.js";
import { TRANSPORT_ICON, TRANSPORT_LABEL } from "./panel.js";
import { t, tn, getLang } from "../i18n.js";

// a labelled group of several controls (a <label> around buttons would click the first one)
const group = (label, control, hint) => h("div", { class: "m-field tv-field" }, h("span", { class: "m-label" }, label), control, hint ? h("span", { class: "m-hint" }, hint) : null);

export function openVisitDialog(app, id, preset = {}) {
  const existing = id ? app.repo.map.visits[id] : null;
  const lang = getLang();
  const people = app.people();
  const vis = app.state.get().visible;
  const draft = existing ? structuredClone(existing) : {
    people: people.filter((p) => vis.has(p.id)).map((p) => p.id), place: null, from: "", to: "", transport: "auto", note: "", albums: [], assets: [], photos: 0, source: "manual",
    ...preset,
  };
  if (!draft.people.length && people.length) draft.people = people.map((p) => p.id);

  openSheet({
    title: existing ? t("Edit Visit") : t("Add Visit"), dock: true,   // beside the map while it is on screen
    body: (close) => {
      const form = h("form", { class: "tv-form", novalidate: true });

      // ── place ──
      const placeHost = h("div", { class: "tv-placehost" });
      const drawPlace = () => {
        if (draft.place && (draft.place.name || draft.place.country)) {
          const nameIn = input(draft.place.level === "country" ? countryName(app.geo.countries, draft.place.country, lang) : draft.place.name, { "aria-label": t("Place Name"), disabled: draft.place.level === "country" });
          nameIn.addEventListener("input", () => { draft.place.name = nameIn.value.trim(); });
          const where = [draft.place.level === "city" ? draft.place.regionName : "", draft.place.level !== "country" ? countryName(app.geo.countries, draft.place.country, lang) : ""].filter(Boolean).join(" · ");
          clear(placeHost, h("div", { class: "tv-placecard" },
            h("span", { class: "tv-placeicon" }, icon("pin")),
            h("div", { class: "tv-placetext" }, nameIn, h("span", { class: "m-hint" }, [t({ city: "City", region: "Region", country: "Country" }[draft.place.level] || "City"), where].filter(Boolean).join(" · "))),
            h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { draft.place = null; drawPlace(); placeHost.querySelector("input")?.focus(); } }, t("Change"))));
        } else {
          clear(placeHost, placeSearch({ autofocus: true, onPick: (place) => { draft.place = place; drawPlace(); } }));
        }
      };
      drawPlace();

      // ── people ──
      const peopleRow = h("div", { class: "tv-peoplepick", role: "group", "aria-label": t("Who Was There") },
        people.map((p) => {
          const b = h("button", { type: "button", class: "m-chip tv-lchip", "aria-pressed": String(draft.people.includes(p.id)) }, personDot(p), p.name);
          b.style.setProperty("--pc", personColor(p));
          b.addEventListener("click", () => {
            draft.people = draft.people.includes(p.id) ? draft.people.filter((x) => x !== p.id) : [...draft.people, p.id];
            b.setAttribute("aria-pressed", String(draft.people.includes(p.id)));
          });
          return b;
        }));

      // ── dates, transport, note ──
      const from = input(draft.from, { type: "date", "aria-label": t("From") });
      const to = input(draft.to, { type: "date", "aria-label": t("To") });
      from.addEventListener("change", () => { if (from.value && (!to.value || to.value < from.value)) to.value = from.value; });
      const tr = h("div", { class: "m-seg tv-transport", role: "group", "aria-label": t("Arrival By") });
      const drawTr = () => tr.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === draft.transport)));
      for (const m of TRANSPORTS) tr.append(h("button", { type: "button", dataset: { v: m }, title: t(TRANSPORT_LABEL[m]), onclick: () => { draft.transport = m; drawTr(); } }, icon(TRANSPORT_ICON[m]), h("span", {}, t(TRANSPORT_LABEL[m]))));
      drawTr();
      const note = textarea(draft.note, { rows: 2, placeholder: t("What was special?") });

      // ── Immich: albums and photos ──
      const albumsHost = h("div", { class: "tv-albums" });
      const drawAlbums = () => {
        clear(albumsHost,
          draft.albums.map((a) => h("span", { class: "tv-album" },
            app.immich?.webAlbum(a.id) ? h("a", { href: app.immich.webAlbum(a.id), target: "_blank", rel: "noopener noreferrer" }, icon("album"), a.name || t("Album")) : h("span", {}, icon("album"), a.name || t("Album")),
            h("button", { type: "button", class: "tv-albumx", "aria-label": t("Unlink {name}", { name: a.name }), title: t("Unlink"), onclick: () => { draft.albums = draft.albums.filter((x) => x.id !== a.id); drawAlbums(); } }, icon("close")))),
          app.immich ? h("button", { type: "button", class: "m-chip", onclick: pickAlbum }, icon("plus"), t("Link Album")) : (draft.albums.length ? null : h("span", { class: "m-hint" }, t("Connect Immich in the profile to link albums."))));
      };
      async function pickAlbum() {
        const all = await app.immich.albums().catch((err) => { toast(t("Immich: {msg}", { msg: err.message }), { error: true }); return null; });
        if (!all) return;
        const filter = input("", { type: "search", placeholder: t("Filter Albums"), "aria-label": t("Filter Albums") });
        const list = h("div", { class: "tv-results tv-albumlist" });
        const draw = () => {
          const k = filter.value.trim().toLowerCase();
          clear(list, all.filter((a) => !draft.albums.some((x) => x.id === a.id) && (!k || a.name.toLowerCase().includes(k))).slice(0, 40).map((a) =>
            h("button", { type: "button", class: "tv-result", onclick: () => { draft.albums.push({ id: a.id, name: a.name }); drawAlbums(); } },
              h("span", { class: "tv-resulttext" }, h("b", {}, a.name), h("span", {}, [a.start ? a.start.slice(0, 10) : "", tn(a.count, "{n} photo", "{n} photos")].filter(Boolean).join(" · "))))));
        };
        filter.addEventListener("input", draw);
        draw();
        clear(albumsHost, filter, list, h("button", { type: "button", class: "m-chip", onclick: drawAlbums }, t("Done")));
        filter.focus();
      }
      drawAlbums();
      const thumbs = h("div", { class: "m-thumbs tv-thumbs" });
      if (draft.assets.length && app.immich) {
        for (const aid of draft.assets.slice(0, 4)) {
          const cell = h("a", { class: "m-thumb tv-thumb", href: app.immich.webAsset(aid) || "#", target: "_blank", rel: "noopener noreferrer", "aria-label": t("Open Photo in Immich") });
          thumbs.append(cell);
          app.immich.thumb(aid).then((u) => { cell.style.backgroundImage = `url("${u}")`; cell.classList.add("tv-hasimg"); }).catch(() => {});
        }
      }

      // ── buttons ──
      let confirmDel = false;
      const del = existing ? h("button", { type: "button", class: "m-btn tv-del", "data-variant": "ghost" }, icon("trash", { cls: "" }), t("Delete")) : null;
      del?.addEventListener("click", async () => {
        if (!confirmDel) { confirmDel = true; del.lastChild.textContent = t("Really Delete?"); del.dataset.confirm = ""; return; }
        close();
        await app.removeVisit(existing.id);
      });
      const err = h("p", { class: "tv-formerr", role: "alert" });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!draft.place || !draft.place.country) { err.textContent = t("Choose a place first."); return; }
        if (!draft.people.length) { err.textContent = t("Choose at least one person."); return; }
        draft.from = from.value; draft.to = to.value; draft.note = note.value.trim();
        close();
        await app.saveVisit(draft, existing);
      });

      form.append(...[
        group(t("Place"), placeHost),
        group(t("Who Was There"), peopleRow),
        h("div", { class: "tv-two" }, field(t("From"), from), field(t("To"), to)),
        group(t("Arrival By"), tr, t("Automatic: flight from 700 km, otherwise car. Used for the travel distance.")),
        field(t("Note"), note),
        group(t("Immich Albums"), albumsHost),
        draft.assets.length && app.immich ? group(tn(draft.photos || draft.assets.length, "{n} photo", "{n} photos"), thumbs) : null,
        existing?.source === "immich" ? h("p", { class: "m-hint" }, t("Found in Immich photos. Deleting it keeps it from coming back.")) : null,
        err,
        h("div", { class: "tv-endrow" }, del, h("span", { class: "tv-grow" }),
          h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => closeSheet() }, t("Cancel")),
          h("button", { type: "submit", class: "m-btn" }, t("Save")))].filter(Boolean));
      return form;
    },
  });
}
