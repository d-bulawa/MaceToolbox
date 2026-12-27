// The categories of the collection: what a child sees in the picture, not LEGO's theme names. A set gets its category
// from the words in its name and theme (English and German); grown-ups can change it on the set's page.
// The first match wins, so the order matters (a police boat belongs to the police, not to the ships).
export const CATS = [
  { id: "police", label: "Police", color: 3, words: /polic|prison|jail|crook|polizei|gef[aä]ngnis|ganove|bank/ },
  { id: "fire", label: "Fire", color: 1, words: /\bfire|feuer/ },
  { id: "space", label: "Space", color: 4, words: /space|rocket|lunar|moon|\bmars|galax|star wars|astronaut|raumfahrt|rakete|mond|weltraum|weltall/ },
  { id: "planes", label: "Planes", color: 7, words: /plane|airport|helicopter|\bjet\b|flugzeug|hubschrauber|flughafen/ },
  { id: "trains", label: "Trains", color: 5, words: /train(?!ing|er)|railway|tram|zug\b|eisenbahn|bahnhof/ },
  { id: "ships", label: "Ships", color: 2, words: /ship\b|boat|submarine|\bferry|yacht|pirate|schiff|boot\b|f[aä]hre|pirat/ },
  { id: "animals", label: "Animals", color: 6, words: /animal|\bdog|\bcat\b|horse|dino|jurassic|\bzoo|farm|jungle|\btier|hund|katze|pferd|bauernhof|dschungel/ },
  { id: "heroes", label: "Heroes", color: 4, words: /ninja|marvel|batman|spider|super hero|avengers|minecraft|mario|sonic|harry potter|castle|knight|dragon|ritter|burg\b|drache/ },
  { id: "cars", label: "Cars", color: 1, words: /\bcar\b|cars\b|truck|race|racing|speed champions|tractor|excavator|digger|\bbus\b|motorcycle|vehicle|technic|auto|laster|bagger|traktor|motorrad|kran/ },
  { id: "houses", label: "Houses", color: 6, words: /house|home|shop|school|hospital|city center|modular|caf[eé]|friends|haus|laden|schule|krankenhaus|stadt/ },
  { id: "other", label: "More", color: 3, words: null },
];
export const catOf = (id) => CATS.find((c) => c.id === id) || CATS[CATS.length - 1];
export function categoryOf(s) {
  const t = `${s.name || ""} ${s.nameDe || ""} ${s.theme || ""}`.toLowerCase();
  return CATS.find((c) => c.words?.test(t))?.id || "other";
}
