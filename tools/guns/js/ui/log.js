// Log section (tab "Log", was "Sessions"): one compact chronological list of trainings, competitions, cleanings,
// maintenance and purchases (model/log.js builds it from the book). Every row has a marker per type; filters
// by type and gun. Tap: a session opens its detail here, a cleaning/maintenance or gun purchase the gun, an
// ammunition purchase the ammunition. "Add" asks what to log.
import { h, icon, btn, clear, select } from "./dom.js";
import { openSheet } from "./sheet.js";
import { fab, gunName, serviceForm } from "./guns.js";
import { ammoName, bookingForm } from "./ammo.js";
import { sessionForm, sessionDetail } from "./sessions.js";
import { logEntries, filterLog, logCounts, LOG_KINDS } from "../model/log.js";
import { todayIso, monthOf } from "../model/dates.js";
import * as F from "./fmt.js";
import { t, tn } from "../i18n.js";

/** Label and icon of each log type (colour: CSS [data-kind]). */
export const LOG_TYPES = {
  training: ["Training", "target"], competition: ["Competition", "star"], cleaning: ["Cleaning", "check"],
  maintenance: ["Maintenance", "wrench"], purchase: ["Purchase", "tag"],
};
const filter = { kind: "", gunId: "" };      // kept while the page is open

export function mountLog(app, root) {
  const { store } = app;
  const draw = () => {
    const s = store.get();
    const id = s.view.sessions;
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
  const rows = filterLog(all, book, filter);
  const counts = logCounts(all);
  const canAdd = app.writable && Object.values(book.guns).some((g) => !g.archived);
  const year = todayIso().slice(0, 4);
  const sessYear = all.filter((e) => (e.kind === "training" || e.kind === "competition") && e.date.startsWith(year));
  const set = (k, v) => { filter[k] = v; redraw(); };
  const guns = Object.values(book.guns).sort((a, b) => gunName(a).localeCompare(gunName(b)));
  const wrap = h("div", { class: "gn-page gn-logpage" },
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h2" }, t("Log"), h("span", { class: "gn-count" }, F.int(all.length))),
        h("span", { class: "gn-meta" }, `${t("Sessions {year}", { year })}: ${F.int(sessYear.length)} · ${t("Shots {year}", { year })}: ${F.int(sessYear.reduce((a, e) => a + e.shots, 0))}`)),
      canAdd ? btn(t("Add"), () => addMenu(app), { iconName: "plus", cls: "gn-addbtn" }) : null));
  if (!all.length) {
    wrap.append(h("div", { class: "gn-empty" }, icon("calendar", { cls: "gn-emptyico" }), h("b", {}, t("Nothing logged yet")),
      h("p", {}, Object.keys(book.guns).length ? t("Log a training or competition: the shots are booked out of the ammunition and counted for the gun.") : t("Add a gun first, then log your sessions.")),
      canAdd ? btn(t("Add Session"), () => sessionForm(app, null), { iconName: "plus" }) : null));
    return wrap;
  }
  wrap.append(h("div", { class: "gn-logfilters" },
    h("div", { class: "gn-chips gn-logchips", role: "group", "aria-label": t("Type") },
      h("button", { type: "button", class: "m-chip", "aria-pressed": String(!filter.kind), onclick: () => set("kind", "") }, t("All")),
      LOG_KINDS.map((k) => h("button", { type: "button", class: "m-chip gn-logchip", "data-kind": k, "aria-pressed": String(filter.kind === k), disabled: !counts[k] || null, onclick: () => set("kind", filter.kind === k ? "" : k) },
        h("span", { class: "gn-logdot", "aria-hidden": "true" }), t(LOG_TYPES[k][0]), h("small", {}, F.int(counts[k]))))),
    guns.length > 1 ? select([["", t("All Guns")], ...guns.map((g) => [g.id, gunName(g)])], filter.gunId, (v) => set("gunId", v), t("Gun")) : null));
  if (!rows.length) wrap.append(h("p", { class: "m-hint" }, t("Nothing matches the filter.")));
  let month = "", list = null;
  const box = h("div", { class: "gn-card gn-logcard" });
  for (const e of rows) {
    const m = monthOf(e.date);
    if (m !== month) { month = m; box.append(h("h3", { class: "gn-logmonth" }, F.month(m))); list = h("ul", { class: "gn-loglist" }); box.append(list); }
    list.append(h("li", {}, logRow(app, e)));
  }
  if (rows.length) wrap.append(box);
  if (canAdd) wrap.append(fab(t("Add"), () => addMenu(app)));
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
  return h("button", { type: "button", class: "gn-logrow", "data-kind": e.kind, onclick: open },
    marker(e.kind),
    h("span", { class: "gn-logdate" }, F.shortDate(e.date)),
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
