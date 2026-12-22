// One checklist (m-checklist from the design system): positions grouped by category, big rows to tick with gloves,
// target vs. stock per position ("Not in Stock", "Too Few", "Deadline Passed"), where it is stored, "Missing Last
// Time", weights, extra items, print (the browser's print dialog also saves a PDF).
import { h, icon, btn, clear } from "../../ui/dom.js";
import { openSheet, closeSheet, field, input, textarea } from "../../ui/sheet.js";
import { selectEl, armedButton, keepFocus } from "../../ui/forms.js";
import { live } from "../../model/kit.js";
import { placeLabel, todayIso } from "../../model/items.js";
import { positionStatus, isChecked, setCheck, progress, weights, missedLastTime, byCategory, addItemTo, positionWeight } from "../../model/checklist.js";
import { t, tn, date, kg } from "../../i18n.js";

export function mountChecklist(app, root, id) {
  const draw = () => keepFocus(root, () => render(app, root, id));
  draw();
  const unsub = app.repo.subscribe(draw);
  return { destroy: unsub };
}

function render(app, root, id) {
  const kit = app.kit;
  const cl = kit.checklists[id];
  const back = h("div", { class: "mi-back mi-noprint" }, btn(t("Checklists"), () => app.go("checklists"), { iconName: "left", variant: "ghost" }));
  if (!cl || cl.deleted) return clear(root, h("div", { class: "mi-page" }, back, h("div", { class: "mi-empty" }, h("b", {}, t("This checklist does not exist (any more).")))));
  const on = cl.date || todayIso();
  const p = progress(cl), w = weights(kit, cl), missed = missedLastTime(kit, cl);
  const status = new Map(cl.positions.map((x) => [x.id, positionStatus(kit, x, on)]));
  const nMissing = [...status.values()].filter((s) => s.missing).length, nShort = [...status.values()].filter((s) => s.short).length, nExp = [...status.values()].filter((s) => s.expired.length).length;
  const tpl = kit.templates[cl.templateId];

  const toggle = (posId) => app.act(() => app.repo.change((k) => { k.checklists[id] = setCheck(k.checklists[id], posId, !isChecked(k.checklists[id], posId)); return k; }, "Checklist ticked"));

  app.headAdd?.bind({ label: t("Add Item"), onClick: () => addItem(app, id) });
  clear(root, h("div", { class: "mi-page mi-clpage" }, back,
    h("div", { class: "m-pagehead mi-pagehead" },
      h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, cl.title),
        h("span", { class: "mi-meta" }, cl.date ? date(cl.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : t("No Date"), tpl && !tpl.deleted && tpl.name !== cl.title ? ` · ${tpl.name}` : "")),
      h("div", { class: "mi-acts mi-noprint" },
        btn(t("Print"), () => window.print(), { iconName: "print", variant: "ghost" }),
        btn(t("Edit"), () => editChecklist(app, id), { iconName: "edit", variant: "ghost" }))),
    h("div", { class: "m-kpis mi-kpis" },
      kpi(t("Packed"), `${p.done}/${p.total}`, p.done === p.total && p.total),
      kpi(t("Required Open"), String(p.requiredOpen)),
      kpi(t("Weight"), kg(w.total)),
      kpi(t("Packed Weight"), kg(w.checked))),
    w.unknown ? h("p", { class: "m-hint mi-noprint" }, tn(w.unknown, "{n} position has no weight (no item or no weight entered).", "{n} positions have no weight (no item or no weight entered).")) : null,
    nMissing || nShort || nExp ? h("div", { class: "m-notice", "data-level": "warn", role: "status" }, h("div", {},
      h("b", {}, t("Compared with your inventory: ")), [nMissing ? tn(nMissing, "{n} not in stock", "{n} not in stock") : "", nShort ? tn(nShort, "{n} too few", "{n} too few") : "", nExp ? tn(nExp, "{n} with a passed deadline", "{n} with a passed deadline") : ""].filter(Boolean).join(" · "))) : null,
    missed.size ? h("div", { class: "m-notice mi-noprint" }, h("div", {}, h("b", {}, t("Missing last time: ")), cl.positions.filter((x) => missed.has(x.id)).map((x) => x.name).join(", "))) : null,
    cl.note ? h("p", { class: "mi-notes" }, cl.note) : null,
    byCategory(cl.positions, app.categories()).map(({ category, positions }) => h("section", { class: "mi-card mi-clgroup" },
      h("h3", { class: "m-section-title" }, app.catName(category), h("span", { class: "mi-count" }, `${positions.filter((x) => isChecked(cl, x.id)).length}/${positions.length}`)),
      h("ul", { class: "m-checklist mi-checklist" }, positions.map((pos) => line(app, cl, pos, status.get(pos.id), missed.has(pos.id), toggle))))),
    h("div", { class: "mi-endrow mi-noprint" }, armedButton(t("Delete Checklist"), t("Delete? Tap Again"), () => { app.go("checklists"); app.act(() => app.remove("checklists", [id], t("Checklist deleted"), "Checklist deleted")); }))));
}

const kpi = (label, value, hot) => h("div", { class: "m-kpi", "data-hot": hot ? "" : null }, h("b", {}, value), h("span", {}, label));

function line(app, cl, pos, st, missedLast, toggle) {
  const kit = app.kit;
  const checked = isChecked(cl, pos.id);
  const places = [...new Set(st.items.map((it) => placeLabel(kit, it.placeId)).filter(Boolean))];
  const flags = [
    !pos.required ? h("span", { class: "m-tag" }, t("Optional")) : null,
    st.missing ? h("span", { class: "m-tag mi-warn" }, t("Not in Stock")) : null,
    st.short ? h("span", { class: "m-tag mi-warn" }, t("Too Few: {have} of {need}", { have: st.have, need: st.need })) : null,
    st.expired.length ? h("span", { class: "m-tag mi-warn" }, t("Deadline Passed")) : st.soon.length ? h("span", { class: "m-tag mi-soon" }, t("Deadline Soon")) : null,
    missedLast ? h("span", { class: "m-tag mi-soon" }, t("Missing Last Time")) : null,
  ].filter(Boolean);
  const where = places.length ? t("In {place}", { place: places.join("; ") }) : st.items.length ? t("No storage place") : "";
  const items = st.items.length && st.items.map((it) => it.name).join(", ") !== pos.name ? st.items.map((it) => it.name).join(", ") : "";
  const g = positionWeight(kit, pos);
  return h("li", { "data-state": st.ok ? "ok" : "warn" },
    h("button", { type: "button", class: "m-checkrow mi-checkrow", role: "checkbox", "aria-checked": String(checked), "data-fk": `pos-${pos.id}`, onclick: () => toggle(pos.id) },
      h("span", { class: "m-check", "aria-hidden": "true" }, icon("check", { cls: "" })),
      h("span", { class: "m-checkrow-qty" }, `${pos.qty}×`),
      h("span", { class: "m-checkrow-name" }, h("span", { class: "mi-postitle" }, pos.name),
        items ? h("span", { class: "m-checkrow-from" }, items) : null,
        where ? h("span", { class: "m-checkrow-from mi-where" }, icon("pin", { cls: "mi-inline" }), where) : null,
        flags.length ? h("span", { class: "mi-tags" }, flags) : null),
      g ? h("span", { class: "mi-poswt" }, kg(g)) : null),
    pos.extra ? h("button", { type: "button", class: "m-circle mi-xs mi-noprint", "aria-label": t("Remove {name}", { name: pos.name }), title: t("Remove"),
      onclick: () => app.act(() => app.repo.change((k) => { const c = k.checklists[cl.id]; k.checklists[cl.id] = { ...c, positions: c.positions.filter((x) => x.id !== pos.id) }; return k; }, "Checklist position removed")) }, icon("close", { cls: "" })) : null);
}

function editChecklist(app, id) {
  const cl = app.kit.checklists[id];
  const title = input(cl.title, { required: true, maxlength: 120, "data-autofocus": "" });
  const day = input(cl.date, { type: "date" });
  const note = textarea(cl.note, { rows: 3, maxlength: 2000 });
  openSheet({
    title: t("Edit Checklist"),
    body: () => {
      const form = h("form", { class: "mi-form" }, field(t("Title"), title), field(t("Date"), day), field(t("Notes"), note),
        h("div", { class: "mi-endrow" },
          btn(t("Untick All"), () => { closeSheet(); app.act(() => app.repo.change((k) => { const c = k.checklists[id]; let n = c; for (const p of c.positions) if (n.checks[p.id]?.on) n = setCheck(n, p.id, false); k.checklists[id] = n; return k; }, "Checklist reset")); }, { variant: "ghost", cls: "mi-left" }),
          btn(t("Cancel"), () => closeSheet(), { variant: "ghost" }), h("button", { type: "submit", class: "m-btn" }, t("Save"))));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!title.value.trim()) return title.focus();
        closeSheet();
        app.act(() => app.repo.change((k) => { k.checklists[id] = { ...k.checklists[id], title: title.value.trim(), date: day.value, note: note.value }; return k; }, "Checklist changed"));
      });
      return form;
    },
  });
}

/** Add an inventory item to this checklist (optional extra position). */
function addItem(app, id) {
  const cl = app.kit.checklists[id];
  const items = live(app.kit.items).filter((it) => !cl.positions.some((p) => p.itemIds.includes(it.id))).sort((a, b) => a.name.localeCompare(b.name));
  if (!items.length) { app.toast(t("Every item of your inventory is on this checklist.")); return; }
  const pick = selectEl(items.map((it) => [it.id, `${it.name} · ${app.catName(it.category)}`]), items[0].id, { "data-autofocus": "" });
  openSheet({
    title: t("Add Item"),
    body: () => {
      const form = h("form", { class: "mi-form" }, field(t("Item"), pick, t("Added as an optional position.")),
        h("div", { class: "mi-endrow" }, btn(t("Cancel"), () => closeSheet(), { variant: "ghost" }), h("button", { type: "submit", class: "m-btn" }, t("Add"))));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const it = app.kit.items[pick.value];
        closeSheet();
        app.act(() => app.repo.change((k) => { k.checklists[id] = addItemTo(k.checklists[id], it); return k; }, "Item added to a checklist"));
      });
      return form;
    },
  });
}
