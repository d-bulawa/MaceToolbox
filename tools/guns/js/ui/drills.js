// Drills section: well-known practice drills (drills/drills.json, own-word summaries) grouped by category,
// filters (for my guns / pistol / rifle, live or dry fire, category, search). A tap opens the drill sheet: course,
// standard, tips, the target (vector face, link to the target library), a par timer and the sessions logged
// with the drill ("Log as Session" presets the discipline with the drill name). Static data, no personal data.
import { h, icon, btn, clear, seg, select } from "./dom.js";
import { openSheet } from "./sheet.js";
import { faceSvg } from "./target-svg.js";
import { parTimer } from "./par-timer.js";
import { sessionForm } from "./sessions.js";
import { gunName } from "./guns.js";
import { loadTypes } from "../data/target-types.js";
import { filterDrills, drillText, drillSessions, myGunGroups } from "../model/drills.js";
import { listView, NONE } from "./listview.js";
import { filterChips, filterOption } from "../../../shared/viewbar.js";
import * as F from "./fmt.js";
import { t, tn, getLang } from "../i18n.js";

let cache = null;
export function loadDrills() {
  if (!cache) cache = fetch("./drills/drills.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("load"); return r.json(); }).catch((e) => { cache = null; throw e; });
  return cache;
}

const view = listView("drills", {
  filters: { gun: "mine", fire: "", cat: "" },
  sort: [["name", "Name"], ["rounds", "Fewest Rounds"], ["par", "Shortest Par Time"]],
  group: [["cat", "Category"], ["distance", "Distance"], NONE],
});
let q = "";                          // header search, kept while the page is open
const START = { ready: "From Ready", holster: "From the Holster", table: "From the Bench" };
const GUNS = { pistol: "Pistol", rifle: "Rifle" };

export function mountDrills(app, root) {
  const { store } = app;
  let data = null, failed = false, types = null;
  const draw = () => {
    if (!data) { clear(root, failed ? h("div", { class: "gn-empty" }, icon("warn", { cls: "gn-emptyico" }), h("b", {}, t("Drills could not be loaded"))) : h("div", { class: "gn-empty" }, h("span", { class: "gn-spinner", "aria-hidden": "true" }), t("Loading…"))); return; }
    clear(root, page(app, data, draw, () => types));
  };
  loadDrills().then((d) => { data = d; draw(); }, () => { failed = true; draw(); });
  loadTypes().then((m) => { types = m; }, () => {});
  draw();
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("role")) draw(); });
  return { destroy: unsub };
}

function catName(data, id) { return t(data.categories.find((c) => c.id === id)?.name || id); }

function page(app, data, redraw, types) {
  const mine = myGunGroups(app.book);
  const f = view.f;
  const rows = filterDrills(data.drills, { ...f, q }, mine);
  const searching = !!q.trim();
  // the search sits in the header (shared headerSearch); this page binds it to its filter
  app.search?.bind({ label: t("Search Drills"), placeholder: t("Search drill, author or target"), value: q, onQuery: (v) => { q = v; redraw(); } });
  const name = (d) => drillText(d, getLang()).name;
  const groups = view.arrange(rows, {
    compare: { name: (a, b) => name(a).localeCompare(name(b)), rounds: (a, b) => (a.rounds || 0) - (b.rounds || 0), par: (a, b) => (a.par || 999) - (b.par || 999) },
    key: { cat: (d) => d.cat, distance: (d) => (d.distance && d.distance !== "–" ? d.distance : "") },
    order: (by) => (by === "cat" ? data.categories.map((c) => c.id) : null),
    title: (k, by) => (by === "cat" ? catName(data, k) : k || t("Any Distance")),
  });
  const gunNames = { mine: t("For My Guns"), pistol: t("Pistol"), rifle: t("Rifle") }, fireNames = { live: t("Live Fire"), dry: t("Dry Fire") };
  const chips = [view.chip(redraw, "gun", gunNames[f.gun]), view.chip(redraw, "cat", f.cat && catName(data, f.cat)), view.chip(redraw, "fire", fireNames[f.fire])];
  const options = () => [
    filterOption(t("Gun Type"), seg([["mine", gunNames.mine], ["", t("All")], ["pistol", gunNames.pistol], ["rifle", gunNames.rifle]], f.gun, view.set(redraw, "gun"), t("Gun Type"))),
    filterOption(t("Category"), select([["", t("All Categories")], ...data.categories.map((c) => [c.id, t(c.name)])], f.cat, view.set(redraw, "cat"), t("Category"))),
    filterOption(t("Fire"), select([["", t("Live and Dry Fire")], ["live", fireNames.live], ["dry", fireNames.dry]], f.fire, view.set(redraw, "fire"), t("Fire"))),
  ];
  return h("div", { class: "gn-page gn-drills" },
    h("div", { class: "m-pagehead gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h2" }, t("Drills")),
        h("span", { class: "gn-meta" }, t("{n} of {m} drills", { n: rows.length, m: data.drills.length }))),
      view.bar(redraw, { options, active: chips, groups, searching })),
    filterChips(chips),
    h("p", { class: "m-hint" }, t("Shoot drills only on an approved range and only as the range rules and your association allow (in Germany § 7 AWaffV bans combat-style shooting, e.g. targets that show people).")),
    groups.length ? view.draw(groups, redraw, { cls: "gn-card gn-pane", searching, body: (list) => h("ul", { class: "gn-list" }, list.map((d) => row(app, data, d, types))) })
      : h("div", { class: "gn-empty" }, icon("list", { cls: "gn-emptyico" }), h("b", {}, t("Nothing found")), h("p", {}, t("Try another search or filter."))));
}

function facts(d) {
  return [
    d.live ? (d.rounds ? tn(d.rounds, "{n} round", "{n} rounds") : null) : t("Dry Fire"),
    d.distance && d.distance !== "–" ? d.distance : null,
    d.par ? t("Par {s} s", { s: F.dec(d.par, d.par % 1 ? 1 : 0) }) : null,
    t(START[d.start] || d.start),
  ].filter(Boolean);
}

function row(app, data, d, types) {
  const x = drillText(d, getLang());
  const n = drillSessions(app.book, d).length;
  return h("li", { class: "gn-li gn-dli" },
    h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => openDrill(app, data, d, types()) },
      h("span", { class: "gn-litext" },
        h("b", {}, x.name),
        h("span", { class: "gn-meta" }, x.summary),
        h("span", { class: "gn-chips" },
          d.guns.map((g) => h("span", { class: "m-tag" }, t(GUNS[g]))),
          facts(d).map((f) => h("span", { class: "gn-req" }, f))),
        n ? h("span", { class: "gn-dguns" }, icon("calendar", { cls: "gn-dgunico" }), tn(n, "{n} session logged", "{n} sessions logged")) : null),
      icon("right", { cls: "gn-ico gn-chev" })));
}

/** Drill sheet: summary, target, course, standard, tips, par timer, your sessions. */
export function openDrill(app, data, d, types) {
  const x = drillText(d, getLang());
  const type = d.type && types?.get ? types.get(d.type) : null;
  const timer = parTimer(d.par);
  const sessions = drillSessions(app.book, d);
  const hasGuns = Object.values(app.book.guns).some((g) => !g.archived);
  const sec = (title, ...kids) => h("section", { class: "gn-dsec" }, h("h3", { class: "m-section-title" }, title), ...kids);
  openSheet({
    title: x.name,
    wide: true,
    onClose: () => timer.destroy(),
    body: (close) => h("div", { class: "gn-dsheet" },
      h("div", { class: "gn-chips" },
        h("span", { class: "m-tag" }, catName(data, d.cat)),
        d.guns.map((g) => h("span", { class: "m-tag" }, t(GUNS[g]))),
        facts(d).map((f) => h("span", { class: "m-tag" }, f))),
      h("p", { class: "gn-dprog" }, x.summary),
      sec(t("Target"), h("div", { class: "gn-drtarget" },
        type ? h("button", { type: "button", class: "gn-drface", title: t("Open in the Target Library"), "aria-label": t("Open in the Target Library"), onclick: () => { close(); app.go("library", `type:${type.id}`); } }, faceSvg(type, { label: type.name })) : null,
        h("p", { class: "gn-meta" }, x.target))),
      sec(t("Course of Fire"), h("ol", { class: "gn-dlist" }, x.steps.map((s) => h("li", {}, s)))),
      x.standard ? sec(t("Standard"), h("p", { class: "gn-dstd" }, x.standard)) : null,
      x.tips.length ? sec(t("Tips"), h("ul", { class: "gn-dlist gn-meta" }, x.tips.map((s) => h("li", {}, s)))) : null,
      sec(t("Par Timer"), timer.el),
      sec(t("Your Sessions"),
        sessions.length ? h("ul", { class: "gn-list" }, sessions.slice(0, 5).map((s) => h("li", { class: "gn-li" },
          h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => { close(); app.go("sessions", s.id); } },
            h("span", { class: "gn-litext" }, h("b", {}, F.date(s.date)), h("span", { class: "gn-meta" }, [gunName(app.book.guns[s.gunId] || {}), tn(s.shots || 0, "{n} shot", "{n} shots"), s.notes].filter(Boolean).join(" · "))),
            icon("right", { cls: "gn-ico gn-chev" })))))
          : h("p", { class: "gn-meta" }, t("Not logged yet. Log a session with this drill as the discipline; times and notes go in the notes.")),
        app.writable && hasGuns ? h("div", {}, btn(t("Log as Session"), () => { close(); sessionForm(app, null, { discipline: d.name, shots: d.rounds || 0 }); }, { iconName: "plus", variant: "ghost", cls: "gn-small" })) : null),
      h("p", { class: "m-hint" }, [t("Source: {src}", { src: d.origin }), t("Summary in our own words.")].join(" · "))),
  });
}
