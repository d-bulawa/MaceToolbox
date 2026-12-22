// Module register: every tab of Mace Military is a module. A new module (Knowledge, Pocket Cards, Forms, Contacts …)
// is one folder under modules/ with a module.js and its own i18n-de.js, plus one line here; the frame needs no change.
//
//   export default {
//     id: "equipment",                 // route #/equipment/…, ?tab=equipment
//     label: "Equipment", icon: "box", // English tab label (translated through the module's dictionary), dom.js icon
//     dict: DE,                        // the module's German dictionary
//     alerts(app) → [{ title, detail, level, onClick }],   // optional: what the Alerts button in the header lists (shared/alerts.js); no counts on tabs
//     mount(app, root, route) → { destroy(), route?(route) }   // route = the part after #/<id>/ ("" for the list)
//   }
// Shared helpers for modules live in the frame: app.repo (kit + sync), app.go(path), app.catName(id), ui/*.
import { addDict } from "./i18n.js";
import equipment from "./modules/equipment/module.js";
import checklists from "./modules/checklists/module.js";
import knowledge from "./modules/knowledge/module.js";

export const MODULES = [equipment, checklists, knowledge];
for (const m of MODULES) addDict(m.dict);
export const moduleById = (id) => MODULES.find((m) => m.id === id) || null;
