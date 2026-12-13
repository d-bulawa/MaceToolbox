// Exercises of an item (badge in the list): the checklists it is on, newest first, and "Add to Exercise" (as an
// optional extra position of a checklist that does not have it yet).
import { h, btn } from "../../ui/dom.js";
import { openSheet, closeSheet, field } from "../../ui/sheet.js";
import { selectEl } from "../../ui/forms.js";
import { live } from "../../model/kit.js";
import { exercisesOf, todayIso } from "../../model/items.js";
import { addItemTo } from "../../model/checklist.js";
import { t, date } from "../../i18n.js";

export function openExercises(app, itemId) {
  const it = app.kit.items[itemId];
  if (!it || it.deleted) return;
  const on = exercisesOf(app.kit, itemId);
  const today = todayIso();
  const others = live(app.kit.checklists).filter((c) => !on.includes(c))
    .sort((a, b) => ((a.date || "") >= today) === ((b.date || "") >= today) ? (a.date || "").localeCompare(b.date || "") : (a.date || "") >= today ? -1 : 1);
  openSheet({
    title: t("Exercises: {name}", { name: it.name }),
    body: () => {
      const pick = selectEl(others.map((c) => [c.id, `${c.title}${c.date ? ` · ${date(c.date)}` : ""}`]), others[0]?.id, { "aria-label": t("Exercise") });
      return h("div", { class: "mi-form" },
        on.length
          ? h("ul", { class: "mi-list" }, on.map((c) => h("li", { class: "mi-li" },
            h("a", { class: "mi-litext mi-lilink", href: `#/checklists/${encodeURIComponent(c.id)}` }, h("b", {}, c.title), h("span", { class: "mi-meta" }, c.date ? date(c.date) : t("No Date"), c.date && c.date < today ? ` · ${t("Past")}` : "")))))
          : h("p", { class: "m-hint" }, t("This item is not on any exercise checklist yet.")),
        others.length
          ? h("div", { class: "mi-addex" }, field(t("Add to Exercise"), pick),
            h("div", { class: "mi-endrow" }, btn(t("Add"), () => {
              const cl = app.kit.checklists[pick.value];
              if (!cl) return;
              closeSheet();
              app.act(async () => { await app.repo.change((k) => { k.checklists[cl.id] = addItemTo(k.checklists[cl.id], it); return k; }, "Item added to a checklist"); app.toast(t("Added to {name}.", { name: cl.title })); });
            }, { iconName: "plus" })))
          : h("p", { class: "m-hint" }, on.length ? t("It is on every checklist.") : t("Create a checklist for an exercise first.")));
    },
  });
}
