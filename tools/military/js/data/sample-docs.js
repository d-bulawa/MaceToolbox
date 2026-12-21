// Sample documents of the knowledge base for ?mock=1 and the Pages demo: short notes written for the demo, in
// German and English, general knowledge only (no regulation text, nothing classified, no person or unit).
// Each document: kit entry fields plus its pages of text.
export const SAMPLE_DOCS = [
  {
    id: "d_demo1", title: "Merkblatt Biwak (Beispiel)", kind: "md", name: "merkblatt-biwak.md", lang: "de", category: "Merkblätter", tags: ["biwak", "ausrüstung"],
    pages: [
      "Merkblatt Biwak (Beispiel). Dieses Merkblatt ist ein erfundenes Beispiel für die Demo. Vor dem Biwak die Ausrüstung nach der Checkliste packen und den Rucksack einmal probeweise tragen. Schwere Teile wie Wasser und Kocher gehören nah an den Rücken, leichte Teile wie Schlafsack und Wechselwäsche nach unten.",
      "Schlafplatz. Den Platz für das Biwak im Hellen aussuchen: eben, windgeschützt, nicht in einer Senke, in der sich kalte Luft und Wasser sammeln. Die Zeltbahn wird mit Heringen und Schnur gespannt; die offene Seite zeigt vom Wind weg. Die Mehrzweckunterlage isoliert gegen die Bodenkälte, der Schlafsack bleibt bis zum Schlafen im Packsack und damit trocken.",
      "Nässe und Kälte. Nasse Kleidung vor dem Schlafen wechseln, trockene Socken nur zum Schlafen tragen. Der Nässeschutz wird früh angezogen, nicht erst, wenn die Feldbluse schon durchnässt ist. Bei Kälte eine warme Mahlzeit vor dem Schlafen essen und genug trinken; die Feldflasche nachts in den Schlafsack nehmen, damit das Wasser nicht gefriert.",
      "Licht und Tarnung. Nachts nur Rotlicht benutzen und die Stirnlampe nicht in Richtung anderer Soldaten halten. Glänzende Teile abdecken, Abfälle wieder mitnehmen. Beim Abbau den Platz so verlassen, wie er vorgefunden wurde.",
    ],
  },
  {
    id: "d_demo2", title: "Field Notes: Land Navigation (Sample)", kind: "md", name: "land-navigation-notes.md", lang: "en", category: "Field Notes", tags: ["navigation"],
    pages: [
      "Field Notes: Land Navigation (Sample). These notes are an invented example for the demo. Before moving, orient the map to the ground: hold the compass flat on the map and turn both until the north arrow and the grid north line agree. Pick a handrail such as a road or a stream and a catching feature that tells you when you have gone too far.",
      "Pace count. Each soldier measures their own pace count over a known distance of 100 metres, once on a road and once in rough terrain. Carry a pace counter or tie knots in a cord. At night and on slopes the count rises, so check it against terrain features as often as possible.",
      "Night navigation. Set the azimuth on the compass in daylight. Use the luminous marks of the compass and red light only. Move from one clearly visible point to the next and keep the group together. When lost, stop, mark the position, and work back to the last known point instead of guessing.",
    ],
  },
  {
    id: "d_demo3", title: "Erste Hilfe im Feld (Beispiel)", kind: "md", name: "erste-hilfe-feld.md", lang: "de", category: "Merkblätter", tags: ["sanität"],
    pages: [
      "Erste Hilfe im Feld (Beispiel). Erfundene Kurznotizen für die Demo, kein Ersatz für eine Ausbildung. Zuerst die eigene Sicherheit, dann die Lage erfassen und Hilfe anfordern. Das Erste-Hilfe-Päckchen gehört immer an dieselbe Stelle der Ausrüstung, damit es auch ein Kamerad findet.",
      "Unterkühlung. Anzeichen sind Zittern, Müdigkeit und Verwirrtheit. Betroffene vor Wind und Nässe schützen, nasse Kleidung gegen trockene tauschen, in den Schlafsack legen und warme, gesüßte Getränke geben, solange sie bei Bewusstsein sind. Nicht abrupt bewegen.",
    ],
  },
];
