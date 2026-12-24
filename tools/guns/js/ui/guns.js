// Guns section: list of guns (photo, caliber, round count, service state) and the detail of one gun with its
// facts (serial number masked until "Show"), photos and accessories. Forms open in sheets.
import { h, icon, btn, iconButton, clear, seg, select } from "./dom.js";
import { openSheet, field, input, textarea } from "./sheet.js";
import { shrinkPhoto } from "./photos.js";
import { fitPhoto } from "./photo-strip.js";
import { newId } from "../model/ids.js";
import { roundsOf, maintenance } from "../model/rounds.js";
import { mentionsStorage, maskSerial } from "../model/privacy.js";
import { todayIso } from "../model/dates.js";
import { ACC_SPECS, cleanSpecs, cleanMaint, accAge, accMaintenance } from "../model/accessory.js";
import * as F from "./fmt.js";
import { t, tn } from "../i18n.js";
import { sessionForm } from "./sessions.js";
import { meter } from "./stats.js";
import { snack } from "./snack.js";
import { listView, NONE } from "./listview.js";
import { filterChips, filterOption } from "../../../shared/viewbar.js";
import { sortedSessions, seriesTotal } from "../model/sessions.js";

export const GUN_KINDS = [["pistol", "Pistol"], ["revolver", "Revolver"], ["rifle", "Rifle"], ["shotgun", "Shotgun"], ["air", "Air Gun"], ["other", "Other"]];
export const GUN_ACTIONS = [["", "Not Given"], ["semi", "Self-Loading"], ["bolt", "Bolt Action"], ["lever", "Lever Action"], ["pump", "Pump Action"], ["single", "Single Shot"], ["other", "Other"]];
export const ACC_KINDS = [["optic", "Optic"], ["sight", "Sight"], ["magazine", "Magazine"], ["suppressor", "Suppressor"], ["hearing", "Hearing Protection"], ["eyes", "Eye Protection"], ["cleaning", "Cleaning Kit"], ["case", "Case"], ["safe", "Gun Safe"], ["other", "Other"]];
/** Icon per accessory kind (cards, graph nodes). */
export const ACC_ICON = { optic: "eye", sight: "target", magazine: "box", suppressor: "minus", hearing: "bell", eyes: "eye", cleaning: "check", case: "box", safe: "lock", other: "tag" };
export const accKindLabel = (k) => kindLabel(k, ACC_KINDS);
/** "2 years 3 months" (or "" without a date). */
export function ageText(age) {
  if (!age) return "";
  const parts = [age.years ? tn(age.years, "{n} year", "{n} years") : "", age.months || !age.years ? tn(age.months, "{n} month", "{n} months") : ""].filter(Boolean);
  return t("Age: {age}", { age: parts.join(" ") });
}
export const CALIBERS = ["9 mm Luger", ".223 Remington", "5.56×45 mm NATO", ".22 lr", ".38 Special", ".357 Magnum", ".45 ACP", "4.5 mm (.177)"];
export const kindLabel = (k, list) => t((list.find(([v]) => v === k) || [k, k])[1]);
export const gunName = (g) => [g.maker, g.model].filter(Boolean).join(" ") || t("Unnamed Gun");

export function mountGuns(app, root) {
  const { store } = app;
  let photoUrls = new Map();
  const draw = () => {
    const s = store.get();
    const id = s.view.guns;
    app.headAdd?.bind(null);
    clear(root, id && s.book.guns[id] ? detail(app, s.book.guns[id], photoUrls) : list(app, photoUrls, draw));
  };
  draw();
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("view") || changed.has("role")) draw(); });
  return { destroy: unsub };
}

// ── list ──
const view = listView("guns", {
  filters: { kind: "", caliber: "" },
  sort: [["name", "Name"], ["rounds", "Most Rounds"], ["acquired", "Newest First"]],
  group: [["kind", "Kind"], ["caliber", "Caliber"], NONE],
});

function list(app, photoUrls, redraw) {
  const book = app.book;
  const guns = Object.values(book.guns).sort((a, b) => gunName(a).localeCompare(gunName(b)));
  const active = guns.filter((g) => !g.archived), archived = guns.filter((g) => g.archived);
  const f = view.f;
  const kinds = GUN_KINDS.filter(([k]) => active.some((g) => g.kind === k)), calibers = [...new Set(active.map((g) => g.caliber).filter(Boolean))].sort();
  const rows = active.filter((g) => (!f.kind || g.kind === f.kind) && (!f.caliber || g.caliber === f.caliber));
  const groups = view.arrange(rows, {
    compare: { rounds: (a, b) => roundsOf(book, b.id) - roundsOf(book, a.id), acquired: (a, b) => (b.acquired || "").localeCompare(a.acquired || "") },
    key: { kind: (g) => g.kind, caliber: (g) => g.caliber || "" },
    order: (by) => (by === "kind" ? GUN_KINDS.map(([k]) => k) : null),
    title: (k, by) => (by === "kind" ? kindLabel(k, GUN_KINDS) : k || t("No Caliber")),
  });
  const chips = [view.chip(redraw, "kind", kindLabel(f.kind, GUN_KINDS)), view.chip(redraw, "caliber", f.caliber)];
  const options = () => [
    filterOption(t("Kind"), select([["", t("All")], ...kinds.map(([k, l]) => [k, t(l)])], f.kind, view.set(redraw, "kind"), t("Kind"))),
    filterOption(t("Caliber"), select([["", t("All Calibers")], ...calibers.map((c) => [c, c])], f.caliber, view.set(redraw, "caliber"), t("Caliber"))),
  ];
  const wrap = h("div", { class: "gn-page" },
    h("div", { class: "m-pagehead gn-pagehead" },
      h("h2", { class: "gn-h2" }, t("Guns"), h("span", { class: "gn-count" }, F.int(active.length))),
      active.length ? view.bar(redraw, { options, active: chips, groups }) : null),
    filterChips(chips));
  if (app.writable) app.headAdd?.bind({ label: t("Add Gun"), onClick: () => gunForm(app, null) });
  if (!guns.length) {
    wrap.append(h("div", { class: "gn-empty" }, icon("gun", { cls: "gn-emptyico" }), h("b", {}, t("No guns yet")),
      h("p", {}, t("Add your first gun with maker, model and caliber. Storage places, safe codes and key hiding places are never stored.")),
      app.writable ? btn(t("Add Gun"), () => gunForm(app, null), { iconName: "plus" }) : null));
    return wrap;
  }
  wrap.append(...view.draw(groups, redraw, { body: (list) => h("div", { class: "gn-grid" }, list.map((g) => gunCard(app, g, photoUrls))) }));
  if (active.length && !rows.length) wrap.append(h("p", { class: "m-hint" }, t("Nothing matches the filter.")));
  if (archived.length) wrap.append(h("details", { class: "gn-archived" }, h("summary", {}, tn(archived.length, "{n} archived gun", "{n} archived guns")), h("div", { class: "gn-grid" }, archived.map((g) => gunCard(app, g, photoUrls)))));
  return wrap;
}

function gunCard(app, g, photoUrls) {
  const m = maintenance(app.book, g.id);
  const thumb = h("span", { class: "gn-cardthumb", "aria-hidden": "true" }, icon("gun", { cls: "gn-thumbico" }));
  if (g.photos[0]) photo(app, g.photos[0], photoUrls).then((url) => { if (url) { thumb.replaceChildren(); fitPhoto(thumb, url); } });
  return h("button", { type: "button", class: "gn-card gn-guncard", onclick: () => app.open("guns", g.id) },
    thumb,
    h("span", { class: "gn-cardtext" },
      h("b", {}, gunName(g)),
      h("span", { class: "gn-meta" }, [g.caliber, kindLabel(g.kind, GUN_KINDS)].filter(Boolean).join(" · ")),
      h("span", { class: "gn-cardfoot" },
        h("span", { class: "gn-rounds" }, tn(m.rounds, "{n} round", "{n} rounds")),
        m.due ? h("span", { class: "m-tag gn-due", "data-level": "warn" }, t("Service Due")) : m.soon ? h("span", { class: "m-tag", "data-accent": "" }, t("Service Soon")) : null)));
}

async function photo(app, hash, cache) {
  if (cache.has(hash)) return cache.get(hash);
  const url = await app.backend.photoUrl(hash).catch(() => null);
  cache.set(hash, url);
  return url;
}

// ── detail ──
function detail(app, g, photoUrls) {
  const book = app.book;
  const m = maintenance(book, g.id);
  let shown = false;
  const serialVal = h("span", { class: "gn-serial" }, maskSerial(g.serial));
  const eye = g.serial ? iconButton("eye", t("Show Serial Number"), () => {
    shown = !shown;
    serialVal.textContent = maskSerial(g.serial, shown);
    eye.replaceChildren(icon(shown ? "eyeoff" : "eye", { cls: "" }));
    eye.setAttribute("aria-label", t(shown ? "Hide Serial Number" : "Show Serial Number")); eye.title = eye.getAttribute("aria-label");
    eye.setAttribute("aria-pressed", String(shown));
    if (shown) setTimeout(() => { if (shown && document.contains(eye)) eye.click(); }, 30000);   // hides itself again after 30 s
  }, { cls: "gn-eye" }) : null;
  eye?.setAttribute("data-size", "xs");
  eye?.setAttribute("aria-pressed", "false");

  const facts = h("dl", { class: "m-facts gn-facts" },
    row(t("Caliber"), g.caliber || "–"),
    row(t("Kind"), kindLabel(g.kind, GUN_KINDS)),
    g.action ? row(t("Action"), kindLabel(g.action, GUN_ACTIONS)) : null,
    row(t("Serial Number"), g.restricted ? h("span", { class: "gn-meta" }, t("Only visible to editors")) : g.serial ? h("span", { class: "gn-serialrow" }, serialVal, eye) : "–"),
    row(t("Acquired"), g.acquired ? F.date(g.acquired) : "–"),
    row(t("Permit Entry"), g.restricted ? h("span", { class: "gn-meta" }, t("Only visible to editors")) : g.permit || "–"),
    row(t("Disciplines"), g.disciplines.length ? h("span", { class: "gn-chips" }, g.disciplines.map((d) => h("span", { class: "m-tag" }, d))) : "–"),
    row(t("Rounds"), h("span", {}, F.int(m.rounds), g.roundsBefore ? h("small", {}, ` · ${t("{n} before tracking", { n: F.int(g.roundsBefore) })}`) : null)),
    g.notes ? row(t("Notes"), h("span", { class: "gn-notes" }, g.notes)) : null);

  // Profile picture left of the facts = the first photo (scaled to fit, never cropped). Without a photo a
  // placeholder; for editors it opens the upload dialog. Any other photo can be made the profile picture.
  const canAdd = app.writable && g.photos.length < 8;
  const fileIn = canAdd ? h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/heic", hidden: true, onchange: () => { const f = fileIn.files?.[0]; fileIn.value = ""; if (f) addPhoto(app, g.id, f); } }) : null;
  let hero;
  if (g.photos[0]) {
    hero = h("figure", { class: "gn-gunhero" }, icon("gun", { cls: "gn-gunheroico" }));
    photo(app, g.photos[0], photoUrls).then((url) => { if (url) { hero.replaceChildren(); fitPhoto(hero, url, t("Profile picture of {name}", { name: gunName(g) })); } });
  } else if (canAdd) {
    hero = h("button", { type: "button", class: "gn-gunhero gn-gunheroadd", onclick: () => fileIn.click() }, icon("camera", { cls: "gn-gunheroico" }), h("span", {}, t("Add Photo")));
  } else hero = h("figure", { class: "gn-gunhero" }, icon("gun", { cls: "gn-gunheroico" }), h("figcaption", {}, t("No photos")));

  const accs = Object.values(book.accessories).filter((a) => a.gunId === g.id).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const photos = h("div", { class: "gn-photos" });
  g.photos.forEach((hash, i) => {
    const cell = h("div", { class: "gn-photo" });
    photo(app, hash, photoUrls).then((url) => { if (url) fitPhoto(cell, url, t("Photo of {name}", { name: gunName(g) })); });
    if (i === 0 && g.photos.length > 1) cell.append(h("span", { class: "m-tag gn-profiletag" }, icon("star", { cls: "" }), t("Profile Picture")));
    if (app.writable && i > 0) cell.append(iconButton("star", t("Use as Profile Picture"), () => app.act(async () => {
      await app.update((d) => { const p = d.guns[g.id].photos; if (p.includes(hash)) d.guns[g.id].photos = [hash, ...p.filter((x) => x !== hash)]; }, "Gun profile picture changed");
      app.toast(t("Profile picture changed"));
    }), { cls: "gn-photostar" }));
    if (app.writable) cell.append(iconButton("trash", t("Remove Photo"), () => app.act(async () => {
      await app.update((d) => { d.guns[g.id].photos = d.guns[g.id].photos.filter((x) => x !== hash); }, "Gun photo removed");
      app.toast(t("Photo removed"));
    }), { cls: "gn-photodel" }));
    photos.append(cell);
  });
  if (canAdd) photos.append(h("button", { type: "button", class: "gn-photo gn-photoadd", onclick: () => fileIn.click() }, icon("camera", { cls: "" }), h("span", {}, t("Add Photo"))), fileIn);

  return h("div", { class: "gn-page gn-detail" },
    h("div", { class: "gn-back" }, btn(t("All Guns"), () => app.open("guns", null), { iconName: "left", variant: "ghost", cls: "gn-small" })),
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("h2", { class: "gn-h1" }, gunName(g)), h("span", { class: "gn-meta" }, [g.caliber, kindLabel(g.kind, GUN_KINDS)].filter(Boolean).join(" · ")), g.archived ? h("span", { class: "m-tag" }, t("Archived")) : null),
      app.writable ? h("div", { class: "gn-acts" },
        btn(t("Edit"), () => gunForm(app, g), { iconName: "edit", variant: "ghost", cls: "gn-small" }),
        btn(t(g.archived ? "Restore" : "Archive"), () => app.act(() => app.update((d) => { d.guns[g.id].archived = !g.archived; }, g.archived ? "Gun restored from archive" : "Gun archived")), { variant: "ghost", cls: "gn-small" }),
        btn(t("Delete"), () => deleteGun(app, g), { iconName: "trash", variant: "ghost", cls: "gn-small" })) : null),
    m.due ? h("div", { class: "m-notice", "data-level": "warn", role: "status" }, t("Service due: {n} rounds since the last service (interval {i}).", { n: F.int(m.since), i: F.int(m.interval) })) : null,
    h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Details")), h("div", { class: "gn-factsgrid" }, hero, facts)),
    serviceSection(app, g),
    gunSessions(app, g),
    h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Photos")),
      g.photos.length || app.writable ? photos : h("p", { class: "m-hint" }, t("No photos")),
      app.writable ? h("p", { class: "m-hint" }, t("Photos are made small on this device and lose their location and camera data before upload.")) : null),
    h("section", { class: "gn-card gn-pane" },
      h("h3", { class: "m-section-title" }, t("Accessories"), app.writable ? btn(t("Add"), () => accForm(app, null, g.id), { iconName: "plus", variant: "ghost", cls: "gn-small" }) : null),
      accs.length ? h("ul", { class: "gn-list" }, accs.map((a) => accRow(app, a))) : h("p", { class: "m-hint" }, t("No accessories yet"))));
}

const row = (k, v) => [h("dt", {}, k), h("dd", {}, v)];

/** Service state (meter), "Log Service" and the service history of a gun. */
function serviceSection(app, g) {
  const m = maintenance(app.book, g.id);
  const list = [...g.services].sort((a, b) => b.date.localeCompare(a.date) || b.rounds - a.rounds);
  return h("section", { class: "gn-card gn-pane" },
    h("h3", { class: "m-section-title" }, t("Maintenance"), app.writable ? h("span", { class: "gn-acts" }, btn(t("Log Cleaning"), () => serviceForm(app, g, "cleaning"), { iconName: "check", variant: "ghost", cls: "gn-small" }), btn(t("Log Service"), () => serviceForm(app, g), { iconName: "wrench", variant: "ghost", cls: "gn-small" })) : null),
    m.interval ? meter(m) : h("p", { class: "m-hint" }, t("No service interval set. Set one under Edit to get a reminder.")),
    list.length ? h("ul", { class: "gn-list" }, list.map((v) => h("li", { class: "gn-li" },
      h("span", { class: "gn-litext" }, h("b", {}, F.date(v.date)), h("span", { class: "gn-meta" }, [t(v.kind === "cleaning" ? "Cleaning" : "Maintenance"), t("at {n} rounds", { n: F.int(v.rounds) }), v.note].filter(Boolean).join(" · "))),
      app.writable ? h("span", { class: "gn-liacts" }, iconButton("trash", t("Delete Service Entry"), () => app.act(async () => {
        await app.update((d) => { d.guns[g.id].services = d.guns[g.id].services.filter((x) => x.id !== v.id); }, "Service entry deleted");
        snack(t("Service entry deleted"), { action: t("Undo"), onAction: () => app.act(() => app.update((d) => { if (d.guns[g.id] && !d.guns[g.id].services.some((x) => x.id === v.id)) d.guns[g.id].services.push(v); }, "Service entry deleted undone")) });
      }), { cls: "gn-xs" })) : null))) : null);
}

export const SERVICE_KINDS = [["maintenance", "Maintenance"], ["cleaning", "Cleaning"]];

/** Log a cleaning or a maintenance (g null: pick the gun in the form). */
export function serviceForm(app, g, kind0 = "maintenance") {
  let kind = kind0;
  const guns = Object.values(app.book.guns).filter((x) => !x.archived || x.id === g?.id).sort((a, b) => gunName(a).localeCompare(gunName(b)));
  if (!guns.length) { app.toast(t("Add a gun first."), { error: true }); return; }
  const gunSel = h("select", { class: "m-select" }, guns.map((x) => h("option", { value: x.id, selected: x.id === g?.id }, gunName(x))));
  const date = input(todayIso(), { type: "date", max: todayIso() });
  const note = input("", { maxlength: 200, placeholder: t("e.g. full clean, spring replaced"), "data-autofocus": "" });
  const info = h("p", { class: "m-hint", "aria-live": "polite" });
  const upd = () => { info.textContent = t("Round count on that day: {n}", { n: F.int(roundsOf(app.book, gunSel.value, { until: date.value || todayIso() })) }); };
  date.addEventListener("input", upd); gunSel.addEventListener("change", upd); upd();
  const form = h("form", { class: "gn-form" },
    field(t("Kind"), seg(SERVICE_KINDS.map(([k, l]) => [k, t(l)]), kind, (x) => { kind = x; }, t("Kind"))),
    g ? h("p", { class: "gn-meta" }, gunName(g)) : field(t("Gun"), gunSel),
    field(t("Date"), date), info, field(t("Note"), note),
    h("div", { class: "gn-endrow" }, h("button", { type: "submit", class: "m-btn" }, t("Save"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const d0 = date.value || todayIso();
    const gid = g?.id || gunSel.value;
    app.act(async () => {
      await app.update((d) => { d.guns[gid].services.push({ id: newId("v"), kind, date: d0, rounds: roundsOf(d, gid, { until: d0 }), note: note.value.trim() }); }, kind === "cleaning" ? "Cleaning logged" : "Service logged");
      close(); app.toast(t(kind === "cleaning" ? "Cleaning logged" : "Service logged"));
    });
  });
  const { close } = openSheet({ title: t(kind0 === "cleaning" ? "Log Cleaning" : "Log Service"), body: () => form });
}

/** The last sessions with this gun, and "Add Session" with the gun preset. */
function gunSessions(app, g) {
  const list = sortedSessions(app.book).filter((s) => s.gunId === g.id);
  return h("section", { class: "gn-card gn-pane" },
    h("h3", { class: "m-section-title" }, tn(list.length, "{n} session", "{n} sessions"), app.writable && !g.archived ? btn(t("Add Session"), () => sessionForm(app, null, { gunId: g.id }), { iconName: "plus", variant: "ghost", cls: "gn-small" }) : null),
    list.length ? h("ul", { class: "gn-list" }, list.slice(0, 5).map((s) => {
      const tot = seriesTotal(s);
      return h("li", { class: "gn-li" }, h("button", { type: "button", class: "gn-lirow", onclick: () => { app.go("sessions", s.id); } },
        h("span", { class: "gn-litext" }, h("b", {}, s.discipline || F.date(s.date)), h("span", { class: "gn-meta" }, [F.date(s.date), s.venue].filter(Boolean).join(" · "))),
        h("span", { class: "gn-sessnums" }, tot != null ? h("b", {}, F.dec(tot, tot % 1 ? 1 : 0)) : null, h("span", {}, tn(s.shots, "{n} shot", "{n} shots")))));
    })) : h("p", { class: "m-hint" }, t("No sessions with this gun yet")));
}

/** Small tag for maintenance that is due or due soon (warn colour, never red), else null. */
export function accDue(a) {
  const m = accMaintenance(a, todayIso());
  return m && m.state !== "ok" ? h("span", { class: "m-tag gn-duetag", "data-state": m.state }, m.state === "due" ? t("Maintenance Due") : t("Maintenance Soon")) : null;
}

function accRow(app, a) {
  return h("li", { class: "gn-li" },
    h("button", { type: "button", class: "gn-lirow", onclick: () => app.go("accessories", a.id) },
      h("span", { class: "gn-litext" }, h("b", {}, a.name || kindLabel(a.kind, ACC_KINDS)), h("span", { class: "gn-meta" }, [kindLabel(a.kind, ACC_KINDS), a.notes].filter(Boolean).join(" · ")), accDue(a))),
    app.writable ? h("span", { class: "gn-liacts" },
      iconButton("edit", t("Edit {name}", { name: a.name || kindLabel(a.kind, ACC_KINDS) }), () => accForm(app, a, a.gunId), { cls: "gn-xs" }),
      iconButton("trash", t("Delete {name}", { name: a.name || kindLabel(a.kind, ACC_KINDS) }), () => app.act(() => app.remove([["accessories", a.id]], t("Accessory deleted"), "Accessory deleted")), { cls: "gn-xs" })) : null);
}

async function addPhoto(app, gunId, file) {
  await app.act(async () => {
    app.toast(t("Preparing photo…"));
    const blob = await shrinkPhoto(file);
    const hash = await app.backend.uploadPhoto(blob);
    await app.update((d) => { const g = d.guns[gunId]; if (g && !g.photos.includes(hash) && g.photos.length < 8) g.photos.push(hash); }, "Gun photo added");
    app.toast(t("Photo added"));
  });
}

function deleteGun(app, g) {
  const book = app.book;
  const sessions = Object.values(book.sessions).filter((s) => s.gunId === g.id);
  if (sessions.length) { app.toast(t("This gun has {n} sessions. Archive it instead, or delete the sessions first.", { n: F.int(sessions.length) }), { error: true }); return; }
  const accs = Object.values(book.accessories).filter((a) => a.gunId === g.id).map((a) => ["accessories", a.id]);
  app.act(async () => { await app.remove([...accs, ["guns", g.id]], t("Gun deleted"), "Gun deleted"); app.open("guns", null); });
}

// ── forms ──
/** Notes field with the storage check: a note that looks like a storage place or code needs a second confirm. */
export function guardedNotes(value) {
  const ta = textarea(value, { rows: 3, maxlength: 2000 });
  const warn = h("div", { class: "m-notice", "data-level": "warn", role: "alert", hidden: true }, t("This note looks like it names a storage place, a safe, a code or keys. Mace Guns must not hold that. Remove it, or save again to keep the note as it is."));
  let confirmed = "";
  return {
    el: [field(t("Notes"), ta, t("No storage places, safe codes or key hiding places.")), warn],
    get value() { return ta.value; },
    /** true when saving may go on. */
    check() {
      if (!mentionsStorage(ta.value) || confirmed === ta.value) { warn.hidden = true; return true; }
      confirmed = ta.value; warn.hidden = false; warn.scrollIntoView({ block: "nearest" }); return false;
    },
  };
}

function gunForm(app, g) {
  const isNew = !g;
  const v = g || { maker: "", model: "", caliber: "", kind: "pistol", action: "", serial: "", acquired: "", permit: "", disciplines: [], notes: "", roundsBefore: 0, serviceInterval: 0 };
  const maker = input(v.maker, { maxlength: 60, "data-autofocus": "" });
  const model = input(v.model, { maxlength: 80 });
  const caliber = input(v.caliber, { maxlength: 30, list: "gn-calibers" });
  let kind = v.kind;
  const action = select(GUN_ACTIONS.map(([k, l]) => [k, t(l)]), v.action || "", () => {}, t("Action"));
  const serial = input(v.serial, { maxlength: 40 });
  const acquired = input(v.acquired, { type: "date", max: todayIso() });
  const permit = input(v.permit, { maxlength: 80, placeholder: t("e.g. WBK no., position") });
  const disc = input(v.disciplines.join(", "), { maxlength: 400, list: "gn-disciplines", placeholder: t("Comma separated") });
  const before = input(String(v.roundsBefore || ""), { type: "number", inputmode: "numeric", min: 0, step: 1 });
  const interval = input(String(v.serviceInterval || ""), { type: "number", inputmode: "numeric", min: 0, step: 50, placeholder: t("e.g. 1000") });
  const notes = guardedNotes(v.notes);
  const err = h("div", { class: "m-notice", "data-level": "error", role: "alert", hidden: true });
  const known = [...new Set(Object.values(app.book.guns).flatMap((x) => x.disciplines))];
  const form = h("form", { class: "gn-form" },
    h("datalist", { id: "gn-calibers" }, [...new Set([...CALIBERS, ...Object.values(app.book.guns).map((x) => x.caliber), ...Object.values(app.book.ammo).map((x) => x.caliber)])].filter(Boolean).map((c) => h("option", { value: c }))),
    h("datalist", { id: "gn-disciplines" }, known.map((c) => h("option", { value: c }))),
    h("div", { class: "gn-formgrid" }, field(t("Maker"), maker), field(t("Model"), model), field(t("Caliber"), caliber)),
    field(t("Kind"), seg(GUN_KINDS.map(([k, l]) => [k, t(l)]), kind, (x) => { kind = x; }, t("Kind"))),
    field(t("Action"), action, t("Used to suggest disciplines.")),
    h("div", { class: "gn-formgrid" },
      field(t("Serial Number"), serial, t("Hidden in the view until you press Show.")),
      field(t("Acquired"), acquired),
      field(t("Permit Entry"), permit)),
    field(t("Disciplines"), disc),
    h("div", { class: "gn-formgrid" },
      field(t("Rounds Before Tracking"), before, t("Shots fired before you used Mace Guns.")),
      field(t("Service Interval (Rounds)"), interval, t("Reminder after this many rounds; empty = off."))),
    ...notes.el, err,
    h("div", { class: "gn-endrow" }, h("button", { type: "submit", class: "m-btn" }, t(isNew ? "Add Gun" : "Save"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!maker.value.trim() && !model.value.trim()) { err.textContent = t("Enter a maker or a model."); err.hidden = false; return; }
    if (!notes.check()) return;
    const n = (el) => { const x = parseInt(el.value, 10); return Number.isFinite(x) && x > 0 ? x : 0; };
    const data = { maker: maker.value.trim(), model: model.value.trim(), caliber: caliber.value.trim(), kind, action: action.value, serial: serial.value.trim(), acquired: acquired.value, permit: permit.value.trim(),
      disciplines: [...new Set(disc.value.split(",").map((s) => s.trim()).filter(Boolean))], notes: notes.value.trim(), roundsBefore: n(before), serviceInterval: n(interval) };
    app.act(async () => {
      const id = await app.update((d) => {
        if (isNew) { const nid = newId("g"); d.guns[nid] = { id: nid, ...data, photos: [], services: [], archived: false }; return nid; }
        Object.assign(d.guns[g.id], data); return g.id;
      }, isNew ? "Gun added" : "Gun changed");
      close();
      app.toast(t(isNew ? "Gun added" : "Saved"));
      if (isNew) app.open("guns", id);
    });
  });
  const { close } = openSheet({ title: t(isNew ? "Add Gun" : "Edit Gun"), body: () => form, wide: true });
}

export function accForm(app, a, gunId) {
  const isNew = !a;
  let kind = a?.kind || "magazine";
  const name = input(a?.name || "", { maxlength: 80, "data-autofocus": "" });
  const notes = guardedNotes(a?.notes || "");
  const gunSel = h("select", { class: "m-select" }, h("option", { value: "" }, t("Not tied to a gun")),
    Object.values(app.book.guns).map((g) => h("option", { value: g.id, selected: g.id === (a?.gunId ?? gunId) }, gunName(g))));
  // general: purchase date (age shown live), maintenance on/off with due date or cycle
  const acquired = input(a?.acquired || "", { type: "date", max: todayIso() });
  const age = h("p", { class: "m-hint" });
  const showAge = () => { age.textContent = ageText(accAge(acquired.value, todayIso())); age.hidden = !age.textContent; };
  acquired.addEventListener("input", showAge); showAge();
  const m0 = a?.maint || {};
  const st = { on: !!m0.on, mode: m0.mode === "date" ? "date" : "cycle" };
  const due = input(m0.due || "", { type: "date" });
  const every = input(m0.every ?? 12, { type: "number", min: 1, max: 240, inputmode: "numeric" });
  const last = input(m0.last || "", { type: "date", max: todayIso() });
  const maintBox = h("div", { class: "gn-form" });
  const drawMaint = () => maintBox.replaceChildren(...(!st.on ? [] : [
    seg([["cycle", t("Cycle")], ["date", t("Due Date")]], st.mode, (v) => { st.mode = v; drawMaint(); }, t("Maintenance")),
    ...(st.mode === "date" ? [field(t("Due On"), due)]
      : [field(t("Every (Months)"), every), field(t("Last Maintenance"), last, t("Empty: the cycle counts from the purchase date."))]),
  ]));
  drawMaint();
  const maintToggle = h("label", { class: "gn-check" }, h("input", { type: "checkbox", checked: st.on, onchange: (e) => { st.on = e.target.checked; drawMaint(); } }), h("span", {}, t("Requires Maintenance")));
  // kind-specific fields, rebuilt when the kind changes (values typed so far are kept per key)
  const specVals = { ...(a?.specs || {}) };
  const specBox = h("div", { class: "gn-form gn-specs" });
  const drawSpecs = () => {
    specBox.replaceChildren(...(ACC_SPECS[kind] || []).map(([key, label, type, extra]) => {
      const set = (v) => { specVals[key] = v; };
      if (type === "check") return h("label", { class: "gn-check" }, h("input", { type: "checkbox", checked: specVals[key] === true, onchange: (e) => set(e.target.checked) }), h("span", {}, t(label)));
      if (type === "select") return field(t(label), select([["", t("Not Given")], ...extra.map((o) => [o, o])], specVals[key] || "", set, t(label)));
      const el = input(specVals[key] ?? "", type === "number" ? { type: "number", min: extra?.min, max: extra?.max, step: "any", inputmode: "decimal" } : { maxlength: 60 });
      el.addEventListener("input", () => set(el.value));
      return field(extra?.unit ? `${t(label)} (${t(extra.unit)})` : t(label), el);
    }));
    specBox.hidden = !specBox.childElementCount;
  };
  drawSpecs();
  const kindNote = h("p", { class: "m-hint", hidden: kind !== "safe" }, t("Only the class and size: never where the safe stands, its code or where the key is."));
  const form = h("form", { class: "gn-form" },
    field(t("Kind"), h("select", { class: "m-select", onchange: (e) => { kind = e.target.value; kindNote.hidden = kind !== "safe"; drawSpecs(); } }, ACC_KINDS.map(([k, l]) => h("option", { value: k, selected: k === kind }, t(l))))),
    field(t("Name"), name),
    field(t("Gun"), gunSel),
    kindNote,
    specBox,
    field(t("Purchase Date"), acquired), age,
    maintToggle, maintBox,
    ...notes.el,
    h("div", { class: "gn-endrow" }, h("button", { type: "submit", class: "m-btn" }, t(isNew ? "Add" : "Save"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.value.trim() && !notes.value.trim()) { name.focus(); return; }
    if (!notes.check()) return;
    const specs = cleanSpecs(kind, specVals);
    if (Object.values(specs).some((v) => typeof v === "string" && mentionsStorage(v))) { app.toast(t("A detail looks like it names a storage place, a code or keys. Mace Guns must not hold that.")); return; }
    const data = { kind, name: name.value.trim(), gunId: gunSel.value, notes: notes.value.trim(), acquired: acquired.value,
      maint: cleanMaint({ ...st, due: due.value, every: every.value, last: last.value }), specs };
    app.act(async () => {
      await app.update((d) => { if (isNew) { const id = newId("a"); d.accessories[id] = { id, ...data, photos: [] }; } else Object.assign(d.accessories[a.id], data); }, isNew ? "Accessory added" : "Accessory changed");
      close(); app.toast(t(isNew ? "Accessory added" : "Saved"));
    });
  });
  // adding to a gun: choose between a new accessory and one that already exists (same kind list)
  const others = isNew && gunId ? Object.values(app.book.accessories).filter((x) => x.gunId !== gunId) : [];
  let close;
  if (!others.length) { ({ close } = openSheet({ title: t(isNew ? "Add Accessory" : "Edit Accessory"), body: () => form })); return; }
  const holder = h("div", {});
  const pick = existingPicker(app, others, gunId, kind, () => close());
  const show = (mode) => holder.replaceChildren(mode === "existing" ? pick : form);
  const body = h("div", { class: "gn-form" }, seg([["existing", t("Existing")], ["new", t("New")]], "existing", show, t("Accessory")), holder);
  show("existing");
  ({ close } = openSheet({ title: t("Add Accessory"), body: () => body }));
}

/** Pick an accessory that already exists (filtered by kind) and tie it to the gun. */
function existingPicker(app, list, gunId, kind0, done) {
  const kinds = ACC_KINDS.filter(([k]) => list.some((a) => a.kind === k));
  let kind = kinds.some(([k]) => k === kind0) ? kind0 : kinds[0][0];
  const rows = h("div", { class: "gn-pickrows", role: "list" });
  const owner = (a) => (a.gunId ? gunName(app.book.guns[a.gunId] || {}) : t("General Gear"));
  const draw = () => rows.replaceChildren(...list.filter((a) => a.kind === kind).sort((x, y) => (x.name || "").localeCompare(y.name || "")).map((a) =>
    h("button", { type: "button", class: "gn-addchoice", role: "listitem", onclick: () => link(a) },
      icon(ACC_ICON[a.kind] || "tag"),
      h("span", { class: "gn-litext" }, h("b", {}, a.name || kindLabel(a.kind, ACC_KINDS)), h("span", { class: "gn-meta" }, owner(a))))));
  const link = (a) => app.act(async () => {
    await app.update((d) => { d.accessories[a.id].gunId = gunId; }, "Accessory linked");
    done(); app.toast(t("Accessory linked"));
  });
  draw();
  return h("div", { class: "gn-form" },
    field(t("Kind"), select(kinds.map(([k, l]) => [k, t(l)]), kind, (v) => { kind = v; draw(); }, t("Kind"))),
    rows,
    h("p", { class: "m-hint" }, t("An accessory belongs to one gun or is general gear: picking it moves it to this gun.")));
}
