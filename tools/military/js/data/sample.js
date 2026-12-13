// Sample kit for ?mock=1 and the public Pages demo: the issued items are the standard set of a real BAN (ban-set.js,
// item list only), places, private items and checklists are invented; no person, unit, address or real exercise.
// Templates come from data/defaults.json, checklists are made from them.
import { normalizeKit, normalizeTemplate } from "../model/kit.js";
import { fromTemplate, setCheck } from "../model/checklist.js";
import { guessCategory } from "../model/ban.js";
import { BAN_SET } from "./ban-set.js";
import { SAMPLE_DOCS } from "./sample-docs.js";
import { sections } from "../search/text.js";

// rough weights in grams for the demo (invented, by Bezeichnung)
const WEIGHT = {
  "Feldjacke, 5fb-TD": 900, "Feldhose, 5fb-TD": 600, "Feldbluse, 5fb-TD": 450, "Überjacke, Nässeschutz tarndru": 700, "Überhose, Nässeschutz, tarnd": 500,
  "Unterziehjacke, Kälteschutz": 650, "Kampfschuhe schwer, Männer, MEINDL": 1900, "Kampfschuhe schwer, Männer, HAIX": 1900, "Kampfschuhe, leicht, Männer, HAIX": 1300,
  "Gefechtshelm SK": 1400, "Barett Heer, korallenrot": 80, "Schlafsack Allgemein II, komplett": 2100, "Schlafsacküberzug mit Zwangsöffnung": 600,
  "Zeltbahn mit Zubehör, komplett": 1500, "Rucksack 110 Ltr SNIGEL": 2600, "Daypack z. Rucksack 110 Ltr SNIGEL": 700, "Mehrzweckunterlage pers. Ausrüstung": 450,
  "Feldflasche m. Trinkbecher": 400, "Essgeschirr (Kochgeschirr)": 500, "Essbesteck, Feld": 120, "Taschenklappkocher, Trockenbrennstoff": 250,
  "Klappspaten ohne Tragetasche": 1100, "Taschenmesser Einhandöffnung": 110, "Kampfhandschuh, Paar": 150, "Waschzeugbeutel schwarz": 150,
  "Funktionssocken, schwer, lang": 90, "Funktionssocken, leicht, lang": 70, "Hüftgurt Trageausrüstung": 400, "Schultergurt Trageausrüstung": 350,
  "Mehrzwecktasche Trageausrüstung": 200, "Feldflaschentasche Trageausrüstung": 150, "Klappspatentasche Trageausrüstung": 150,
};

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
  const I = (name, category, qty, origin, placeId, weight, extra = {}) => { const id = `i_demo${++n}`; return [id, { id, name, category, qty, origin, placeId, weight, condition: "good", deadlines: [], notes: "", photo: "", tags: [], banKey: "", ...extra }]; };
  // issued: the standard set from the BAN (category from the hints like the import does), stored where it fits
  const hints = defaults.categoryHints || {};
  const PLACE = { clothing: "pl_schrank", headgear: "pl_schrank", footwear: "pl_schrank", sleep: "pl_ruck", carry: "pl_ruck", food: "pl_kiste1", hygiene: "pl_kiste1", tools: "pl_kiste3" };
  const issued = BAN_SET.map(([no, name, size, qty]) => {
    const category = guessCategory(name, hints);
    const placeId = /gefechtshelm|fixation/i.test(name) ? "pl_kiste1" : PLACE[category] || "pl_kiste1";
    return I(size ? `${name} (${size})` : name, category, qty, "issued", placeId, WEIGHT[name] || 0, { banKey: `nsn:${no.toLowerCase()}`, notes: `ASD-Nr. ${no}` });
  });
  const items = Object.fromEntries([
    ...issued,
    // issued by the unit, not on the BAN
    I("ABC-Schutzmaske", "cbrn", 1, "issued", "pl_abc", 600, { notes: "Ausgabe durch die Einheit, nicht auf der BAN." }),
    I("Maskenfilter", "cbrn", 1, "issued", "pl_abc", 250, { deadlines: [{ id: "d1", label: "Filter tauschen", due: day(now, -40) }] }),
    I("Maskentasche", "cbrn", 1, "issued", "pl_abc", 300),
    I("Erste-Hilfe-Päckchen", "medical", 1, "issued", "pl_ruck", 100, { deadlines: [{ id: "d1", label: "Verfallsdatum", due: day(now, 400) }] }),
    // private
    I("Isomatte", "sleep", 1, "private", "pl_ruck", 400),
    I("Poncho", "clothing", 1, "private", "pl_ruck", 700),
    I("Stirnlampe", "light", 1, "private", "pl_ruck", 90, { notes: "Rotlicht-Aufsatz liegt in der Deckeltasche." }),
    I("Batterien AAA", "light", 4, "private", "pl_kiste1", 12, { deadlines: [{ id: "d1", label: "Haltbarkeit", due: day(now, 21) }] }),
    I("Gehörschutz", "protection", 1, "private", "pl_kiste1", 250),
    I("Schutzbrille", "protection", 1, "private", "pl_kiste1", 60),
    I("Kompass", "navigation", 1, "private", "pl_kiste3", 80),
    I("Knieschützer", "protection", 1, "private", "pl_kiste3", 300, { condition: "defective", notes: "Klettverschluss gerissen." }),
  ]);
  const docs = Object.fromEntries(SAMPLE_DOCS.map(({ pages, ...d }, i) => [d.id, { ...d, fileId: "", textId: `msample-${i + 1}`, size: pages.join("").length,
    pages: pages.length, sections: sections(pages).length, emptyPages: 0, noClassified: true, markings: [], addedAt: now - (30 - i) * 864e5 }]));
  const kit = normalizeKit({ schema: 1, items, places, templates: {}, checklists: {}, docs, files: {} });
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

/** The texts of the sample documents by text id (what the mock server holds as files). */
export function sampleTexts() {
  return Object.fromEntries(SAMPLE_DOCS.map((d, i) => [`msample-${i + 1}`, { v: 1, pages: d.pages }]));
}
