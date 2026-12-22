// Inventory list. Columns (Dennis, 2026-12-13): Name, Quantity, Storage, Exercises (badge with the number of
// checklists the item is on; a tap opens the list and "Add to Exercise"). Phone: the same rows stacked.
import { h, icon, btn, seg, clear } from "../../ui/dom.js";
import { openSheet, closeSheet } from "../../ui/sheet.js";
import { live, ORIGINS } from "../../model/kit.js";
import { searchItems, placeLabel, placePath, deadlineState, dueList, todayIso, exercisesOf } from "../../model/items.js";
import { t, tn, date } from "../../i18n.js";
import { keepFocus } from "../../ui/forms.js";
import { openItem } from "./item-form.js";
import { openExercises } from "./exercises.js";
import { viewBar, filterChips, filterOption, foldState, foldGroup } from "../../../../shared/viewbar.js";
import * as settings from "../../settings.js";

// collapsed groups (Notion task "Collapsible Categories"), per device: "category:<id>" / "place:<id>"
const fold = foldState(settings, "collapsed");

// filters survive switching tabs while the page is open
const F = { q: "", origin: "all", cat: "", group: "category" };

export function mountList(app, root) {
  const draw = () => keepFocus(root, () => render(app, root, draw));
  draw();
  const unsub = app.repo.subscribe(draw);
  return { destroy: unsub, route: draw };
}

function render(app, root, redraw) {
  const kit = app.kit;
  const today = todayIso();
  const all = live(kit.items);
  let items = F.q ? searchItems(kit, F.q, app.catName) : all;
  if (F.origin !== "all") items = items.filter((x) => x.origin === F.origin);
  if (F.cat) items = items.filter((x) => x.category === F.cat);
  const due = dueList(kit, today);

  // the search sits in the header (shared headerSearch); this page binds it to its filter
  app.search?.bind({ label: t("Search"), placeholder: t("Search Name, Note, Place"), value: F.q, onQuery: (q) => { F.q = q; redraw(); } });
  const cats = app.categories().filter((c) => all.some((x) => x.category === c));
  const originName = (v) => t((ORIGINS.find(([o]) => o === v) || [v, v])[1]);
  const options = () => [
    filterOption(t("Origin"), seg([["all", t("All")], ...ORIGINS.map(([v, l]) => [v, t(l)])], F.origin, (v) => { F.origin = v; redraw(); }, t("Origin"))),
    filterOption(t("Category"), h("select", { class: "m-select", "aria-label": t("Category"), onchange: (e) => { F.cat = e.target.value; redraw(); } },
      h("option", { value: "" }, t("All Categories")), cats.map((c) => h("option", { value: c, selected: F.cat === c || null }, app.catName(c))))),
  ];
  const active = [
    F.origin !== "all" ? [originName(F.origin), () => { F.origin = "all"; redraw(); }] : null,
    F.cat ? [app.catName(F.cat), () => { F.cat = ""; redraw(); }] : null,
  ];
  const order = groupKeys(app, items);
  const bar = viewBar({
    left: [btn(t("Storage Places"), () => app.go("equipment/places"), { iconName: "pin", variant: "ghost" })],
    filter: { count: active.filter(Boolean).length, build: options, onReset: () => { Object.assign(F, { origin: "all", cat: "" }); redraw(); }, openSheet, closeSheet, endrow: "mi-endrow" },
    group: { options: [["category", t("Category")], ["place", t("Storage Place")]], value: F.group, onPick: (v) => { F.group = v; redraw(); } },
    // a search shows every hit, so it opens all groups without changing what is stored
    collapse: F.q.trim() ? null : { keys: order.map(foldKey), fold, onToggle: redraw },
  });

  app.headAdd?.bind({ label: t("Add Item"), onClick: () => openItem(app, null) });
  clear(root, h("div", { class: "mi-page" },
    h("div", { class: "m-pagehead mi-pagehead" },
      h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Equipment")), h("span", { class: "mi-meta" }, tn(all.length, "{n} item", "{n} items"), " · ",
        tn(all.filter((x) => x.origin === "issued").length, "{n} issued", "{n} issued"))),
      bar),
    filterChips(active),
    due.length ? dueNotice(app, due) : null,
    items.length ? groups(app, items, today, redraw, order) : empty(app, all.length)));
}

function dueNotice(app, due) {
  const exp = due.filter((d) => d.expired);
  const line = (d) => h("li", {}, h("button", { type: "button", class: "mi-link", onclick: () => openItem(app, d.item.id) }, d.item.name), ": ",
    d.deadline.label || t("Deadline"), " ", d.expired ? t("passed on {date}", { date: date(d.deadline.due) }) : t("due on {date}", { date: date(d.deadline.due) }));
  return h("div", { class: "m-notice mi-due", "data-level": "warn", role: "status" },
    h("div", {}, h("b", {}, exp.length ? tn(exp.length, "{n} deadline passed", "{n} deadlines passed") : tn(due.length, "{n} deadline soon", "{n} deadlines soon")),
      h("ul", { class: "mi-duelist" }, due.slice(0, 4).map(line)), due.length > 4 ? h("span", { class: "mi-meta" }, tn(due.length - 4, "and {n} more", "and {n} more")) : null));
}

const foldKey = (key) => `${F.group}:${key}`;
const groupOf = (kit, it) => (F.group === "place" ? (placePath(kit, it.placeId).at(-1)?.id || "") : it.category);

/** Keys of the groups that hold the shown items, in display order. */
function groupKeys(app, items) {
  const kit = app.kit;
  const keys = [...new Set(items.map((it) => groupOf(kit, it)))];
  if (F.group === "place") return keys.sort((a, b) => (a ? kit.places[a].name : "~").localeCompare(b ? kit.places[b].name : "~"));
  const cats = app.categories();
  return cats.filter((c) => keys.includes(c)).concat(keys.filter((c) => !cats.includes(c)));
}

function groups(app, items, today, redraw, order) {
  const kit = app.kit;
  return h("div", { class: "mi-groups" }, order.map((key) => {
    const list = items.filter((it) => groupOf(kit, it) === key).sort((a, b) => a.name.localeCompare(b.name));
    const title = F.group === "place" ? (key ? kit.places[key].name : t("No Storage Place")) : app.catName(key);
    return foldGroup({ key: foldKey(key), title, count: list.length, fold, onToggle: redraw, open: !!F.q.trim(), cls: "mi-card mi-group",
      body: () => h("div", { class: "mi-itable", role: "table", "aria-label": title },
        h("div", { class: "mi-irow mi-ihead", role: "row" }, ["Name", "Quantity", "Storage", "Exercises"].map((c) => h("span", { role: "columnheader" }, t(c)))),
        list.map((it) => row(app, it, today))) });
  }));
}

function row(app, it, today) {
  const kit = app.kit;
  const dl = deadlineState(it, today);
  const ex = exercisesOf(kit, it.id).length;
  const path = placePath(kit, it.placeId);
  const ref = path.find((p) => p.storageRef)?.storageRef;
  return h("div", { class: "mi-irow", role: "row", "data-fk": `row-${it.id}` },
    h("span", { role: "cell", class: "mi-iname" },
      h("button", { type: "button", class: "mi-namebtn", "data-fk": `item-${it.id}`, onclick: () => openItem(app, it.id) }, it.name),
      h("span", { class: "mi-tags" },
        h("span", { class: "m-tag", "data-accent": it.origin === "issued" ? "" : null }, t(it.origin === "issued" ? "Issued" : "Private")),
        it.condition === "defective" ? h("span", { class: "m-tag mi-warn" }, t("Defective")) : null,
        dl.expired.length ? h("span", { class: "m-tag mi-warn" }, t("Deadline Passed")) : dl.soon.length ? h("span", { class: "m-tag mi-soon" }, t("Deadline Soon")) : null)),
    h("span", { role: "cell", class: "mi-iqty" }, h("span", { class: "mi-celllabel" }, t("Quantity")), String(it.qty)),
    h("span", { role: "cell", class: "mi-iplace" }, h("span", { class: "mi-celllabel" }, t("Storage")),
      path.length ? h("span", {}, placeLabel(kit, it.placeId)) : h("span", { class: "mi-muted" }, t("Not Set")),
      ref ? h("span", { class: "mi-homeref", title: t("Linked to Mace Home") }, icon("home", { cls: "mi-inline" })) : null),
    h("span", { role: "cell", class: "mi-iex" }, h("span", { class: "mi-celllabel" }, t("Exercises")),
      h("button", { type: "button", class: "mi-exbtn", "data-zero": ex ? null : "", "data-fk": `ex-${it.id}`, "aria-label": tn(ex, "On {n} exercise", "On {n} exercises"), title: t("Exercises"), onclick: (e) => openExercises(app, it.id, e.currentTarget) }, String(ex))));
}

function empty(app, total) {
  return h("div", { class: "mi-empty" }, icon("box", { cls: "mi-emptyico" }),
    h("b", {}, total ? t("Nothing found") : t("No equipment yet")),
    h("p", {}, total ? t("Change the search or the filters.") : t("Import your BAN for the issued items, or add your own equipment by hand.")),
    total ? null : h("div", { class: "mi-acts" }, btn(t("Import BAN"), () => app.go("equipment/import"), { iconName: "import", variant: "ghost" }), btn(t("Add Item"), () => openItem(app, null), { iconName: "plus" })));
}
