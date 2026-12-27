// The LEGO sources of family-api (lego.mjs), with a fake internet.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { parseCsv, buildCatalog, searchCatalog, compactCatalog, titlesOf, parseSetPage, parseSearchPage, legoSources } from "../../../family-api/lego.mjs";
import { catalogSearch } from "../js/model/catalog.js";

const THEMES = "id,name,parent_id\n52,City,\n61,Police,52\n";
const SETS = `set_num,name,year,theme_id,num_parts,img_url\n60419-1,Police Prison Island,2024,61,980,https://cdn.rebrickable.com/media/sets/60419-1.jpg\n60316-1,"Station, ""big""",2022,61,668,\nK60-1,Bundle,2020,52,5,\n`
  + Array.from({ length: 120 }, (_, i) => `${7000 + i}-1,Set ${i},2000,52,10,`).join("\n");
const next = (query, answer) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: { ROOT_QUERY: { customerService: { title: "x", [query]: answer } } } } } })}</script></html>`;
const BOX = "https://imageresizer.prod.dbix.i.lego.com/legocdn/live/cdn/cs/catalog/assets/blt1/1/60419_Box1_v29.png";
const booklet = (n, id, extra = false) => ({ isAdditionalInfoBooklet: extra, sequence: { total: "2", element: String(n) }, pdf: { pdfUrl: `https://assets.prod.dbix.i.lego.com/pdf/60419/${id}.pdf` } });
const PAGE = next('getBuildingInstructionsForSet({"setNumber":"60419"})', { status: "ok", data: { name: "Polizeistation auf der Gefängnisinsel", setNumber: "60419", year: "2024", ageRating: "7+", setImage: { src: BOX }, setPieceCount: "980",
  buildingInstructions: [booklet(2, 6492958), booklet(1, 6492957), booklet(3, 6000000, true)] } });
const hit = (setNumber, name, year = "2024") => ({ name, year, setNumber, images: [{ src: BOX }] });
const FOUND = next('buildingInstructionsSearchData({"pageNumber":1,"searchTerm":"polizei"})', { status: "ok", meta: { limit: 20, total: 2, page: 1 }, data: [hit("60419", "Polizeistation auf der Gefängnisinsel"), hit("60999", "Überfall auf den Polizeizug", "2027")] });

test("CSV with quotes", () => assert.deepEqual(parseCsv('a,"b, ""c"""\r\nd,"e\nf"'), [["a", 'b, "c"'], ["d", "e\nf"]]));
test("catalog and search", () => {
  const c = buildCatalog(SETS, THEMES);
  assert.equal(c[0].theme, "City · Police"); assert.ok(!c.some((s) => s.name === "Bundle"));
  assert.equal(searchCatalog(c, "60419")[0].id, "60419"); assert.deepEqual(searchCatalog(c, "police big").map((s) => s.id), ["60316"]); assert.equal(searchCatalog(c, "").length, 0);
});
test("the compact list is searched by German title, number, theme and category", () => {
  const titles = new Map(parseSearchPage(FOUND).sets.map((s) => [s.id, s]));
  titles.get("60419").books = ["6492957", "6492958"];
  const compact = JSON.parse(JSON.stringify(compactCatalog(buildCatalog(SETS, THEMES), titles)));
  assert.deepEqual([...titlesOf(compact)].map(([id, t]) => [id, t.nameDe, t.img]).sort(), [...titles].map(([id, t]) => [id, t.nameDe, t.img]).sort());
  const find = catalogSearch(compact), ids = (q) => find(q).map((s) => s.id);
  assert.equal(ids("60419")[0], "60419"); assert.deepEqual(ids("604"), ["60419"]);
  assert.deepEqual(ids("gefängnis"), ["60419"]); assert.deepEqual(ids("gefangnis"), ["60419"]); assert.deepEqual(ids("überfall"), ["60999"]);
  assert.deepEqual(ids("prison"), [], "the English title is not searched where a German one exists"); assert.deepEqual(ids("station big"), ["60316"]);
  assert.equal(find("60419")[0].img, BOX); assert.deepEqual(find("60419")[0].books, ["6492957", "6492958"]); assert.deepEqual(titlesOf(compact).get("60419").books, ["6492957", "6492958"]); assert.deepEqual(ids(" "), []); assert.deepEqual(ids("xyz"), []);
});
test("LEGO's page of a set", () => {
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
    if (u.href.includes("search-results")) return new Response(u.href.includes("polizei") ? FOUND : "<html>");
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
  const hits = (await (await get("/api/lego/search?q=polizei")).json()).sets;
  assert.deepEqual(hits.map((s) => [s.id, s.nameDe, s.pieces]), [["60419", "Polizeistation auf der Gefängnisinsel", 980], ["60999", "Überfall auf den Polizeizug", 0]]);
  assert.deepEqual((await (await get("/api/lego/search?q=big")).json()).sets.map((s) => s.id), ["60316"], "LEGO's page is broken: the list answers");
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
