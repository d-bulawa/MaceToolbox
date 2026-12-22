// Plan (#/plan): the week plan (two thirds) and the shopping list (one third) side by side; each side
// scrolls on its own. Up to 900 px there is room for one side only: a switch at the top shows the week
// (#/plan) or the list (#/shopping), so Back works between them. On wide screens both addresses show both.

import { h, clear } from "./dom.js";
import { mountPlan } from "./plan.js";
import { mountShopping } from "./shopping.js";
import { bookEdit } from "./undo.js";
import { t } from "../i18n.js";

export function mountPlanView(app, root) {
  const { store } = app;
  const edit = bookEdit(app);
  const sides = [["week", "#/plan", "Week Plan"], ["list", "#/shopping", "Shopping List"]];
  const seg = h("div", { class: "m-seg", "data-tabs": "", role: "group", "aria-label": t("Plan") },
    sides.map(([k, hash, label]) => h("button", { type: "button", "data-side": k, onclick: () => { location.hash = hash; } }, t(label))));
  const week = h("section", { class: "ml-pane", "data-side": "week", "aria-label": t("Week Plan") });
  const list = h("section", { class: "ml-pane", "data-side": "list", "aria-label": t("Shopping List") });
  const view = h("div", { class: "ml-planview" }, h("div", { class: "ml-planbar" }, seg, edit.el), week, list);
  clear(root, view);
  const parts = [mountPlan(app, week), mountShopping(app, list)];

  function side() {
    const cur = store.get().route.side || "week";
    view.dataset.side = cur;
    for (const b of seg.children) b.setAttribute("aria-pressed", String(b.dataset.side === cur));
  }
  document.title = `${t("Plan")} · Mace Meals`;
  side();
  const unsub = store.subscribe((c) => { if (c.has("route")) side(); });
  return { destroy() { unsub(); edit.destroy(); parts.forEach((p) => p.destroy()); } };
}
