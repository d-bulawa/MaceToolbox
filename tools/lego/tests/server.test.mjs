// The LEGO sources of family-api (lego.mjs), with a fake internet.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { parseCsv, buildCatalog, searchCatalog, compactCatalog, parseSetPage, legoSources } from "../../../family-api/lego.mjs";
import { catalogSearch } from "../js/model/catalog.js";

const THEMES = "id,name,parent_id\n52,City,\n61,Police,52\n";
const SETS = `set_num,name,year,theme_id,num_parts,img_url\n60419-1,Police Prison Island,2024,61,980,https://cdn.rebrickable.com/media/sets/60419-1.jpg\n60316-1,"Station, ""big""",2022,61,668,\nK60-1,Bundle,2020,52,5,\n`
  + Array.from({ length: 120 }, (_, i) => `${7000 + i}-1,Set ${i},2000,52,10,`).join("\n");
const PAGE = `<h1>Polizeistation auf der Gef&#228;ngnisinsel</h1><p>980 Teile</p><p>7+</p><script>{"a":"https:\\u002F\\u002Fassets.prod.dbix.i.lego.com\\u002Fpdf\\u002F60419\\u002F6492957.pdf","b":"https://assets.prod.dbix.i.lego.com/pdf/60419/6492958.pdf"}</script>`;

test("CSV with quotes", () => assert.deepEqual(parseCsv('a,"b, ""c"""\r\nd,"e\nf"'), [["a", 'b, "c"'], ["d", "e\nf"]]));
test("catalog and search", () => {
  const c = buildCatalog(SETS, THEMES);
  assert.equal(c[0].theme, "City · Police"); assert.ok(!c.some((s) => s.name === "Bundle"));
  assert.equal(searchCatalog(c, "60419")[0].id, "60419"); assert.deepEqual(searchCatalog(c, "police big").map((s) => s.id), ["60316"]); assert.equal(searchCatalog(c, "").length, 0);
});
test("the compact list is searched on the device: number, name, theme and German category", () => {
  const find = catalogSearch(JSON.parse(JSON.stringify(compactCatalog(buildCatalog(SETS, THEMES)))));
  const ids = (q) => find(q).map((s) => s.id);
  assert.equal(ids("60419")[0], "60419"); assert.deepEqual(ids("604"), ["60419"]); assert.deepEqual(ids("prison"), ["60419"]);
  assert.deepEqual(ids("polizei").sort(), ["60316", "60419"]); assert.deepEqual(ids("polizei big"), ["60316"]);
  assert.equal(find("60419")[0].img, "https://cdn.rebrickable.com/media/sets/60419-1.jpg"); assert.deepEqual(ids(" "), []); assert.deepEqual(ids("xyz"), []);
});
test("LEGO's page, addresses in markup or embedded JSON", () => {
  const p = parseSetPage(PAGE, "60419");
  assert.deepEqual(p.books, ["6492957", "6492958"]); assert.equal(p.pieces, 980); assert.equal(p.age, 7); assert.equal(p.name, "Polizeistation auf der Gefängnisinsel");
});

test("routes: cached booklet with Range, only allowed hosts", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lego-"));
  const pdf = Buffer.from(`%PDF-1.4 ${"x".repeat(100)}`), asked = [];
  let page = () => new Response(PAGE);
  const fetchImpl = async (u) => {
    asked.push(u.href);
    if (u.href.includes("/sets.csv.gz")) return new Response(zlib.gzipSync(SETS));
    if (u.href.includes("/themes.csv.gz")) return new Response(zlib.gzipSync(THEMES));
    if (u.href.includes("building-instructions")) return page();
    if (u.href.endsWith("6492957.pdf")) return new Response(pdf);
    if (u.href.endsWith("6492958.pdf")) return new Response(null, { status: 302, headers: { location: "https://evil.example/x.pdf" } });
    return new Response("<html>", { status: 200 });
  };
  class HttpError extends Error { constructor(status, m) { super(m); this.status = status; } }
  const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  const sniff = (b) => (b.subarray(0, 5).toString() === "%PDF-" ? "application/pdf" : "");
  const handle = legoSources({ dir, HttpError, send, sniff, fetchImpl });
  const srv = http.createServer(async (req, res) => { try { if (!await handle(req, res, new URL(req.url, "http://x"))) send(res, 404, {}); } catch (e) { send(res, e.status || 500, { error: e.message }); } }).listen(0);
  t.after(async () => { srv.close(); await fs.rm(dir, { recursive: true }); });
  await new Promise((r) => srv.once("listening", r));
  const get = (p, headers) => fetch(`http://127.0.0.1:${srv.address().port}${p}`, { headers });

  assert.equal((await (await get("/api/lego/search?q=60419")).json()).sets[0].name, "Police Prison Island");
  assert.equal((await (await get("/api/lego/catalog")).json()).sets.length, 122);
  const set = await (await get("/api/lego/sets/60419")).json();
  assert.equal(set.name, "Police Prison Island"); assert.equal(set.books.length, 2);
  const part = await get("/api/lego/pdf/60419/6492957", { Range: "bytes=0-4" });
  assert.equal(part.status, 206); assert.equal(await part.text(), "%PDF-"); assert.equal(part.headers.get("content-range"), `bytes 0-4/${pdf.length}`);
  const n = asked.length;
  assert.equal((await (await get("/api/lego/pdf/60419/6492957")).arrayBuffer()).byteLength, pdf.length);
  assert.equal(asked.length, n, "the second time nothing is fetched");
  assert.equal((await get("/api/lego/pdf/60419/6492957", { Range: "bytes=9999-" })).status, 416);
  assert.equal((await get("/api/lego/pdf/60419/6492958")).status, 502);
  assert.ok(!asked.some((u) => u.includes("evil")));
  assert.equal((await get("/api/lego/pdf/..%2f/1")).status, 404);
  page = () => new Response(null, { status: 404 });
  assert.equal((await get("/api/lego/sets/99999")).status, 404);
});
