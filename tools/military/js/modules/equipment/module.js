// Module "Equipment": inventory with storage places, deadlines and photos, and the BAN import.
// Routes: #/equipment (list), #/equipment/places (storage places), #/equipment/import (BAN import).
import { DE } from "./i18n-de.js";
import { mountList } from "./list.js";
import { mountPlaces } from "./places.js";
import { mountImport } from "./import.js";
import { dueList, todayIso } from "../../model/items.js";

export default {
  id: "equipment",
  label: "Equipment",
  icon: "box",
  dict: DE,
  badge: (app) => dueList(app.kit, todayIso()).filter((d) => d.expired).length,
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
