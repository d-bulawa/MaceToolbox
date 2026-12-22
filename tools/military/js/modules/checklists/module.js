// Module "Checklists": templates per exercise type (Biwak, KLF/IGF, … as data), a checklist per exercise made
// from a template, target vs. stock, ticking (offline too), weights, "missing last time", print.
// Routes: #/checklists (list), #/checklists/<id> (one checklist), #/checklists/templates[/<id>].
import { DE } from "./i18n-de.js";
import { mountOverview } from "./overview.js";
import { mountChecklist } from "./checklist.js";
import { mountTemplates } from "./templates.js";
import { live } from "../../model/kit.js";
import { todayIso } from "../../model/items.js";

export default {
  id: "checklists",
  label: "Checklists",
  icon: "checklist",
  dict: DE,
  badge: (app) => live(app.kit.checklists).filter((c) => c.date && c.date >= todayIso()).length,
  mount(app, root, route) {
    let view = null;
    const show = (r = "") => {
      view?.destroy?.();
      app.headAdd?.bind(null);
      root.replaceChildren();
      const [a, b] = r.split("/");
      view = a === "templates" ? mountTemplates(app, root, b || "") : a ? mountChecklist(app, root, a) : mountOverview(app, root);
    };
    show(route);
    return { route: show, destroy() { view?.destroy?.(); } };
  },
};
