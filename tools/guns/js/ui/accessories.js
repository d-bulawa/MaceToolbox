// Armory → Accessories: every accessory (optics, sights, magazines, hearing and eye protection, cleaning kits,
// cases …) grouped by kind, with the gun it belongs to ("general" when not tied to a gun), a detail page with
// photos, and the same form as on the gun page. Storage places are never stored (guardedNotes).
import { h, icon, btn, clear, select } from "./dom.js";
import { fab, gunName, accForm, accKindLabel, ageText, accDue, ACC_KINDS, ACC_ICON } from "./guns.js";
import { ACC_SPECS, accAge, accMaintenance } from "../model/accessory.js";
import { todayIso } from "../model/dates.js";
import { thumb, photoSection } from "./photo-strip.js";
import * as F from "./fmt.js";
import { t, tn } from "../i18n.js";

/** Kind-specific value for display. */
function specText(type, extra, v) {
  if (type === "check") return t("Yes");
  if (type === "number") return extra?.unit ? `${F.dec(v, Number.isInteger(v) ? 0 : 1)} ${t(extra.unit)}` : F.dec(v, Number.isInteger(v) ? 0 : 1);
  return v;
}

const filter = { gunId: "" };     // "" all, "-" general, else a gun id

export function mountAccessories(app, root) {
  const { store } = app;
  const draw = () => {
    const s = store.get();
    const id = s.view.accessories;
    clear(root, id && s.book.accessories[id] ? detail(app, s.book.accessories[id]) : list(app, draw));
  };
  draw();
  const unsub = store.subscribe((changed) => { if (changed.has("book") || changed.has("view") || changed.has("role")) draw(); });
  return { destroy: unsub };
}

const accName = (a) => a.name || accKindLabel(a.kind);

function list(app, redraw) {
  const book = app.book;
  const all = Object.values(book.accessories);
  const rows = all.filter((a) => !filter.gunId || (filter.gunId === "-" ? !a.gunId : a.gunId === filter.gunId));
  const guns = Object.values(book.guns).sort((a, b) => gunName(a).localeCompare(gunName(b)));
  const wrap = h("div", { class: "gn-page" },
    h("div", { class: "gn-pagehead" },
      h("h2", { class: "gn-h2" }, t("Accessories"), h("span", { class: "gn-count" }, F.int(all.length))),
      app.writable ? btn(t("Add Accessory"), () => accForm(app, null, ""), { iconName: "plus", cls: "gn-addbtn" }) : null));
  if (!all.length) {
    wrap.append(h("div", { class: "gn-empty" }, icon("tag", { cls: "gn-emptyico" }), h("b", {}, t("No accessories yet")),
      h("p", {}, t("Optics, magazines, hearing protection and more: tie them to a gun or keep them as general gear.")),
      app.writable ? btn(t("Add Accessory"), () => accForm(app, null, ""), { iconName: "plus" }) : null));
    return wrap;
  }
  wrap.append(h("div", { class: "gn-filters" },
    h("label", { class: "gn-dsel" }, h("span", { class: "m-label" }, t("Gun")),
      select([["", t("All")], ["-", t("General Gear")], ...guns.map((g) => [g.id, gunName(g)])], filter.gunId, (v) => { filter.gunId = v; redraw(); }, t("Gun")))));
  for (const [kind, label] of ACC_KINDS) {
    const items = rows.filter((a) => a.kind === kind).sort((a, b) => accName(a).localeCompare(accName(b)));
    if (!items.length) continue;
    wrap.append(h("section", { class: "gn-accgroup" }, h("h3", { class: "m-section-title" }, t(label), h("span", { class: "gn-meta" }, String(items.length))),
      h("div", { class: "gn-grid" }, items.map((a) => card(app, a)))));
  }
  if (!rows.length) wrap.append(h("p", { class: "m-hint" }, t("Nothing matches the filter.")));
  if (app.writable) wrap.append(fab(t("Add Accessory"), () => accForm(app, null, "")));
  return wrap;
}

function card(app, a) {
  const g = a.gunId ? app.book.guns[a.gunId] : null;
  return h("button", { type: "button", class: "gn-card gn-guncard", onclick: () => app.open("accessories", a.id) },
    thumb(app, a, ACC_ICON[a.kind] || "tag"),
    h("span", { class: "gn-cardtext" },
      h("b", {}, accName(a)),
      h("span", { class: "gn-meta" }, [accKindLabel(a.kind), g ? gunName(g) : t("General Gear")].join(" · ")),
      a.notes ? h("span", { class: "gn-meta gn-clamp" }, a.notes) : null,
      accDue(a)));
}

// maintenance: next due date with state, the cycle, and "Mark as Maintained" (sets the last date to today)
function maintRows(app, a, row) {
  if (!a.maint?.on) return [];
  const m = accMaintenance(a, todayIso());
  const when = m ? h("span", { class: "gn-duewhen" }, F.date(m.due), " ", m.state === "ok" ? null : h("span", { class: "m-tag gn-duetag", "data-state": m.state }, m.days < 0 ? tn(-m.days, "{n} day overdue", "{n} days overdue") : m.days === 0 ? t("Today") : tn(m.days, "in {n} day", "in {n} days"))) : t("Not Set");
  const out = [...row(t("Maintenance Due"), when)];
  if (a.maint.mode === "cycle") {
    out.push(...row(t("Maintenance Cycle"), tn(a.maint.every, "every {n} month", "every {n} months")));
    out.push(...row(t("Last Maintenance"), h("span", { class: "gn-duewhen" }, a.maint.last ? F.date(a.maint.last) : "–", " ",
      app.writable ? btn(t("Mark as Maintained"), () => app.act(async () => { await app.update((d) => { d.accessories[a.id].maint.last = todayIso(); }, "Accessory maintained"); app.toast(t("Saved")); }), { iconName: "check", variant: "ghost", cls: "gn-small" }) : null)));
  }
  return out;
}

function detail(app, a) {
  const g = a.gunId ? app.book.guns[a.gunId] : null;
  const row = (k, v) => [h("dt", {}, k), h("dd", {}, v)];
  return h("div", { class: "gn-page gn-detail" },
    h("div", { class: "gn-back" }, btn(t("All Accessories"), () => app.open("accessories", null), { iconName: "left", variant: "ghost", cls: "gn-small" })),
    h("div", { class: "gn-pagehead" },
      h("div", { class: "gn-titleblock" }, h("span", { class: "gn-caliber" }, accKindLabel(a.kind)), h("h2", { class: "gn-h1" }, accName(a))),
      app.writable ? h("div", { class: "gn-acts" },
        btn(t("Edit"), () => accForm(app, a, a.gunId), { iconName: "edit", variant: "ghost", cls: "gn-small" }),
        btn(t("Delete"), () => app.act(async () => { await app.remove([["accessories", a.id]], t("Accessory deleted"), "Accessory deleted"); app.open("accessories", null); }), { iconName: "trash", variant: "ghost", cls: "gn-small" })) : null),
    h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Details")),
      h("div", { class: "gn-factsgrid" }, thumb(app, a, ACC_ICON[a.kind] || "tag", "gn-gunhero"),
        h("dl", { class: "m-facts gn-facts" },
          row(t("Kind"), accKindLabel(a.kind)),
          row(t("Gun"), g ? h("button", { type: "button", class: "gn-link", onclick: () => app.go("guns", g.id) }, gunName(g)) : t("General Gear")),
          ...(ACC_SPECS[a.kind] || []).filter(([k]) => a.specs?.[k] != null).flatMap(([k, label, type, extra]) => row(t(label), specText(type, extra, a.specs[k]))),
          a.acquired ? row(t("Purchase Date"), `${F.date(a.acquired)}${accAge(a.acquired, todayIso()) ? ` · ${ageText(accAge(a.acquired, todayIso()))}` : ""}`) : null,
          ...maintRows(app, a, row),
          a.notes ? row(t("Notes"), h("span", { class: "gn-notes" }, a.notes)) : null))),
    photoSection(app, "accessories", a, accName(a)));
}
