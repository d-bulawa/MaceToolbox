// Item sheet: add or edit one piece of equipment (name, category, quantity, condition, weight, origin, storage
// place, deadlines, tags, notes, photo). Delete with Undo. Works offline (only the photo needs the server).
import { h, icon, btn, seg } from "../../ui/dom.js";
import { openSheet, closeSheet, field, input, textarea } from "../../ui/sheet.js";
import { stepper, selectEl, armedButton } from "../../ui/forms.js";
import { CONDITIONS, ORIGINS, PLACE_KINDS } from "../../model/kit.js";
import { placeTree, exercisesOf } from "../../model/items.js";
import { newId } from "../../model/ids.js";
import { shrinkPhoto } from "../../ui/photos.js";
import { t, tn, date } from "../../i18n.js";

export function placeOptions(app, { none = t("Not Set"), exclude = "" } = {}) {
  return [["", none], ...placeTree(app.kit).filter(({ place }) => place.id !== exclude).map(({ place, depth }) => [place.id, `${" ".repeat(depth)}${place.name}`])];
}

export function openItem(app, id, { preset = {} } = {}) {
  const cur = id ? app.kit.items[id] : null;
  if (id && (!cur || cur.deleted)) return;
  const it = cur ? structuredClone(cur) : { name: "", category: "other", qty: 1, condition: "good", weight: 0, origin: "private", deadlines: [], notes: "", photo: "", placeId: "", tags: [], banKey: "", ...preset };

  const name = input(it.name, { required: true, "data-autofocus": "", maxlength: 200 });
  const cat = selectEl(app.categories().map((c) => [c, app.catName(c)]), it.category);
  const qty = stepper(it.qty, { label: t("Quantity") });
  let condition = it.condition, origin = it.origin;
  const weight = input(it.weight || "", { type: "number", inputmode: "numeric", min: 0, placeholder: t("Grams per piece") });
  let place = selectEl(placeOptions(app), it.placeId);
  // a new storage place right here (inside the chosen one); linking to Mace Home happens on the places page
  const newName = h("input", { class: "m-input", placeholder: t("e.g. Box 3"), "aria-label": t("Name of the New Place"), maxlength: 120 });
  const newKind = selectEl(PLACE_KINDS.map(([v, l]) => [v, t(l)]), "box", { "aria-label": t("Kind") });
  const newRow = h("div", { class: "mi-row2 mi-newplace", hidden: true }, newName, newKind,
    btn(t("Create"), async () => {
      const nm = newName.value.trim();
      if (!nm) { newName.focus(); return; }
      const pid = newId("pl");
      await app.act(() => app.repo.change((k) => { k.places[pid] = { id: pid, name: nm, kind: newKind.value, parentId: place.value, storageRef: null }; return k; }, "Storage place added"));
      const p2 = selectEl(placeOptions(app), pid); place.replaceWith(p2); place = p2; newRow.hidden = true; newName.value = ""; p2.focus();
    }, { cls: "mi-small" }));
  const placeBox = h("div", { class: "mi-placebox" }, h("div", { class: "mi-row2" }, place,
    btn(t("New Place"), () => { newRow.hidden = !newRow.hidden; if (!newRow.hidden) newName.focus(); }, { iconName: "plus", variant: "ghost", cls: "mi-small" })), newRow);
  const tags = input(it.tags.join(", "), { placeholder: t("e.g. winter, field") });
  const notes = textarea(it.notes, { rows: 3, maxlength: 2000 });
  const deadlines = it.deadlines.map((d) => ({ ...d }));
  const dlBox = h("div", { class: "mi-deadlines" });
  const drawDl = () => {
    dlBox.replaceChildren(...deadlines.map((d, i) => h("div", { class: "mi-dlrow" },
      h("input", { class: "m-input", value: d.label, placeholder: t("e.g. Change Filter"), "aria-label": t("Deadline"), oninput: (e) => { d.label = e.target.value; } }),
      h("input", { class: "m-input", type: "date", value: d.due, "aria-label": t("Due Date"), oninput: (e) => { d.due = e.target.value; } }),
      h("button", { type: "button", class: "m-circle mi-xs", "aria-label": t("Remove Deadline"), onclick: () => { deadlines.splice(i, 1); drawDl(); } }, icon("close", { cls: "" })))),
    btn(t("Add Deadline"), () => { deadlines.push({ id: newId("d"), label: "", due: "" }); drawDl(); dlBox.querySelector(".mi-dlrow:last-of-type input")?.focus(); }, { iconName: "clock", variant: "ghost", cls: "mi-small" }));
  };
  drawDl();

  // photo: needs the server (stored there, never under tools/)
  let photo = it.photo;
  const photoBox = h("div", { class: "mi-photo" });
  const drawPhoto = async () => {
    photoBox.replaceChildren();
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      await app.act(async () => { const blob = await shrinkPhoto(f); const r = await app.transport.upload(blob, "item.jpg"); photo = r.id; drawPhoto(); });
    } });
    if (photo) {
      const img = h("img", { alt: t("Photo of the item") });
      app.transport.fileUrl?.(photo).then((u) => { img.src = u; }).catch(() => img.replaceWith(h("span", { class: "mi-muted" }, t("Photo not available offline"))));
      photoBox.append(h("figure", { class: "mi-photofig" }, img), btn(t("Remove Photo"), () => { photo = ""; drawPhoto(); }, { variant: "ghost", cls: "mi-small" }));
    } else {
      const can = app.repo.state.sync === "idle" || app.mock;
      photoBox.append(btn(t("Add Photo"), () => file.click(), { iconName: "camera", variant: "ghost", cls: "mi-small", disabled: !can }),
        can ? null : h("span", { class: "m-hint" }, t("Photos need the connection to the server.")));
    }
    photoBox.append(file);
  };
  drawPhoto();

  const ex = id ? exercisesOf(app.kit, id) : [];
  openSheet({
    title: cur ? t("Edit Item") : t("Add Item"),
    body: () => {
      const form = h("form", { class: "mi-form" },
        field(t("Name"), name),
        h("div", { class: "mi-formgrid" }, field(t("Category"), cat), field(t("Quantity"), qty.el)),
        field(t("Origin"), seg(ORIGINS.map(([v, l]) => [v, t(l)]), origin, (v) => { origin = v; }, t("Origin"))),
        field(t("Condition"), seg(CONDITIONS.map(([v, l]) => [v, t(l)]), condition, (v) => { condition = v; }, t("Condition"))),
        h("div", { class: "mi-formgrid" }, field(t("Weight (g per Piece)"), weight), field(t("Tags"), tags)),
        field(t("Storage Place"), placeBox, t("Box, backpack or cabinet; storage places can be linked to Mace Home.")),
        h("div", { class: "m-field mi-field" }, h("span", { class: "m-label" }, t("Deadlines")), dlBox, h("span", { class: "m-hint" }, t("Filters, batteries, expiry dates: shown in the list and on checklists."))),
        field(t("Notes"), notes),
        h("div", { class: "m-field mi-field" }, h("span", { class: "m-label" }, t("Photo")), photoBox),
        cur?.banKey ? h("p", { class: "m-hint" }, t("Imported from the BAN. A new import keeps your changes unless the quantity there changes.")) : null,
        ex.length ? h("p", { class: "m-hint" }, tn(ex.length, "On {n} exercise", "On {n} exercises"), ": ", ex.slice(0, 3).map((c) => `${c.title}${c.date ? ` (${date(c.date)})` : ""}`).join(", ")) : null,
        h("div", { class: "mi-endrow" },
          cur ? armedButton(t("Delete"), t("Delete? Tap Again"), () => { closeSheet(); app.act(() => app.remove("items", [id], t("Item deleted"), "Item deleted")); }, { cls: "mi-left" }) : null,
          btn(t("Cancel"), () => closeSheet(), { variant: "ghost" }),
          h("button", { type: "submit", class: "m-btn" }, t("Save"))));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const nm = name.value.trim();
        if (!nm) { name.focus(); app.toast(t("Enter a name."), { error: true }); return; }
        const bad = deadlines.find((d) => !d.due && d.label.trim());
        if (bad) { app.toast(t("A deadline needs a date."), { error: true }); return; }
        const next = { ...it, id: cur?.id || newId("i"), name: nm, category: cat.value, qty: qty.value, condition, origin,
          weight: Math.max(0, Math.round(Number(weight.value) || 0)), placeId: place.value, tags: tags.value.split(",").map((s) => s.trim()).filter(Boolean),
          notes: notes.value, photo, deadlines: deadlines.filter((d) => d.due) };
        closeSheet();
        app.act(() => app.repo.change((k) => { k.items[next.id] = next; return k; }, cur ? "Item changed" : "Item added"));
      });
      return form;
    },
  });
}
