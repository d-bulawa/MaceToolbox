// Module "Checklists": templates per exercise type (Biwak, KLF/IGF, … as data), a checklist per exercise made
// from a template, target vs. stock, ticking (offline too), weights, "missing last time", print.
// Routes: #/checklists (list), #/checklists/<id> (one checklist), #/checklists/templates[/<id>].
import { DE } from "./i18n-de.js";
import { mountOverview } from "./overview.js";
import { mountChecklist } from "./checklist.js";
import { mountTemplates } from "./templates.js";
import { h } from "../../ui/dom.js";
import { t } from "../../i18n.js";

const subNav = (app, templates) => h("nav", { class: "m-seg m-subnav", "aria-label": t("Checklists") },
  [["checklists", "Events", !templates], ["checklists/templates", "Templates", templates]].map(([path, label, on]) =>
    h("button", { type: "button", "aria-pressed": String(on), "aria-current": on ? "page" : null, onclick: () => app.go(path) }, t(label))));

export default {
  id: "checklists",
  label: "Checklists",
  icon: "checklist",
  dict: DE,
  mount(app, root, route) {
    let view = null;
    const show = (r = "") => {
      view?.destroy?.();
      app.headAdd?.bind(null);
      const [a, b] = r.split("/");
      const body = h("div", {});
      // sub-section tabs on the two lists; one checklist or template has its own back button instead
      const list = !a || (a === "templates" && !b);
      root.replaceChildren(list ? h("div", { class: "m-subnavwrap" }, subNav(app, a === "templates"), body) : body);
      view = a === "templates" ? mountTemplates(app, body, b || "") : a ? mountChecklist(app, body, a) : mountOverview(app, body);
    };
    show(route);
    return { route: show, destroy() { view?.destroy?.(); } };
  },
};
