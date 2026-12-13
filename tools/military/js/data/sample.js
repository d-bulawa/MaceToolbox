// Invented sample kit for ?mock=1 and the public Pages demo. Harmless, made-up items and places; no person,
// unit, address or real exercise. Templates come from data/defaults.json, checklists are made from them.
import { normalizeKit, normalizeTemplate } from "../model/kit.js";
import { fromTemplate, setCheck } from "../model/checklist.js";

const day = (now, n) => new Date(now + n * 864e5).toISOString().slice(0, 10);

export function sampleKit(now = Date.now(), defaults = {}) {
  const P = (id, name, kind, parentId = "", storageRef = null) => [id, { id, name, kind, parentId, storageRef }];
  const places = Object.fromEntries([
    P("pl_keller", "Keller", "room", "", { kind: "home-pin", id: "st-demo-1", name: "Kellerregal" }),
    P("pl_schrank", "Kleiderschrank Dienst", "cabinet", "", { kind: "home-pin", id: "st-demo-2", name: "Kleiderschrank" }),
    P("pl_kiste1", "Kiste 1", "box", "pl_keller"),
    P("pl_kiste3", "Kiste 3", "box", "pl_keller"),
    P("pl_ruck", "Rucksack groß", "backpack", "pl_keller"),
    P("pl_abc", "ABC-Tasche", "bag", "pl_kiste3"),
  ]);
  let n = 0;
  const I = (name, category, qty, origin, placeId, weight, extra = {}) => { const id = `i_demo${++n}`; return [id, { id, name, category, qty, origin, placeId, weight, condition: "good", deadlines: [], notes: "", photo: "", tags: [], banKey: origin === "issued" ? `name:${name.toLowerCase()}|` : "", ...extra }]; };
  const items = Object.fromEntries([
    I("Feldanzug", "clothing", 2, "issued", "pl_schrank", 1300),
    I("Kampfstiefel", "footwear", 1, "issued", "pl_schrank", 1800),
    I("Gefechtshelm", "headgear", 1, "issued", "pl_kiste1", 1400),
    I("Barett", "headgear", 1, "issued", "pl_schrank", 80),
    I("Dienstanzug", "clothing", 1, "issued", "pl_schrank", 1500),
    I("Schlafsack", "sleep", 1, "issued", "pl_ruck", 1900),
    I("Isomatte", "sleep", 1, "private", "pl_ruck", 400),
    I("Poncho", "clothing", 1, "issued", "pl_ruck", 700),
    I("Feldflasche", "food", 1, "issued", "pl_ruck", 250),
    I("Essbesteck", "food", 1, "issued", "pl_kiste1", 120),
    I("Stirnlampe", "light", 1, "private", "pl_ruck", 90, { notes: "Rotlicht-Aufsatz liegt in der Deckeltasche." }),
    I("Batterien AAA", "light", 4, "private", "pl_kiste1", 12, { deadlines: [{ id: "d1", label: "Haltbarkeit", due: day(now, 21) }] }),
    I("ABC-Schutzmaske", "cbrn", 1, "issued", "pl_abc", 600),
    I("Maskenfilter", "cbrn", 1, "issued", "pl_abc", 250, { deadlines: [{ id: "d1", label: "Filter tauschen", due: day(now, -40) }] }),
    I("Maskentasche", "cbrn", 1, "issued", "pl_abc", 300),
    I("Gehörschutz", "protection", 1, "private", "pl_kiste1", 250),
    I("Schutzbrille", "protection", 1, "private", "pl_kiste1", 60),
    I("Handschuhe", "clothing", 1, "private", "pl_kiste1", 150),
    I("Erste-Hilfe-Päckchen", "medical", 1, "issued", "pl_ruck", 100, { deadlines: [{ id: "d1", label: "Verfallsdatum", due: day(now, 400) }] }),
    I("Kompass", "navigation", 1, "private", "pl_kiste3", 80),
    I("Socken", "clothing", 5, "private", "pl_schrank", 60),
    I("Taschenmesser", "tools", 1, "private", "pl_kiste3", 110),
    I("Knieschützer", "protection", 1, "private", "pl_kiste3", 300, { condition: "defective", notes: "Klettverschluss gerissen." }),
  ]);
  const kit = normalizeKit({ schema: 1, items, places, templates: {}, checklists: {}, files: {} });
  for (const t of defaults.templates || []) kit.templates[t.id] = normalizeTemplate(t);
  const biwak = kit.templates["tpl-biwak"], schiessen = kit.templates["tpl-schulschiessen"];
  if (biwak) {
    let past = { ...fromTemplate(kit, biwak, { title: "Biwak Herbst", date: day(now, -60) }), id: "c_demo1" };
    for (const p of past.positions) if (!["p3", "p10", "p14"].includes(p.id)) past = setCheck(past, p.id, true, now - 60 * 864e5);
    let next = { ...fromTemplate(kit, biwak, { title: "Biwak Übungsplatz", date: day(now, 18) }), id: "c_demo2" };
    for (const id of ["p1", "p2", "p6"]) next = setCheck(next, id, true, now - 864e5);
    kit.checklists.c_demo1 = past;
    kit.checklists.c_demo2 = next;
  }
  if (schiessen) kit.checklists.c_demo3 = { ...fromTemplate(kit, schiessen, { title: "Schulschießen", date: day(now, 40) }), id: "c_demo3" };
  return normalizeKit(kit);
}
