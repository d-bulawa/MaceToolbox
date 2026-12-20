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
import * as F from "./fmt.js";
import { t, tn, getLang } from "../i18n.js";

let cache = null;
export function loadDrills() {
  if (!cache) cache = fetch("./drills/drills.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("load"); return r.json(); }).catch((e) => { cache = null; throw e; });
  return cache;
}

let filter = { gun: "mine", fire: "", cat: "", q: "" };      // kept while the page is open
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
  const rows = filterDrills(data.drills, filter, mine);
  const set = (k) => (v) => { filter[k] = v; redraw(); };
  const search = h("input", { class: "m-input gn-dsearch gn-drsearch", type: "search", value: filter.q, placeholder: t("Search drill, author or target"), "aria-label": t("Search Drills"), autocomplete: "off" });
  search.addEventListener("input", () => { filter.q = search.value; const pos = search.selectionStart; redraw(); const s2 = document.querySelector(".gn-drsearch"); s2?.focus(); s2?.setSelectionRange(pos, pos); });
  const cats = data.categories.filter((c) => (filter.cat ? c.id === filter.cat : true));
  const sections = cats.map((c) => [c, rows.filter((d) => d.cat === c.id)]).filter(([, l]) => l.length).map(([c, list]) =>
    h("section", { class: "gn-card gn-pane" },
      h("h3", { class: "m-section-title" }, t(c.name), h("span", { class: "gn-meta" }, String(list.length))),
      h("ul", { class: "gn-list" }, list.map((d) => row(app, data, d, types)))));
  return h("div", { class: "gn-page gn-disc gn-drills" },
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h1" }, t("Drills")),
        h("span", { class: "gn-meta" }, t("{n} of {m} drills", { n: rows.length, m: data.drills.length })))),
    h("div", { class: "gn-filters" },
      seg([["mine", t("For My Guns")], ["", t("All")], ["pistol", t("Pistol")], ["rifle", t("Rifle")]], filter.gun, set("gun"), t("Gun Type")),
      search),
    h("div", { class: "gn-filters gn-dfilters" },
      h("label", { class: "gn-dsel" }, h("span", { class: "m-label" }, t("Category")), select([["", t("All Categories")], ...data.categories.map((c) => [c.id, t(c.name)])], filter.cat, set("cat"), t("Category"))),
      h("label", { class: "gn-dsel" }, h("span", { class: "m-label" }, t("Fire")), select([["", t("Live and Dry Fire")], ["live", t("Live Fire")], ["dry", t("Dry Fire")]], filter.fire, set("fire"), t("Fire")))),
    h("p", { class: "m-hint" }, t("Shoot drills only on an approved range and only as the range rules and your association allow (in Germany § 7 AWaffV bans combat-style shooting, e.g. targets that show people).")),
    sections.length ? sections : h("div", { class: "gn-empty" }, icon("list", { cls: "gn-emptyico" }), h("b", {}, t("Nothing found")), h("p", {}, t("Try another search or filter."))));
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
        type ? h("button", { type: "button", class: "gn-drface", title: t("Open in the Target Library"), "aria-label": t("Open in the Target Library"), onclick: () => { close(); app.setTab("targets"); app.open("targets", `type:${type.id}`); } }, faceSvg(type, { label: type.name })) : null,
        h("p", { class: "gn-meta" }, x.target))),
      sec(t("Course of Fire"), h("ol", { class: "gn-dlist" }, x.steps.map((s) => h("li", {}, s)))),
      x.standard ? sec(t("Standard"), h("p", { class: "gn-dstd" }, x.standard)) : null,
      x.tips.length ? sec(t("Tips"), h("ul", { class: "gn-dlist gn-meta" }, x.tips.map((s) => h("li", {}, s)))) : null,
      sec(t("Par Timer"), timer.el),
      sec(t("Your Sessions"),
        sessions.length ? h("ul", { class: "gn-list" }, sessions.slice(0, 5).map((s) => h("li", { class: "gn-li" },
          h("button", { type: "button", class: "gn-lirow gn-drow", onclick: () => { close(); app.setTab("sessions"); app.open("sessions", s.id); } },
            h("span", { class: "gn-litext" }, h("b", {}, F.date(s.date)), h("span", { class: "gn-meta" }, [gunName(app.book.guns[s.gunId] || {}), tn(s.shots || 0, "{n} shot", "{n} shots"), s.notes].filter(Boolean).join(" · "))),
            icon("right", { cls: "gn-ico gn-chev" })))))
          : h("p", { class: "gn-meta" }, t("Not logged yet. Log a session with this drill as the discipline; times and notes go in the notes.")),
        app.writable && hasGuns ? h("div", {}, btn(t("Log as Session"), () => { close(); sessionForm(app, null, { discipline: d.name, shots: d.rounds || 0 }); }, { iconName: "plus", variant: "ghost", cls: "gn-small" })) : null),
      h("p", { class: "m-hint" }, [t("Source: {src}", { src: d.origin }), t("Summary in our own words.")].join(" · "))),
  });
}
