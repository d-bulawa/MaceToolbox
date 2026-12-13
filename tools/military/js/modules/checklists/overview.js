// Checklists overview: upcoming exercises first (soonest on top), then past ones; "New Checklist" from a template.
import { h, icon, btn, clear } from "../../ui/dom.js";
import { openSheet, closeSheet, field, input } from "../../ui/sheet.js";
import { selectEl, keepFocus } from "../../ui/forms.js";
import { live } from "../../model/kit.js";
import { todayIso } from "../../model/items.js";
import { fromTemplate, progress, positionStatus } from "../../model/checklist.js";
import { t, tn, date } from "../../i18n.js";

export function mountOverview(app, root) {
  const draw = () => keepFocus(root, () => render(app, root));
  draw();
  const unsub = app.repo.subscribe(draw);
  return { destroy: unsub };
}

function render(app, root) {
  const kit = app.kit, today = todayIso();
  const all = live(kit.checklists);
  const upcoming = all.filter((c) => !c.date || c.date >= today).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const past = all.filter((c) => c.date && c.date < today).sort((a, b) => b.date.localeCompare(a.date));
  clear(root, h("div", { class: "mi-page" },
    h("div", { class: "mi-pagehead" },
      h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Checklists")), h("span", { class: "mi-meta" }, tn(upcoming.length, "{n} upcoming", "{n} upcoming"), " · ", tn(past.length, "{n} past", "{n} past"))),
      h("div", { class: "mi-acts" },
        btn(t("Templates"), () => app.go("checklists/templates"), { iconName: "list", variant: "ghost" }),
        btn(t("New Checklist"), () => newChecklist(app), { iconName: "plus", cls: "mi-addbtn" }))),
    all.length ? null : h("div", { class: "mi-empty" }, icon("checklist", { cls: "mi-emptyico" }), h("b", {}, t("No checklists yet")),
      h("p", {}, t("Make a checklist for your next exercise from a template. It compares what you need with what you have.")), btn(t("New Checklist"), () => newChecklist(app), { iconName: "plus" })),
    upcoming.length ? section(app, t("Upcoming"), upcoming, today) : null,
    past.length ? section(app, t("Past"), past, today) : null),
  h("button", { type: "button", class: "mi-fab", onclick: () => newChecklist(app) }, icon("plus", { cls: "" }), h("span", {}, t("New Checklist"))));
}

function section(app, title, list, today) {
  return h("section", { class: "mi-section" }, h("h3", { class: "m-section-title" }, title),
    h("div", { class: "mi-grid" }, list.map((c) => {
      const p = progress(c);
      const st = c.positions.map((x) => positionStatus(app.kit, x, c.date || today));
      const problems = st.filter((s) => !s.ok).length;
      return h("a", { class: "mi-card mi-clcard", href: `#/checklists/${encodeURIComponent(c.id)}`, "data-fk": `cl-${c.id}` },
        h("div", { class: "mi-cltop" }, h("b", {}, c.title), h("span", { class: "mi-meta" }, c.date ? date(c.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : t("No Date"))),
        h("div", { class: "m-meter mi-meter", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(p.total), "aria-valuenow": String(p.done), "aria-label": t("Packed") },
          h("span", { style: { width: `${p.total ? Math.round((p.done / p.total) * 100) : 0}%` } })),
        h("div", { class: "mi-clfoot" }, h("span", { class: "mi-meta" }, t("{done} of {total} packed", { done: p.done, total: p.total })),
          problems ? h("span", { class: "m-tag mi-warn" }, tn(problems, "{n} to check", "{n} to check")) : h("span", { class: "m-tag", "data-accent": "" }, t("Stock OK"))));
    })));
}

export function newChecklist(app, { templateId = "" } = {}) {
  const tpls = live(app.kit.templates).sort((a, b) => a.name.localeCompare(b.name));
  if (!tpls.length) { app.toast(t("Create a template first.")); app.go("checklists/templates"); return; }
  const tpl = selectEl(tpls.map((x) => [x.id, x.name]), templateId || tpls[0].id);
  const title = input("", { placeholder: tpls[0].name, maxlength: 120 });
  tpl.addEventListener("change", () => { title.placeholder = app.kit.templates[tpl.value]?.name || ""; });
  const day = input("", { type: "date" });
  openSheet({
    title: t("New Checklist"),
    body: () => {
      const form = h("form", { class: "mi-form" },
        field(t("Template"), tpl), field(t("Title"), title, t("For example the name of the exercise; without a title the template's name is used.")), field(t("Date"), day),
        h("p", { class: "m-hint" }, t("The positions are copied from the template with the items of your inventory that fit them. Later changes to the template do not change this checklist.")),
        h("div", { class: "mi-endrow" }, btn(t("Cancel"), () => closeSheet(), { variant: "ghost" }), h("button", { type: "submit", class: "m-btn" }, t("Create"))));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const tp = app.kit.templates[tpl.value];
        if (!tp) return;
        const cl = fromTemplate(app.kit, tp, { title: title.value.trim() || tp.name, date: day.value });
        closeSheet();
        app.act(async () => { await app.repo.change((k) => { k.checklists[cl.id] = cl; return k; }, "Checklist created"); app.go(`checklists/${cl.id}`); });
      });
      return form;
    },
  });
}
