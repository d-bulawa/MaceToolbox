// Disciplines → rulebook "Bundeswehr": the shooting exercises (Vorübung, Schul- and Wachschießübungen, marked
// Wertungsübungen for the Schützenschnur) of the public Zentralrichtlinie A2-222/0-0-4750 (Stand 2015) from
// disciplines/bundeswehr.json, grouped by weapon, with filters, an exercise sheet (course, targets as vector faces
// linking to the library, condition, references) and the Schützenschnur rules then and now. The exercise texts
// stay German like the source; static rule data, no personal data.
import { h, icon, select } from "./dom.js";
import { openSheet, closeSheet } from "./sheet.js";
import { faceSvg } from "./target-svg.js";
import { filterExercises, isWue } from "../model/bundeswehr.js";
import { listView, NONE } from "./listview.js";
import { filterChips, filterOption } from "../../../shared/viewbar.js";
import { t } from "../i18n.js";

let cache = null;
export function loadBundeswehr() {
  if (!cache) cache = fetch("./disciplines/bundeswehr.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("load"); return r.json(); }).catch((e) => { cache = null; throw e; });
  return cache;
}

// kept while the page is open
const view = listView("bundeswehr", {
  filters: { kind: "", weapon: "" },
  sort: [["code", "Code"], ["distance", "Distance"], ["shots", "Fewest Shots"]],
  group: [["weapon", "Weapon"], ["kind", "Type"], ["distance", "Distance"], NONE],
});
let q = "";
const KIND = { vor: "Preliminary", schul: "Training", wach: "Guard Duty" };
const WUE = { bronze: "Bronze", "silver-gold": "Silver/Gold" };

const kindTag = (data, e) => h("span", { class: "m-tag", title: data.kinds[e.kind] }, t(KIND[e.kind] || e.kind));
const wueTag = (e) => (isWue(e) ? h("span", { class: "m-tag gn-wue", title: e.wue.map((w) => t(WUE[w] || w)).join(", ") }, t("Qualification")) : null);
const nrTag = (data, x) => h("span", { class: "m-tag gn-ztag", title: data.targets[x.nr] || "" }, h("b", {}, `Nr. ${x.nr}`));

/** The Bundeswehr view of the Disciplines tab. head = the shared page head, rulebook = its filter option and chip. */
export function bwPage(app, data, redraw, types, head, rulebook) {
  const f = view.f;
  const rows = filterExercises(data.exercises, { ...f, q });
  const searching = !!q.trim();
  // the search sits in the header (shared headerSearch); this page binds it to its filter
  app.search?.bind({ label: t("Search Exercises"), placeholder: t("Search code, position or condition"), value: q, onQuery: (v) => { q = v; redraw(); } });
  const num = (v) => { const m = String(v ?? "").match(/\d+/); return m ? Number(m[0]) : 9999; };
  const weaponName = (id) => data.weapons.find((w) => w.id === id)?.title || id;
  const kinds = [["wue", t("Qualification")], ["schul", t("Training")], ["vor", t("Preliminary")], ["wach", t("Guard Duty")]];
  const groups = view.arrange(rows, {
    compare: { distance: (a, b) => num(a.distance) - num(b.distance), shots: (a, b) => num(a.shots) - num(b.shots) },   // "code" = the order of the regulation
    key: { weapon: (e) => e.weapon, kind: (e) => e.kind, distance: (e) => e.distance || "" },
    order: (by) => (by === "weapon" ? data.weapons.map((w) => w.id) : by === "kind" ? kinds.map(([k]) => k) : null),
    title: (k, by) => (by === "weapon" ? weaponName(k) : by === "kind" ? t(KIND[k] || k) : k || t("Any Distance")),
  });
  const chips = [rulebook.chip(), view.chip(redraw, "kind", kinds.find(([k]) => k === f.kind)?.[1]), view.chip(redraw, "weapon", weaponName(f.weapon))];
  const options = () => [
    rulebook.option(),
    filterOption(t("Exercise Type"), select([["", t("All")], ...kinds], f.kind, view.set(redraw, "kind"), t("Exercise Type"))),
    filterOption(t("Weapon"), select([["", t("All Weapons")], ...data.weapons.map((w) => [w.id, w.title])], f.weapon, view.set(redraw, "weapon"), t("Weapon"))),
  ];
  const showSchnur = !searching && !f.weapon && (!f.kind || f.kind === "wue");
  return h("div", { class: "gn-page" },
    head(t("{n} of {m} exercises", { n: rows.length, m: data.exercises.length }), view.bar(redraw, { options, active: chips, groups, searching })),
    filterChips(chips),
    h("p", { class: "m-hint" }, t("Shooting exercises of the Bundeswehr for reservists and soldiers. \"Qualification\" marks the Wertungsübungen for the Schützenschnur. Only for service shooting; the current regulation and the range officer decide.")),
    groups.length ? view.draw(groups, redraw, { cls: "gn-card gn-pane", searching, body: (list) =>
      h("ul", { class: "gn-list" }, list.map((e) => h("li", { class: "gn-li gn-dli" },
        h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => openExercise(app, data, e, types()) },
          h("span", { class: "gn-litext" },
            h("span", { class: "gn-dcode" }, e.code),
            h("b", {}, e.purpose || e.position),
            h("span", { class: "gn-meta" }, [e.distance, t("{n} shots", { n: e.shots }), e.position].filter(Boolean).join(" · ")),
            h("span", { class: "gn-chips" }, kindTag(data, e), wueTag(e), (e.targets || []).map((x) => nrTag(data, x))),
            e.condition ? h("span", { class: "gn-meta gn-bwcond" }, `${t("Condition")}: ${e.condition}`) : null),
          icon("right", { cls: "gn-ico gn-chev" }))))) })
      : h("div", { class: "gn-empty" }, icon("list", { cls: "gn-emptyico" }), h("b", {}, t("Nothing found")), h("p", {}, t("Try another search or filter."))),
    showSchnur ? schnur(data) : null,
    data.notes?.length ? h("ul", { class: "gn-dlist m-hint" }, data.notes.map((x) => h("li", {}, x))) : null,
    h("p", { class: "m-hint gn-source" }, t("Source: {src}", { src: data.source })));
}

function schnur(data) {
  const s = data.schuetzenschnur;
  if (!s) return null;
  const part = (x) => h("div", { class: "gn-dsec" }, h("p", { class: "gn-dprog" }, x.title), h("ul", { class: "gn-dlist" }, x.text.map((y) => h("li", {}, y))),
    x.checked ? h("p", { class: "gn-meta" }, t("Checked on {date}", { date: x.checked })) : null);
  return h("section", { class: "gn-card gn-pane gn-schnur" }, h("h3", { class: "m-section-title" }, t("Schützenschnur (Marksmanship Lanyard)")), part(s.current), part(s.old));
}

/** Exercise sheet: course, targets, condition, notes, references. */
export function openExercise(app, data, e, types) {
  const weapon = data.weapons.find((w) => w.id === e.weapon);
  const sec = (title, ...kids) => h("section", { class: "gn-dsec" }, h("h3", { class: "m-section-title" }, title), ...kids);
  const facts = [[t("Weapon"), weapon?.title || e.weapon], [t("Type"), data.kinds[e.kind] || e.kind], [t("Distance"), e.distance], [t("Shots"), e.shots], [t("Fire Mode"), e.fire], [t("Position"), e.position]].filter(([, v]) => v);
  openSheet({
    title: e.code,
    wide: true,
    body: () => h("div", { class: "gn-dsheet" },
      h("div", { class: "gn-chips" }, kindTag(data, e), wueTag(e), h("span", { class: "m-tag" }, e.distance)),
      e.purpose ? h("p", {}, e.purpose) : null,
      sec(t("Course of Fire"), h("dl", { class: "m-facts gn-facts" }, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
      sec(t("Condition"), h("p", {}, h("b", {}, e.condition || "–")),
        isWue(e) ? h("p", { class: "gn-meta" }, t("Counts as Wertungsübung for the Schützenschnur: {levels}", { levels: e.wue.map((w) => t(WUE[w] || w)).join(", ") })) : null),
      e.targets?.length ? sec(t("Targets"), h("div", { class: "gn-dfaces" }, e.targets.map((x) => {
        const type = x.type && types?.get ? types.get(x.type) : null;
        const fig = h("figure", { class: "gn-dface" }, type ? faceSvg(type, { label: data.targets[x.nr] }) : h("div", { class: "gn-dnoface" }, `Nr. ${x.nr}`),
          h("figcaption", {}, h("b", {}, `Nr. ${x.nr}`), h("span", {}, data.targets[x.nr] || ""), type && !type.verified ? h("span", { class: "gn-meta" }, t("unverified")) : null));
        return type ? h("button", { type: "button", class: "gn-drtarget", "aria-label": t("Open in the Target Library"), onclick: () => { closeSheet(); app.go("library", `type:${type.id}`); } }, fig) : fig;
      }))) : null,
      e.notes?.length ? sec(t("Notes"), h("ul", { class: "gn-dlist" }, e.notes.map((x) => h("li", {}, x)))) : null,
      sec(t("References"), h("ul", { class: "gn-refs" }, (e.refs || []).map((r) => h("li", {}, h("b", {}, [r.sec, r.page && t("page {p}", { p: r.page })].filter(Boolean).join(" · ")), r.what ? h("span", { class: "gn-meta" }, ` – ${r.what}`) : null)))),
      h("p", { class: "m-hint" }, t("Short summary of the Zentralrichtlinie A2-222/0-0-4750 (2015). Newer rules (nSAK) are not public; the current regulation decides."))),
  });
}
