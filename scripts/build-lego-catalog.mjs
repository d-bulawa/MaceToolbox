// Set-Liste für Mace Lego auf GitHub Pages: holt die freien Listen von Rebrickable (rebrickable.com/downloads,
// Nutzung für alle Zwecke erlaubt) und schreibt sie klein als JSON. Läuft nur im Pages-Workflow; im Repo liegt die
// Datei nicht. Im Heimnetz liefert lego-api dieselbe Liste (/api/lego/catalog).
//   node scripts/build-lego-catalog.mjs <ziel.json> [Adresse der zuletzt veröffentlichten Datei als Ersatz]
import fs from "node:fs/promises";
import zlib from "node:zlib";
import { buildCatalog, compactCatalog } from "../family-api/lego.mjs";

const [target, previous] = process.argv.slice(2);
const agent = { "User-Agent": "MaceLego/1.0 (home project)" };
const get = async (url) => { const r = await fetch(url, { headers: agent, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const csv = async (name) => zlib.gunzipSync(await get(`https://cdn.rebrickable.com/media/downloads/${name}.csv.gz`)).toString("utf8");

let out;
try {
  const list = buildCatalog(await csv("sets"), await csv("themes"));
  if (list.length < 5000) throw new Error(`nur ${list.length} Sets`);
  out = JSON.stringify(compactCatalog(list));
  console.log(`Set-Liste: ${list.length} Sets, ${Math.round(out.length / 1024)} KB, neuestes ${list[0].id} (${list[0].year})`);
} catch (err) {
  console.log(`::warning::Rebrickable nicht lesbar (${err.message}), nehme die letzte veröffentlichte Liste`);
  out = (await get(previous)).toString("utf8");
  if (!JSON.parse(out).sets?.length) throw new Error("auch die letzte Liste fehlt");
}
await fs.writeFile(target, out);
