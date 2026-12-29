// Target library (Targets → Library): browse every target type of targets/*.json as a vector face with its BDS
// code, distance, scoring, sizes and sources, plus the reference faces of targets/ref (IPSC, USPSA, IDPA,
// Bundeswehr figures, service target; library only, no evaluation). A type page lists the BDS disciplines and the
// Bundeswehr exercises that use it (tap opens their sheet) and your evaluated targets of that type.
// Static rule data, no personal data.
import { h, icon, btn, select } from "./dom.js";
import { faceSvg, targetSvg } from "./target-svg.js";
import { loadDisciplines, openDiscipline } from "./disciplines.js";
import { openExercise, loadBundeswehr } from "./bundeswehr.js";
import { exercisesFor } from "../model/bundeswehr.js";
import * as S from "../settings.js";
import { bdsCode, family, FAMILIES, scoringKind, sizes, sortTypes, filterTypes, disciplinesFor, targetsOfType, distanceKey, distanceNum } from "../model/target-library.js";
import { scoreAll } from "../model/target.js";
import { listView, NONE } from "./listview.js";
import { filterChips, filterOption } from "../../../shared/viewbar.js";
import * as F from "./fmt.js";
import { t, tn } from "../i18n.js";

const view = listView("library", {
  filters: { fam: "", dist: "" },
  sort: [["code", "Code"], ["name", "Name"], ["distance", "Distance"]],
  group: [["fam", "Rulebook"], ["distance", "Distance"], ["scoring", "Scoring"], NONE],
});
let q = "";                                     // header search, kept while the page is open
const SCORING = { rings: "Rings with Tenths", whole: "Whole Rings", zones: "Scoring Zones", hit: "Hit or Miss" };
const DISTS = [["10", "10 m"], ["25", "25 m"], ["50", "50 m"], ["100", "100 m"], ["300", "300 m"], ["other", "Other"]];
const mm = (v) => (v == null ? "–" : `${F.dec(v, v % 1 ? 1 : 0)} mm`);

/** Library grid. */
export function libraryPage(app, types, redraw) {
  const all = sortTypes([...types.values()]);
  const f = view.f;
  const rows = filterTypes(all, { ...f, q });
  const searching = !!q.trim();
  // the search sits in the header (shared headerSearch); this page binds it to its filter
  app.search?.bind({ label: t("Search Targets"), placeholder: t("Search name, code or distance"), value: q, onQuery: (v) => { q = v; redraw(); } });
  const dists = DISTS.filter(([k]) => all.some((x) => distanceKey(x) === k));
  const distName = (k) => { const l = DISTS.find(([x]) => x === k)?.[1] || k; return k === "other" ? t(l) : l; };
  const famName = (k) => t(FAMILIES.find(([x]) => x === k)?.[1] || k);
  const plain = (x) => x.name.replace(/^BDS Z ?\d+ · /, "");
  const groups = view.arrange(rows, {
    compare: { name: (a, b) => plain(a).localeCompare(plain(b), undefined, { numeric: true }), distance: (a, b) => distanceNum(a) - distanceNum(b) },   // "code" = the order of sortTypes
    key: { fam: family, distance: distanceKey, scoring: scoringKind },
    order: (by) => ({ fam: FAMILIES.map(([k]) => k), distance: DISTS.map(([k]) => k), scoring: Object.keys(SCORING) })[by],
    title: (k, by) => (by === "fam" ? famName(k) : by === "distance" ? distName(k) : t(SCORING[k])),
  });
  const chips = [view.chip(redraw, "fam", famName(f.fam)), view.chip(redraw, "dist", distName(f.dist))];
  const options = () => [
    filterOption(t("Rulebook"), select([["", t("All Rulebooks")], ...FAMILIES.filter(([k]) => all.some((x) => family(x) === k)).map(([k]) => [k, famName(k)])], f.fam, view.set(redraw, "fam"), t("Rulebook"))),
    filterOption(t("Distance"), select([["", t("Any Distance")], ...dists.map(([k]) => [k, distName(k)])], f.dist, view.set(redraw, "dist"), t("Distance"))),
  ];
  return h("div", { class: "gn-page" },
    h("div", { class: "m-pagehead gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h2" }, t("Target Library")),
        h("span", { class: "gn-meta" }, t("{n} of {m} target types", { n: rows.length, m: all.length }))),
      view.bar(redraw, { options, active: chips, groups, searching })),
    filterChips(chips),
    groups.length ? view.draw(groups, redraw, { searching, body: (list) => h("div", { class: "gn-libgrid" }, list.map((x) => typeCard(app, x))) })
      : h("div", { class: "gn-empty" }, icon("target", { cls: "gn-emptyico" }), h("b", {}, t("Nothing found")), h("p", {}, t("Try another search or filter."))),
    h("p", { class: "m-hint" }, t("Vector faces drawn from the sizes in the rulebooks. \"Unverified\" means a size is assumed or measured from a drawing; the rulebook decides.")),
    h("p", { class: "m-hint" }, t("Targets showing a person (USPSA, IDPA, Bundeswehr figures) are for reference only: German civilian sport shooting does not allow them (§ 7 AWaffV).")));
}

function typeCard(app, type) {
  const code = bdsCode(type);
  const n = targetsOfType(app.book, type.id).length;
  return h("button", { type: "button", class: "gn-card gn-libcard", onclick: () => app.open("library", `type:${type.id}`) },
    h("span", { class: "gn-libface", "aria-hidden": "true" }, faceSvg(type)),
    h("span", { class: "gn-libtext" },
      h("span", { class: "gn-chips" },
        code ? h("span", { class: "m-tag gn-ztag" }, h("b", {}, code)) : null,
        family(type) !== "bds" ? h("span", { class: "m-tag" }, famLabel(type)) : null,
        type.ref ? h("span", { class: "m-tag" }, t("Reference")) : null,
        type.verified ? null : h("span", { class: "m-tag gn-unver" }, t("unverified"))),
      h("b", {}, type.name.replace(/^BDS Z ?\d+ · /, "")),
      h("span", { class: "gn-meta" }, [type.distance, t(SCORING[scoringKind(type)])].filter(Boolean).join(" · ")),
      n ? h("span", { class: "gn-libmine" }, icon("check", { cls: "gn-ico gn-inline" }), tn(n, "{n} evaluated", "{n} evaluated")) : null));
}

const famLabel = (type) => { const f = FAMILIES.find(([k]) => k === family(type)); return f ? t(f[1]) : family(type); };

/** Bundeswehr exercises that use this target (loaded lazily); null when none. */
function bwBox(app, types, type) {
  if (family(type) !== "bw") return null;
  const box = h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Bundeswehr Exercises")), h("p", { class: "gn-meta" }, t("Loading…")));
  loadBundeswehr().then((data) => {
    const list = exercisesFor(data, type.id);
    box.replaceChildren(h("h3", { class: "m-section-title" }, t("Bundeswehr Exercises"), h("span", { class: "gn-meta" }, String(list.length))),
      list.length ? h("ul", { class: "gn-list" }, list.map((e) => h("li", { class: "gn-li" },
        h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => openExercise(app, data, e, types) },
          h("span", { class: "gn-litext" }, h("span", { class: "gn-dcode" }, e.code), h("b", {}, data.weapons.find((w) => w.id === e.weapon)?.title || e.weapon),
            h("span", { class: "gn-meta" }, [e.distance, e.condition].filter(Boolean).join(" · "))),
          icon("right", { cls: "gn-ico gn-chev" }))))) : h("p", { class: "gn-meta" }, t("No exercise names this target.")));
  }, () => box.replaceChildren(h("h3", { class: "m-section-title" }, t("Bundeswehr Exercises")), h("p", { class: "gn-meta" }, t("Disciplines could not be loaded"))));
  return box;
}

/** Reference face (IPSC, USPSA, IDPA, Bundeswehr figure, service target): scoring table, note, sources. */
function refPage(app, types, type) {
  const back = h("div", { class: "gn-back" }, btn(t("Target Library"), () => app.open("library", null), { iconName: "left", variant: "ghost", cls: "gn-small" }));
  const facts = [
    type.distance ? [t("Distance"), type.distance] : null,
    [t("Rulebook"), famLabel(type)],
    [t("Scoring"), t(SCORING[scoringKind(type)])],
    type.sheet ? [t("Sheet"), `${F.int(type.sheet.w)} × ${F.int(type.sheet.h)} mm`] : null,
    [t("Status"), type.verified ? t("Verified from the rulebook") : t("Unverified")],
  ].filter(Boolean);
  return h("div", { class: "gn-page gn-detail" }, back,
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" },
        h("span", { class: "gn-caliber" }, `${famLabel(type)} · ${t("Reference")}`),
        h("h2", { class: "gn-h1" }, type.name),
        type.distance ? h("span", { class: "gn-meta" }, type.distance) : null)),
    h("div", { class: "gn-targetlayout m-cols" },
      h("section", { class: "gn-card gn-pane gn-targetfig gn-libbig" }, faceSvg(type, { label: type.name }),
        h("p", { class: "m-hint" }, t("Reference only: this face cannot be evaluated."))),
      h("div", { class: "gn-targetside m-col" },
        h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Facts")),
          h("dl", { class: "m-facts gn-facts" }, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
        type.scoring?.length ? h("section", { class: "gn-card gn-pane gn-table" }, h("h3", { class: "m-section-title" }, t("Scoring")),
          h("table", { class: "m-table" },
            h("thead", {}, h("tr", {}, [t("Zone"), t("Value")].map((x) => h("th", { scope: "col" }, x)))),
            h("tbody", {}, type.scoring.map((z) => h("tr", {}, h("td", {}, z.zone), h("td", {}, z.value)))))) : null,
        type.note ? h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Note")), h("p", {}, type.note)) : null)),
    bwBox(app, types, type),
    h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Sources")), h("ul", { class: "gn-dlist" }, h("li", {}, type.source))));
}

/** One target type in detail. */
export function typePage(app, types, type) {
  if (type.ref) return refPage(app, types, type);
  const back = h("div", { class: "gn-back" }, btn(t("Target Library"), () => app.open("library", null), { iconName: "left", variant: "ghost", cls: "gn-small" }));
  const code = bdsCode(type);
  const z = sizes(type);
  const kind = scoringKind(type);
  const mine = targetsOfType(app.book, type.id).sort((a, b) => b.date.localeCompare(a.date));
  const discBox = h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Used in Disciplines")), h("p", { class: "gn-meta" }, t("Loading…")));
  loadDisciplines().then((data) => {
    const list = disciplinesFor(data, type.id);
    const training = (data.training || []).filter((x) => code && new RegExp(`\\b${code.replace(" ", "\\s?")}\\b`).test(x.text));
    discBox.replaceChildren(h("h3", { class: "m-section-title" }, t("Used in Disciplines"), h("span", { class: "gn-meta" }, String(list.length))),
      list.length ? h("ul", { class: "gn-list" }, list.map((d) => h("li", { class: "gn-li" },
        h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => openDiscipline(app, data, d, types) },
          h("span", { class: "gn-litext" }, h("span", { class: "gn-dcode" }, d.code), h("b", {}, d.cls), h("span", { class: "gn-meta" }, `${d.discipline} · ${d.distance}`)),
          icon("right", { cls: "gn-ico gn-chev" }))))) : h("p", { class: "gn-meta" }, t("No BDS discipline names this target.")),
      training.length ? h("ul", { class: "gn-dlist gn-meta" }, training.map((x) => h("li", {}, x.text))) : null);
  }, () => discBox.replaceChildren(h("h3", { class: "m-section-title" }, t("Used in Disciplines")), h("p", { class: "gn-meta" }, t("Disciplines could not be loaded"))));

  const facts = [
    [t("Distance"), type.distance || "–"],
    code ? [t("BDS Code"), code] : null,
    [t("Scoring"), t(SCORING[kind])],
    kind !== "hit" ? [t("Zones"), F.int(z.count)] : null,
    z.best != null && kind !== "hit" ? [t("Best Zone"), `${z.bestValue} · Ø ${mm(z.best)}`] : null,
    z.innerTen ? [t("Inner Ten"), `Ø ${mm(z.innerTen)}`] : null,
    z.black ? [t("Black"), `Ø ${mm(z.black)}${type.black?.inner ? ` · ${t("paper inside {mm}", { mm: mm(type.black.inner) })}` : ""}`] : null,
    z.outer != null ? [t("Outer Ring"), `Ø ${mm(z.outer)}`] : null,
    z.sheet ? [t("Sheet"), `${F.int(z.sheet.w)} × ${F.int(z.sheet.h)} mm`] : null,
    [t("Status"), type.verified ? t("Verified from the rulebook") : t("Unverified")],
  ].filter(Boolean);
  const start = () => { S.set("last-type", type.id); app.go("targets", "new"); };
  return h("div", { class: "gn-page gn-detail" }, back,
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" },
        h("span", { class: "gn-caliber" }, [code, family(type) !== "bds" ? famLabel(type) : ""].filter(Boolean).join(" · ")),
        h("h2", { class: "gn-h1" }, type.name.replace(/^BDS Z ?\d+ · /, "")),
        h("span", { class: "gn-meta" }, type.distance)),
      app.writable ? h("div", { class: "gn-acts" }, btn(t("Evaluate with this Target"), start, { iconName: "camera", variant: "ghost", cls: "gn-small" })) : null),
    h("div", { class: "gn-targetlayout m-cols" },
      h("section", { class: "gn-card gn-pane gn-targetfig gn-libbig" }, faceSvg(type, { label: type.name }),
        type.sheetNote || type.sheet?.note ? h("p", { class: "m-hint" }, type.sheetNote || type.sheet.note) : null),
      h("div", { class: "gn-targetside m-col" },
        h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Facts")),
          h("dl", { class: "m-facts gn-facts" }, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
        mine.length ? h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Your Targets"), h("span", { class: "gn-meta" }, String(mine.length))),
          h("div", { class: "gn-thumbrow" }, mine.slice(0, 8).map((tg) => { const sc = scoreAll(type, tg.hits, tg.caliber);
            return h("button", { type: "button", class: "gn-sthumb", "aria-label": `${F.date(tg.date)} ${F.int(sc.rings)}`, onclick: () => app.go("targets", tg.id) },
              targetSvg(type, { hits: tg.hits, gauge: tg.caliber, numbers: false, series: false }), h("span", {}, `${F.date(tg.date)} · ${F.int(sc.rings)}`)); }))) : null)),
    family(type) === "bw" ? bwBox(app, types, type) : discBox,
    kind !== "hit" ? h("details", { class: "gn-card gn-pane gn-table" }, h("summary", {}, t("All Zones")),
      h("table", { class: "m-table" },
        h("thead", {}, h("tr", {}, [t("Value"), t("Diameter")].map((x) => h("th", { scope: "col" }, x)))),
        h("tbody", {}, [...type.rings].sort((a, b) => b.value - a.value || a.d - b.d).map((r) => h("tr", {}, h("td", {}, String(r.value)), h("td", {}, `Ø ${mm(r.d)}`)))))) : null,
    h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Sources")),
      h("ul", { class: "gn-dlist" }, [type.source, type.scoringSource, type.gaugeSource, type.bds].filter(Boolean).map((x) => h("li", {}, x)))));
}
