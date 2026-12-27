// LEGO sources of Mace Lego (server.mjs with MACE_COLLECTION=lego). The browser cannot read them itself (no CORS),
// and once fetched everything stays in the data folder, so building works without the internet afterwards.
//
//   GET /api/lego/search?q=        sets by number or words: [{ id, name, nameDe, year, pieces, theme }]
//                                  from LEGO's own German instructions search; beginnings of numbers, and all of it while LEGO is away,
//                                  from Rebrickable's free set list (sets.csv.gz, themes.csv.gz; refreshed weekly)
//   GET /api/lego/sets/:num        one set with its booklets: { id, name, nameDe, year, pieces, age, theme, img, books: [pdf ids] }
//                                  from LEGO's public building instructions page (cached for 30 days)
//   GET /api/lego/image/:num       box picture
//   GET /api/lego/cover/:num/:id   cover of a booklet
//   GET /api/lego/pdf/:num/:id     the official booklet (Range supported, so pdf.js loads page by page)
//
// Only fixed hosts are contacted (lego.com and rebrickable.com over https, checked again on every redirect);
// numbers from the request are digits only, so nothing else can be fetched through this server.
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const HOSTS = [/^([a-z0-9-]+\.)*lego\.com$/, /^([a-z0-9-]+\.)*rebrickable\.com$/];
const DAY = 864e5;
const CATALOG_AGE = 7 * DAY, SET_AGE = 30 * DAY;
const MAX_PDF = 250 * 1024 * 1024, MAX_IMAGE = 15 * 1024 * 1024, MAX_TEXT = 40 * 1024 * 1024;

// ── parsing (pure, unit tested) ──

/** CSV rows (quoted fields, "" inside quotes, line breaks inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

/** Rebrickable's two lists → [{ id, name, year, pieces, theme, img }], newest first. Only "-1" sets with a plain number. */
export function buildCatalog(setsCsv, themesCsv) {
  const table = (csv) => { const [head = [], ...rows] = parseCsv(csv); return rows.filter((r) => r.length >= head.length).map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), r[i]]))); };
  const themes = new Map(table(themesCsv).map((t) => [t.id, t]));
  const root = (id) => { let t = themes.get(id); for (let n = 0; t?.parent_id && themes.has(t.parent_id) && n < 9; n++) t = themes.get(t.parent_id); return t?.name || ""; };
  const names = (id) => { const t = themes.get(id), r = root(id); return t && t.name !== r ? `${r} · ${t.name}` : r; };
  const out = [];
  for (const s of table(setsCsv)) {
    const m = /^(\d{3,7})-1$/.exec(s.set_num || "");
    if (m && Number(s.num_parts) > 0) out.push({ id: m[1], name: s.name, year: Number(s.year) || 0, pieces: Number(s.num_parts) || 0, theme: names(s.theme_id), img: /^https:\/\/cdn\.rebrickable\.com\//.test(s.img_url || "") ? s.img_url : "" });
  }
  return out.sort((a, b) => b.year - a.year || Number(b.id) - Number(a.id));
}

/** The list in a small form: { date, themes: [names], sets: [[id, name, year, pieces, theme index, picture, German title, LEGO's picture, [booklet ids]]] }.
 *  titles: Map id → { nameDe, year, img, books (once read) } from LEGO; sets only LEGO knows are added. */
export function compactCatalog(list, titles = new Map()) {
  const all = [...list, ...[...titles].filter(([id]) => !list.some((s) => s.id === id)).map(([id, t]) => ({ id, name: t.nameDe, year: t.year, pieces: 0, theme: "", img: "" }))]
    .sort((a, b) => b.year - a.year || Number(b.id) - Number(a.id));
  const themes = [...new Set(all.map((s) => s.theme))], at = new Map(themes.map((x, i) => [x, i]));
  const base = "https://cdn.rebrickable.com/media/sets/", cut = (v, start) => (v?.startsWith(start) ? v.slice(start.length) : "");
  return { date: new Date().toISOString().slice(0, 10), themes, sets: all.map((s) => {
    const t = titles.get(s.id), row = [s.id, s.name, s.year, s.pieces, at.get(s.theme), cut(s.img, base)];
    return t ? [...row, t.nameDe, cut(t.img, ASSETS), ...(t.books ? [t.books] : [])] : row;
  }) };
}
/** The German titles (and booklets) back out of a compact list. */
export const titlesOf = (compact) => new Map((compact?.sets || []).filter((s) => s[6]).map((s) => [s[0], { nameDe: s[6], year: s[2], img: s[7] ? ASSETS + s[7] : "", ...(s[8] ? { books: s[8] } : {}) }]));

const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Numbers match from the start, words anywhere in name or theme (all of them). */
export function searchCatalog(catalog, q, max = 40) {
  const words = fold(q).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const hits = [];
  for (const s of catalog) {
    const text = fold(`${s.name} ${s.theme}`);
    if (!words.every((w) => (/^\d{2,}$/.test(w) && s.id.startsWith(w)) || text.includes(w))) continue;
    hits.push(s);
    if (hits.length >= 400) break;
  }
  const exact = hits.findIndex((s) => s.id === words[0]);
  if (exact > 0) hits.unshift(...hits.splice(exact, 1));
  return hits.slice(0, max);
}

const ASSETS = "https://imageresizer.prod.dbix.i.lego.com/legocdn/live/cdn/cs/catalog/assets/";
const text = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 120);
const count = (v) => Number(String(v || "").match(/\d[\d.,]*/)?.[0].replace(/[.,]/g, "")) || 0;
const legoImage = (v) => (/^https:\/\/([a-z0-9-]+\.)*lego\.com\//.test(v || "") ? v : "");
/** The answer LEGO's page carries for one of its queries (embedded as __NEXT_DATA__), or null. */
function pageData(html, query) {
  const json = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) return null;
  let data;
  try { data = JSON.parse(json)?.props?.pageProps?.__APOLLO_STATE__?.ROOT_QUERY?.customerService; } catch { return null; }
  const key = Object.keys(data || {}).find((k) => k.startsWith(`${query}(`));
  return key ? data[key] : null;
}

/** LEGO's building instructions page of a set (shape checked against the real page on 2026-12-27). */
export function parseSetPage(html, num) {
  const d = pageData(html, "getBuildingInstructionsForSet")?.data;
  if (!d || String(d.setNumber) !== String(num)) return { books: [], img: "", name: "", pieces: 0, age: 0, year: 0 };
  const list = (d.buildingInstructions || []).filter((b) => !b.isAdditionalInfoBooklet)
    .sort((a, b) => count(a.sequence?.element) - count(b.sequence?.element));
  const books = [...new Set(list.map((b) => /\/(\d{5,9})\.pdf$/.exec(b.pdf?.pdfUrl || "")?.[1]).filter(Boolean))];
  return { books, img: legoImage(d.setImage?.src), name: text(d.name), pieces: count(d.setPieceCount), age: count(d.ageRating), year: count(d.year) };
}

export const searchUrl = (q, page = 1) => `https://www.lego.com/de-de/service/building-instructions/search-results?searchString=${encodeURIComponent(q)}${page > 1 ? `&page=${page}` : ""}`;
/** One page (20 sets) of LEGO's German instructions search: { total, sets: [{ id, nameDe, year, img }] }; null when the page looks different. */
export function parseSearchPage(html) {
  const d = pageData(html, "buildingInstructionsSearchData");
  if (!d || !d.meta) return null;
  return { total: count(d.meta.total), sets: (d.data || []).filter((s) => /^\d{3,7}$/.test(s.setNumber || "") && s.name)
    .map((s) => ({ id: s.setNumber, nameDe: text(s.name), year: count(s.year), img: legoImage(s.images?.[0]?.src) })) };
}

// ── the routes ──

export function legoSources({ dir, HttpError, send, sniff, agent = "Mozilla/5.0 (compatible; MaceLego/1.0)", fetchImpl = fetch }) {
  const CACHE = path.join(dir, "lego");
  const file = (...p) => path.join(CACHE, ...p);
  const running = new Map();   // the same thing is fetched once, however many ask for it
  const once = (key, fn) => { if (!running.has(key)) running.set(key, fn().finally(() => running.delete(key))); return running.get(key); };
  const age = async (f) => { try { return Date.now() - (await fs.stat(f)).mtimeMs; } catch { return Infinity; } };

  async function get(url, accept, hops = 0) {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || !HOSTS.some((r) => r.test(u.hostname))) throw new HttpError(502, "This address is not allowed");
    let r;
    try { r = await fetchImpl(u, { redirect: "manual", signal: AbortSignal.timeout(180_000), headers: { "User-Agent": agent, Accept: accept, "Accept-Language": "de,en;q=0.8" } }); }
    catch { throw new HttpError(502, `${u.hostname} is not reachable`, { code: "source-offline" }); }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      await r.body?.cancel();
      if (hops >= 5) throw new HttpError(502, "Too many redirects");
      return get(new URL(r.headers.get("location"), u).href, accept, hops + 1);
    }
    if (!r.ok || !r.body) { await r.body?.cancel(); throw new HttpError(r.status === 404 ? 404 : 502, r.status === 404 ? "Not found" : `${u.hostname} answered ${r.status}`); }
    return r;
  }
  /** Streams an address into a file (whole or not at all). */
  async function download(url, target, { accept, max, check }) {
    const r = await get(url, accept);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    let size = 0;
    const limit = new Transform({ transform(c, _e, cb) { size += c.length; cb(size > max ? new HttpError(413, "Too large") : null, c); } });
    try {
      await pipeline(Readable.fromWeb(r.body), limit, createWriteStream(tmp));
      const fh = await fs.open(tmp), head = Buffer.alloc(4096);
      let n; try { n = (await fh.read(head, 0, 4096, 0)).bytesRead; } finally { await fh.close(); }
      if (check && !check(head.subarray(0, n))) throw new HttpError(502, "Unexpected answer");
      await fs.rename(tmp, target);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err instanceof HttpError ? err : new HttpError(502, "The download broke off", { code: "source-offline" });
    }
  }
  const readJson = async (f) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return null; } };
  async function writeJson(f, v) { await fs.mkdir(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(v)); await fs.rename(tmp, f); }

  let catalog = null;
  let retryAt = 0;
  /** The set list; an old copy is used while a new one is fetched, and kept when that fails. */
  async function sets() {
    const f = file("catalog.json");
    catalog ||= await readJson(f);
    if (Date.now() > retryAt && (await age(f)) > CATALOG_AGE) {
      const fresh = once("catalog", async () => {
        const text = async (name) => {
          const buf = Buffer.from(await (await get(`https://cdn.rebrickable.com/media/downloads/${name}.csv.gz`, "*/*")).arrayBuffer());
          return zlib.gunzipSync(buf, { maxOutputLength: MAX_TEXT }).toString("utf8");
        };
        const list = buildCatalog(await text("sets"), await text("themes"));
        if (list.length < 100) throw new HttpError(502, "The set list is empty");
        await writeJson(f, list);
        catalog = list;
      }).catch((err) => { retryAt = Date.now() + 10 * 60_000; console.warn(`lego-api: set list: ${err.message}`); });
      if (!catalog) await fresh;
    }
    return catalog || [];
  }

  const asked = new Map();   // query → { at, sets }
  /** LEGO's own search by German title or whole number, the first 60 hits; answers are kept for a day. */
  async function ask(q) {
    const key = q.toLowerCase(), old = asked.get(key);
    if (!key) return [];
    if (old && Date.now() - old.at < DAY) return old.sets;
    return once(`search-${key}`, async () => {
      const page = async (n) => { const r = parseSearchPage(await (await get(searchUrl(q, n), "text/html")).text()); if (!r) throw new HttpError(502, "LEGO's search page has changed"); return r; };
      const first = await page(1), more = Math.min(3, Math.ceil(first.total / 20));
      const rest = await Promise.all(Array.from({ length: Math.max(0, more - 1) }, (_, i) => page(i + 2)));
      const sets = [...new Map([first, ...rest].flatMap((r) => r.sets).map((s) => [s.id, s])).values()];
      if (asked.size > 500) asked.delete(asked.keys().next().value);
      asked.set(key, { at: Date.now(), sets });
      return sets;
    });
  }

  async function lookup(num) {
    const f = file("sets", `${num}.json`);
    const old = await readJson(f);
    if (old && (await age(f)) < SET_AGE) return old;
    return once(`set-${num}`, async () => {
      const known = (await sets()).find((s) => s.id === num);
      const page = async (locale) => parseSetPage(await (await get(`https://www.lego.com/${locale}/service/building-instructions/${num}`, "text/html")).text(), num);
      let de = null, en = null, failed = null;
      try { de = await page("de-de"); } catch (err) { failed = err; }
      if (de?.books.length && !known) en = await page("en-us").catch(() => null);
      if (!de?.books.length) {
        if (old) return old;
        if (!known) throw failed?.status === 502 ? failed : new HttpError(404, "Set not found");
      }
      const out = { id: num, name: known?.name || en?.name || de?.name || `LEGO ${num}`, nameDe: de?.name || "", year: known?.year || de?.year || 0, pieces: de?.pieces || known?.pieces || 0,
        age: de?.age || 0, theme: known?.theme || "", img: de?.img || known?.img || "", books: de?.books || [] };
      if (out.books.length) await writeJson(f, out);
      return out;
    });
  }

  async function sendFile(req, res, f, type) {
    const { size } = await fs.stat(f);
    const head = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=2592000", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    let from = 0, to = size - 1;
    if (m && (m[1] || m[2])) {
      if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); } else from = Math.max(0, size - Number(m[2]));
      if (from > to) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
      Object.assign(head, { "Content-Range": `bytes ${from}-${to}/${size}` });
    }
    res.writeHead(head["Content-Range"] ? 206 : 200, { ...head, "Content-Length": to - from + 1 });
    return pipeline(createReadStream(f, { start: from, end: to }), res).catch(() => {});   // the browser went away
  }
  async function image(req, res, target, urls) {
    const isImage = (b) => /^image\//.test(sniff(b) || "");
    if ((await age(target)) === Infinity) await once(target, async () => {
      let last = new HttpError(404, "No picture");
      for (const url of (await urls()).filter(Boolean)) {
        try { return await download(url, target, { accept: "image/png,image/jpeg,image/webp", max: MAX_IMAGE, check: isImage }); } catch (err) { last = err; }
      }
      throw last;
    });
    const fh = await fs.open(target), head = Buffer.alloc(64);
    try { await fh.read(head, 0, 64, 0); } finally { await fh.close(); }
    return sendFile(req, res, target, sniff(head));
  }

  /** Answers /api/lego/…; false when the path is not one of ours. */
  return async function handle(req, res, url) {
    const p = url.pathname;
    if (req.method !== "GET") return false;
    if (p === "/api/lego/search") {
      const q = String(url.searchParams.get("q") || "").slice(0, 80).trim();
      const list = await sets(), byId = new Map(list.map((s) => [s.id, s]));
      const german = await ask(q).catch((err) => { console.warn(`lego-api: search: ${err.message}`); return null; });
      let hits = (german || []).map((s) => ({ ...byId.get(s.id), ...s, name: byId.get(s.id)?.name || s.nameDe }));
      // LEGO finds whole numbers only: the beginning of one, and everything while LEGO is away, comes from the list
      if (!german || /^\d+$/.test(q)) hits = [...hits, ...searchCatalog(list, q).filter((s) => !hits.some((h) => h.id === s.id))];
      send(res, 200, { ready: !!german || list.length > 0, sets: hits.map(({ id, name, nameDe, year, pieces = 0, theme = "" }) => ({ id, name, ...(nameDe ? { nameDe } : {}), year, pieces, theme })) });
      return true;
    }
    let m = /^\/api\/lego\/(sets|image)\/(\d{3,7})$/.exec(p);
    if (m && m[1] === "sets") { send(res, 200, await lookup(m[2])); return true; }
    if (m) {
      await image(req, res, file("images", m[2]), async () => {
        const known = (await sets()).find((s) => s.id === m[2]);
        const one = await lookup(m[2]).catch(() => null);
        return [one?.img, known?.img];
      });
      return true;
    }
    m = /^\/api\/lego\/(pdf|cover)\/(\d{3,7})\/(\d{5,9})$/.exec(p);
    if (!m) return false;
    const [, kind, num, id] = m;
    if (kind === "cover") { await image(req, res, file("covers", `${num}-${id}`), async () => [`https://imageresizer.prod.dbix.i.lego.com/products/pdf/${num}/${id}.png`]); return true; }
    const target = file("pdf", `${num}-${id}.pdf`);
    if ((await age(target)) === Infinity) await once(target, async () => {
      const opts = { accept: "application/pdf", max: MAX_PDF, check: (b) => sniff(b) === "application/pdf" };
      try { await download(`https://assets.prod.dbix.i.lego.com/pdf/${num}/${id}.pdf`, target, opts); }
      catch (err) { if (err.status === 413) throw err; await download(`https://www.lego.com/cdn/product-assets/product.bi.core.pdf/${id}.pdf`, target, opts); }
    });
    await sendFile(req, res, target, "application/pdf");
    return true;
  };
}
