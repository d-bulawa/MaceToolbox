// Templates per exercise type (Biwak, KLF/IGF, Schulschießen … started from data/defaults.json, then the user's
// own data): list, and an editor for name, note and positions (name, category, quantity, required, match words).
// Each position shows how many inventory items fit it right now.
import { h, icon, btn, clear } from "../../ui/dom.js";
import { field, input, textarea } from "../../ui/sheet.js";
import { selectEl, stepper, armedButton, keepFocus } from "../../ui/forms.js";
import { live, normalizeTemplate } from "../../model/kit.js";
import { suggestItems } from "../../model/checklist.js";
import { newId } from "../../model/ids.js";
import { t, tn } from "../../i18n.js";
import { newChecklist } from "./overview.js";

export function mountTemplates(app, root, id) {
  if (id) return mountEditor(app, root, id);
  const draw = () => keepFocus(root, () => {
    const list = live(app.kit.templates).sort((a, b) => a.name.localeCompare(b.name));
    clear(root, h("div", { class: "mi-page" },
      h("div", { class: "mi-back" }, btn(t("Checklists"), () => app.go("checklists"), { iconName: "left", variant: "ghost" })),
      h("div", { class: "mi-pagehead" },
        h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Templates")), h("span", { class: "mi-meta" }, t("One per kind of exercise. Your own data: change, add and delete them freely."))),
        h("div", { class: "mi-acts" }, btn(t("New Template"), () => create(app), { iconName: "plus" }))),
      list.length ? h("section", { class: "mi-card mi-pane" }, h("ul", { class: "mi-list" }, list.map((x) => h("li", { class: "mi-li" },
        h("a", { class: "mi-litext mi-lilink", href: `#/checklists/templates/${encodeURIComponent(x.id)}`, "data-fk": `tpl-${x.id}` }, h("b", {}, x.name), h("span", { class: "mi-meta" }, tn(x.positions.length, "{n} position", "{n} positions"), x.note ? ` · ${x.note}` : "")),
        btn(t("Use"), () => newChecklist(app, { templateId: x.id }), { variant: "ghost", cls: "mi-small" })))))
        : h("div", { class: "mi-empty" }, icon("list", { cls: "mi-emptyico" }), h("b", {}, t("No templates")), h("p", {}, t("Create one for each kind of exercise."))),
    ));
  });
  draw();
  const unsub = app.repo.subscribe(draw);
  return { destroy: unsub };
}

function create(app) {
  const id = newId("tpl");
  app.act(async () => { await app.repo.change((k) => { k.templates[id] = normalizeTemplate({ id, name: t("New Template"), positions: [] }); return k; }, "Template created"); app.go(`checklists/templates/${id}`); });
}

/** Editor: edits a draft and saves it as a whole ("Save"), so half-typed rows never sync. */
function mountEditor(app, root, id) {
  const src = app.kit.templates[id];
  if (!src || src.deleted) {
    clear(root, h("div", { class: "mi-page" }, h("div", { class: "mi-back" }, btn(t("Templates"), () => app.go("checklists/templates"), { iconName: "left", variant: "ghost" })), h("div", { class: "mi-empty" }, h("b", {}, t("This template does not exist (any more).")))));
    // opened by a link before the first sync: show it as soon as it arrives
    let inner = null;
    const unsub = app.repo.subscribe(() => { const x = app.kit.templates[id]; if (!inner && x && !x.deleted) { unsub(); inner = mountEditor(app, root, id); } });
    return { destroy() { unsub(); inner?.destroy?.(); } };
  }
  const draft = structuredClone(src);
  let dirty = false;
  const touch = () => { dirty = true; saveBtn.disabled = false; };
  const saveBtn = btn(t("Save"), () => save(), { iconName: "check", disabled: true });

  function save() {
    draft.name = draft.name.trim() || t("Template");
    draft.positions = draft.positions.filter((p) => p.name.trim());
    app.act(async () => { await app.repo.change((k) => { k.templates[id] = normalizeTemplate(draft); return k; }, "Template changed"); dirty = false; saveBtn.disabled = true; app.toast(t("Template saved.")); });
  }

  function draw() {
    const name = input(draft.name, { "aria-label": t("Name"), maxlength: 120, "data-fk": "tname", oninput: (e) => { draft.name = e.target.value; touch(); } });
    const note = textarea(draft.note, { rows: 2, maxlength: 500, "data-fk": "tnote", oninput: (e) => { draft.note = e.target.value; touch(); } });
    clear(root, h("div", { class: "mi-page" },
      h("div", { class: "mi-back" }, btn(t("Templates"), () => { if (dirty) save(); app.go("checklists/templates"); }, { iconName: "left", variant: "ghost" })),
      h("div", { class: "mi-pagehead" }, h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, draft.name || t("Template")), h("span", { class: "mi-meta" }, tn(draft.positions.length, "{n} position", "{n} positions"))),
        h("div", { class: "mi-acts" }, btn(t("Use"), () => { if (dirty) save(); newChecklist(app, { templateId: id }); }, { variant: "ghost" }), saveBtn)),
      h("section", { class: "mi-card mi-pane" }, field(t("Name"), name), field(t("Note"), note)),
      h("section", { class: "mi-card mi-pane" },
        h("h3", { class: "m-section-title" }, t("Positions")),
        h("p", { class: "m-hint" }, t("Match words point a position to your inventory: items of the same category whose name or tags contain one of them. Without match words the longer words of the name are used.")),
        h("div", { class: "mi-tplrows" }, draft.positions.map((p, i) => posRow(app, p, i))),
        h("div", { class: "mi-endrow" }, btn(t("Add Position"), () => { draft.positions.push({ id: newId("p"), name: "", category: "other", qty: 1, required: true, match: [], itemIds: [] }); touch(); draw(); root.querySelector(".mi-tplrow:last-child input")?.focus(); }, { iconName: "plus", variant: "ghost" }))),
      h("div", { class: "mi-endrow" }, armedButton(t("Delete Template"), t("Delete? Tap Again"), () => { app.go("checklists/templates"); app.act(() => app.remove("templates", [id], t("Template deleted"), "Template deleted")); }), saveBtn)));
  }

  function posRow(app, p, i) {
    const n = p.name.trim() ? suggestItems(app.kit, { ...p, itemIds: [] }).length : 0;
    const qty = stepper(p.qty, { min: 1, max: 999, label: t("Quantity") });
    qty.input.addEventListener("change", () => { p.qty = qty.value; touch(); });
    qty.el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { p.qty = qty.value; touch(); }));
    return h("div", { class: "mi-tplrow", "data-fk": `row-${p.id}` },
      h("input", { class: "m-input mi-tplname", value: p.name, placeholder: t("Position, e.g. Schlafsack"), "aria-label": t("Position"), "data-fk": `pn-${p.id}`, oninput: (e) => { p.name = e.target.value; touch(); } }),
      selectEl(app.categories().map((c) => [c, app.catName(c)]), p.category, { "aria-label": t("Category"), onchange: (e) => { p.category = e.target.value; touch(); draw(); } }),
      qty.el,
      h("label", { class: "mi-req" }, h("input", { type: "checkbox", checked: p.required || null, onchange: (e) => { p.required = e.target.checked; touch(); } }), t("Required")),
      h("input", { class: "m-input mi-tplmatch", value: (p.match || []).join(", "), placeholder: t("Match words"), "aria-label": t("Match words"), onchange: (e) => { p.match = e.target.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean); touch(); draw(); } }),
      h("span", { class: "mi-meta mi-tplfit", "data-zero": n ? null : "" }, n ? tn(n, "{n} fitting item", "{n} fitting items") : t("Nothing in stock")),
      h("button", { type: "button", class: "m-circle mi-xs", "aria-label": t("Remove {name}", { name: p.name || t("Position") }), onclick: () => { draft.positions.splice(i, 1); touch(); draw(); } }, icon("close", { cls: "" })));
  }

  draw();
  return { destroy() { if (dirty) save(); } };
}
