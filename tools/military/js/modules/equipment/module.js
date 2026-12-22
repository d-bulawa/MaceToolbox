// Module "Equipment": inventory with storage places, deadlines and photos, and the BAN import.
// Routes: #/equipment (list), #/equipment/places (storage places), #/equipment/import (BAN import).
import { DE } from "./i18n-de.js";
import { mountList } from "./list.js";
import { mountPlaces } from "./places.js";
import { mountImport } from "./import.js";
import { openItem } from "./item-form.js";
import { dueList, todayIso } from "../../model/items.js";
import { t, date } from "../../i18n.js";

export default {
  id: "equipment",
  label: "Equipment",
  icon: "box",
  dict: DE,
  alerts: (app) => dueList(app.kit, todayIso()).map((d) => ({
    title: d.item.name, onClick: () => openItem(app, d.item.id),
    detail: `${d.deadline.label || t("Deadline")} ${d.expired ? t("passed on {date}", { date: date(d.deadline.due) }) : t("due on {date}", { date: date(d.deadline.due) })}`,
  })),
  mount(app, root, route) {
    let view = null, shown = null;
    const show = (r) => {
      const page = r.startsWith("places") ? "places" : r.startsWith("import") ? "import" : "list";
      if (page === shown && view?.route) { view.route(r); return; }
      view?.destroy?.();
      app.headAdd?.bind(null);
      root.replaceChildren();
      shown = page;
      view = page === "places" ? mountPlaces(app, root, r) : page === "import" ? mountImport(app, root) : mountList(app, root, r);
    };
    show(route || "");
    return { route: show, destroy() { view?.destroy?.(); } };
  },
};
