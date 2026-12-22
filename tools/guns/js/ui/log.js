// Log section (tab "Log", was "Sessions"): one compact chronological list of trainings, competitions, cleanings,
// maintenance and purchases (model/log.js builds it from the book). Every row has a marker per type; filters
// by type and gun. Tap: a session opens its detail here, a cleaning/maintenance or gun purchase the gun, an
// ammunition purchase the ammunition. "Add" asks what to log.
import { h, icon, btn, clear, select } from "./dom.js";
import { openSheet } from "./sheet.js";
import { gunName, serviceForm } from "./guns.js";
import { ammoName, bookingForm } from "./ammo.js";
import { sessionForm, sessionDetail } from "./sessions.js";
import { logEntries, filterLog, logCounts, LOG_KINDS } from "../model/log.js";
import { todayIso, monthOf } from "../model/dates.js";
import { listView, NONE } from "./listview.js";
import { filterChips, filterOption } from "../../../shared/viewbar.js";
import * as F from "./fmt.js";
import { t, tn } from "../i18n.js";

/** Label and icon of each log type (colour: CSS [data-kind]). */
export const LOG_TYPES = {
  training: ["Training", "target"], competition: ["Competition", "star"], cleaning: ["Cleaning", "check"],
  maintenance: ["Maintenance", "wrench"], purchase: ["Purchase", "tag"],
};
const view = listView("log", {
  filters: { kind: "", gunId: "" },
  sort: [["new", "Newest First"], ["old", "Oldest First"]],
  group: [["month", "Month"], ["kind", "Type"], ["gun", "Gun"], NONE],
});

export function mountLog(app, root) {
  const { store } = app;
  const draw = () => {
    const s = store.get();
    const id = s.view.sessions;
    app.headAdd?.bind(null);
    clear(root, id && s.book.sessions[id] ? sessionDetail(app, s.book.sessions[id]) : page(app, draw));
  };
  draw();
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("view") || changed.has("role")) draw(); });
  return { destroy: unsub };
}

export function marker(kind) {
  const [label, ic] = LOG_TYPES[kind];
  return h("span", { class: "gn-logmark", "data-kind": kind, title: t(label) }, icon(ic));
}

function page(app, redraw) {
  const book = app.book;
  const all = logEntries(book);
  const rows = filterLog(all, book, view.f);
  const counts = logCounts(all);
  const canAdd = app.writable && Object.values(book.guns).some((g) => !g.archived);
  const year = todayIso().slice(0, 4);
  const sessYear = all.filter((e) => (e.kind === "training" || e.kind === "competition") && e.date.startsWith(year));
  const guns = Object.values(book.guns).sort((a, b) => gunName(a).localeCompare(gunName(b)));
  const f = view.f;
  const groups = view.arrange(rows, {
    compare: { old: (a, b) => a.date.localeCompare(b.date) },
    key: { month: (e) => monthOf(e.date), kind: (e) => e.kind, gun: (e) => (book.guns[e.gunId] ? e.gunId : "") },
    order: (by) => (by === "month" ? (a, b) => (view.sort === "old" ? a.localeCompare(b) : b.localeCompare(a)) : by === "kind" ? LOG_KINDS : null),
    title: (k, by) => (by === "month" ? F.month(k) : by === "kind" ? t(LOG_TYPES[k][0]) : k ? gunName(book.guns[k]) : t("No Gun")),
  });
  const chips = [f.kind ? view.chip(redraw, "kind", t(LOG_TYPES[f.kind][0])) : null, f.gunId ? view.chip(redraw, "gunId", gunName(book.guns[f.gunId] || {})) : null];
  const options = () => [
    filterOption(t("Type"), select([["", t("All")], ...LOG_KINDS.filter((k) => counts[k] || f.kind === k).map((k) => [k, `${t(LOG_TYPES[k][0])} (${F.int(counts[k])})`])], f.kind, view.set(redraw, "kind"), t("Type"))),
    guns.length > 1 ? filterOption(t("Gun"), select([["", t("All Guns")], ...guns.map((g) => [g.id, gunName(g)])], f.gunId, view.set(redraw, "gunId"), t("Gun"))) : null,
  ];
  const wrap = h("div", { class: "gn-page gn-logpage" },
    h("div", { class: "m-pagehead gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h2" }, t("Log"), h("span", { class: "gn-count" }, F.int(all.length))),
        h("span", { class: "gn-meta" }, `${t("Sessions {year}", { year })}: ${F.int(sessYear.length)} · ${t("Shots {year}", { year })}: ${F.int(sessYear.reduce((a, e) => a + e.shots, 0))}`)),
      all.length ? view.bar(redraw, { options, active: chips, groups }) : null),
    filterChips(chips));
  if (canAdd) app.headAdd?.bind({ label: t("Add"), onClick: () => addMenu(app) });
  if (!all.length) {
    wrap.append(h("div", { class: "gn-empty" }, icon("calendar", { cls: "gn-emptyico" }), h("b", {}, t("Nothing logged yet")),
      h("p", {}, Object.keys(book.guns).length ? t("Log a training or competition: the shots are booked out of the ammunition and counted for the gun.") : t("Add a gun first, then log your sessions.")),
      canAdd ? btn(t("Add Session"), () => sessionForm(app, null), { iconName: "plus" }) : null));
    return wrap;
  }
  if (!rows.length) wrap.append(h("p", { class: "m-hint" }, t("Nothing matches the filter.")));
  wrap.append(...view.draw(groups, redraw, { cls: "gn-card gn-logcard", body: (list) => h("ul", { class: "gn-loglist" }, list.map((e) => h("li", {}, logRow(app, e)))) }));
  return wrap;
}

function logRow(app, e) {
  const book = app.book;
  const g = e.gunId ? book.guns[e.gunId] : null;
  let title = e.title, meta = [], value = null, open;
  if (e.kind === "training" || e.kind === "competition") {
    title = e.title || t(LOG_TYPES[e.kind][0]);
    meta = [g ? gunName(g) : "", e.venue];
    value = [e.total != null ? h("b", {}, F.dec(e.total, e.total % 1 ? 1 : 0)) : null, h("span", {}, tn(e.shots, "{n} shot", "{n} shots"))];
    if (e.kind === "competition" && e.place) meta.unshift(t("Place {n}", { n: F.int(e.place) }));
    open = () => app.open("sessions", e.sessionId);
  } else if (e.kind === "cleaning" || e.kind === "maintenance") {
    meta = [e.note];
    value = h("span", {}, t("at {n} rounds", { n: F.int(e.rounds) }));
    open = () => app.go("guns", e.gunId);
  } else if (e.what === "gun") {
    meta = [t("Gun acquired")];
    open = () => app.go("guns", e.gunId);
  } else {
    const m = book.ammo[e.ammoId];
    title = m ? `${m.caliber} · ${ammoName(m)}` : e.title;
    meta = [e.note];
    value = [h("b", {}, `+${F.int(e.qty)}`), e.cents ? h("span", {}, F.money(e.cents)) : null];
    open = () => app.go("ammo", e.ammoId);
  }
  return h("button", { type: "button", class: "gn-logrow", "data-kind": e.kind, "data-year": view.group === "month" ? null : "", onclick: open },
    marker(e.kind),
    h("span", { class: "gn-logdate" }, view.group === "month" ? F.shortDate(e.date) : F.date(e.date)),
    h("span", { class: "gn-logtext" }, h("b", {}, title), h("span", { class: "gn-meta" }, meta.filter(Boolean).join(" · "))),
    h("span", { class: "gn-lognums" }, value));
}

/** "Add" in the Log: what to log. */
function addMenu(app) {
  const book = app.book;
  const ammo = Object.values(book.ammo).filter((m) => !m.archived);
  const choose = (fn) => () => { close(); fn(); };
  const item = (kind, label, hint, fn) => h("button", { type: "button", class: "gn-addchoice", "data-kind": kind, onclick: choose(fn) },
    marker(kind), h("span", { class: "gn-litext" }, h("b", {}, t(label)), h("span", { class: "gn-meta" }, t(hint))));
  const body = () => h("div", { class: "gn-addchoices" },
    item("training", "Session", "Training or competition", () => sessionForm(app, null)),
    item("cleaning", "Cleaning", "Cleaning of a gun", () => serviceForm(app, null, "cleaning")),
    item("maintenance", "Maintenance", "Service, parts replaced", () => serviceForm(app, null, "maintenance")),
    ammo.length ? item("purchase", "Ammunition Purchase", "Rounds bought", () => pickAmmo(app, ammo)) : null);
  const { close } = openSheet({ title: t("Add to the Log"), body });
}

function pickAmmo(app, ammo) {
  const body = () => h("ul", { class: "gn-list" }, ammo.map((m) => h("li", { class: "gn-li" },
    h("button", { type: "button", class: "gn-lirow", onclick: () => { close(); bookingForm(app, m, "purchase"); } },
      h("span", { class: "gn-litext" }, h("b", {}, m.caliber), h("span", { class: "gn-meta" }, ammoName(m)))))));
  const { close } = openSheet({ title: t("Which Ammunition?"), body });
}
