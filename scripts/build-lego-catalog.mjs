// Set-Liste für Mace Lego auf GitHub Pages, läuft nur im Pages-Workflow; im Repo liegt die Datei nicht:
//   - alle Sets aus den freien Listen von Rebrickable (rebrickable.com/downloads, Nutzung für alle Zwecke erlaubt)
//   - deutsche Titel und Schachtelbilder aus LEGOs eigener Anleitungssuche (etwa 340 Seiten, laut robots.txt erlaubt).
//     Nur mit --titles (einmal pro Woche) oder wenn noch keine da sind; sonst aus der zuletzt veröffentlichten Datei.
//   - Nummern der Anleitungshefte (für die Titelbilder) von den Set-Seiten, neueste zuerst, höchstens 8 Minuten je Lauf mit --titles, 12 mit --books (nur Hefte, von Hand gestartet), sonst 1;
//     der nächste Lauf macht weiter, jede Set-Seite wird nur einmal gelesen (neue Sets ohne Hefte noch einmal)
//   node scripts/build-lego-catalog.mjs <ziel.json> <Adresse der zuletzt veröffentlichten Datei> [--titles|--books]
import fs from "node:fs/promises";
import zlib from "node:zlib";
import { buildCatalog, compactCatalog, titlesOf, parseSearchPage, parseSetPage, searchUrl } from "../family-api/lego.mjs";

const [target, previous, flag] = process.argv.slice(2);
const agent = { "User-Agent": "Mozilla/5.0 (compatible; MaceLego/1.0)", "Accept-Language": "de" };
const get = async (url) => { const r = await fetch(url, { headers: agent, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const csv = async (name) => zlib.gunzipSync(await get(`https://cdn.rebrickable.com/media/downloads/${name}.csv.gz`)).toString("utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Alle Sets der deutschen Anleitungssuche ("LEGO" findet fast jedes), Seite für Seite, höchstens drei zugleich. */
async function germanTitles(query = "LEGO") {
  const page = async (n) => {
    for (let i = 1; ; i++) {
      try { const r = parseSearchPage((await get(searchUrl(query, n))).toString("utf8")); if (!r) throw new Error("Seite sieht anders aus"); return r; }
      catch (err) { if (i >= 3) throw err; await wait(3000 * i); }
    }
  };
  const first = await page(1), pages = Math.min(600, Math.ceil(first.total / 20)), found = new Map(first.sets.map((s) => [s.id, s]));
  let next = 2, missed = 0;
  await Promise.all([1, 2, 3].map(async () => {
    while (next <= pages && missed < 10) {
      try { for (const s of (await page(next++)).sets) found.set(s.id, s); } catch (err) { missed++; console.log(`Seite fehlt: ${err.message}`); }
      await wait(300);
    }
  }));
  console.log(`Deutsche Titel „${query}“: ${found.size} von ${first.total}, ${missed} Seiten fehlen`);
  return found;
}

/** Heftnummern der Sets, die noch keine haben; bricht ab, wenn LEGO wiederholt nicht antwortet. */
async function booklets(titles) {
  const newest = (list) => list.sort(([a, x], [b, y]) => y.year - x.year || Number(b) - Number(a));
  // zuerst nie gelesene, dann neue Sets, zu denen LEGO noch keine Hefte hatte (angekündigte Sets bekommen sie später)
  const recent = new Date().getFullYear() - 1;
  const todo = [...newest([...titles].filter(([, t]) => !t.books)), ...newest([...titles].filter(([, t]) => t.books && !t.books.length && t.year >= recent))], total = todo.length;
  const end = Date.now() + ({ "--titles": 8, "--books": 12 }[flag] || 1) * 60_000;   // ein normaler Deploy wartet nicht lange
  let done = 0, missed = 0;
  await Promise.all([1, 2, 3].map(async () => {
    while (todo.length && missed < 10 && Date.now() < end) {
      const [id, t] = todo.shift();
      try {
        const page = parseSetPage((await get(`https://www.lego.com/de-de/service/building-instructions/${id}`)).toString("utf8"), id);
        if (page.name) { t.books = page.books; done++; }
      } catch (err) { missed++; console.log(`Hefte fehlen: ${err.message}`); }
      await wait(200);
    }
  }));
  console.log(`Hefte: ${done} Sets gelesen, ${total - done} offen`);
}

let old = null;
try { old = JSON.parse((await get(previous)).toString("utf8")); } catch (err) { console.log(`Keine alte Liste: ${err.message}`); }
let titles = titlesOf(old);
if (flag === "--titles" || titles.size < 3000) {
  try { 
    // LEGO wiederholt in langen Listen Sets und lässt andere aus: Themen einzeln nachholen
    for (const q of ["LEGO", "City", "Friends", "Star Wars", "Technic", "NINJAGO", "DUPLO", "Creator", "Disney", "Marvel", "Harry Potter"]) {
      const before = titles.size;
      for (const [id, s] of await germanTitles(q)) titles.set(id, { ...titles.get(id), ...s });
      console.log(`  neu: ${titles.size - before}`);
    }
  }
  catch (err) { console.log(`::warning::Deutsche Titel nicht lesbar (${err.message}), nehme die letzten (${titles.size})`); }
}

// auch ein normaler Deploy liest ein paar Hefte weiter: ein neuer Push bricht einen laufenden ab
await booklets(titles);

let out;
try {
  const list = buildCatalog(await csv("sets"), await csv("themes"));
  if (list.length < 5000) throw new Error(`nur ${list.length} Sets`);
  out = JSON.stringify(compactCatalog(list, titles));
  console.log(`Set-Liste: ${list.length} Sets, ${Math.round(out.length / 1024)} KB, ${titles.size} mit deutschem Titel`);
} catch (err) {
  console.log(`::warning::Rebrickable nicht lesbar (${err.message}), nehme die letzte veröffentlichte Liste`);
  if (!old?.sets?.length) throw new Error("auch die letzte Liste fehlt");
  out = JSON.stringify(old);
}
await fs.writeFile(target, out);
