// Browser walk-through with ?mock=1 (Playwright, installed globally): list, item sheet, storage places with a
// new Mace Home pin, exercises badge, BAN import from a generated PDF (and quarantine of a marked one), checklist
// ticking and weights, templates, offline state. Screenshots to the folder given as the first argument.
//   node tools/military/tests/e2e.mjs /tmp/mil
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { PDFDocument, StandardFonts } from "../../pdf-editor/vendor/pdf-lib/pdf-lib.esm.min.js";
import { synthBan } from "./ban-synth.mjs";

const { chromium } = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = process.argv[2] || "/tmp/military-e2e";
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/tools/military/index.html`;

/** A real PDF from the synthetic BAN pages (text at the same positions). */
async function banPdf(opts, extra = "") {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const pg of synthBan(opts)) {
    const page = doc.addPage([595, 842]);
    for (const it of pg.items) page.drawText(it.str.replace(/[^\x20-\x7e -ÿ]/g, "-"), { x: it.x, y: it.y, size: it.h >= 14 ? 14 : 9, font });
    if (extra) page.drawText(extra, { x: 200, y: 820, size: 10, font });
  }
  const file = path.join(OUT, `ban-${Math.random().toString(36).slice(2)}.pdf`);
  fs.writeFileSync(file, await doc.save());
  return file;
}

let nav = 0;
/** A PDF with pages of text lines (knowledge upload). */
async function textPdf(pages, name) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([595, 842]);
    lines.forEach((l, i) => page.drawText(l, { x: 50, y: 780 - i * 18, size: 11, font }));
  }
  const file = path.join(OUT, name);
  fs.writeFileSync(file, await doc.save());
  return file;
}

/** The shared header search (since 0.4.0): open the pill, then fill it. */
async function hsearch(page, q) {
  if (!(await page.locator(".m-hsearch-input").isVisible().catch(() => false)) || (await page.getAttribute(".m-hsearch-input", "tabindex")) === "-1") await page.click(".m-hsearch-btn");
  await page.fill(".m-hsearch-input", q);
  await page.waitForTimeout(350); // the header search waits a moment before it filters
}
const fresh = (q, hash = "") => `${base}?${q}&n=${++nav}${hash}`;
const fails = [];
const check = (ok, msg) => { if (!ok) { fails.push(msg); console.error("FAIL", msg); } else console.log("ok  ", msg); };

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}?mock=1`);
  await page.waitForSelector(".mi-irow:not(.mi-ihead)");
  await page.waitForFunction(() => document.querySelector(".mi-syncbtn")?.dataset.state === "ok");
  check(await page.locator(".mi-irow:not(.mi-ihead)").count() >= 20, "inventory list shows the sample items");
  await page.screenshot({ path: `${OUT}/01-list.png` });

  // search
  await hsearch(page, "kiste 3");
  check(await page.locator(".mi-namebtn", { hasText: "Kompass" }).count() === 1 && await page.locator(".mi-namebtn", { hasText: "Schlafsack" }).count() === 0, "search finds by storage place");
  check(await page.evaluate(() => document.activeElement?.classList.contains("m-hsearch-input")), "search keeps focus while typing");
  await hsearch(page, "");

  // exercises badge → add the helmet to the upcoming Biwak
  const helmRow = page.locator(".mi-irow", { has: page.locator(".mi-namebtn", { hasText: "Gefechtshelm SK (M" }) });
  const before = Number(await helmRow.locator(".mi-exbtn").innerText());
  await helmRow.locator(".mi-exbtn").click();
  await page.waitForSelector(".mi-dialog .mi-addex");
  await page.screenshot({ path: `${OUT}/02-exercises.png` });
  await page.selectOption(".mi-addex select", { label: await page.locator(".mi-addex option", { hasText: "Biwak Übungsplatz" }).innerText() }, { force: true });
  await page.click(".mi-sheetfoot .m-btn");
  await page.waitForFunction((n) => [...document.querySelectorAll(".mi-irow")].find((r) => r.textContent.includes("Gefechtshelm SK (M"))?.querySelector(".mi-exbtn")?.textContent === String(n + 1), before);
  check(true, "exercise badge counts up after Add to Exercise");

  // add an item with a new storage place inside "Keller"
  await page.click(".m-headadd");
  await page.fill(".mi-dialog input[data-autofocus]", "Wärmflasche");
  await page.click(".mi-dialog .mi-placebox .m-btn");
  await page.fill(".mi-newplace input", "Kiste 7");
  await page.click(".mi-newplace .m-btn");
  await page.waitForFunction(() => document.querySelector(".mi-placebox select option:checked")?.textContent.includes("Kiste 7"));
  await page.click(".mi-dialog button:has-text('Add Deadline')");
  await page.fill(".mi-dlrow input[type=date]", "2020-01-01", { force: true });
  await page.screenshot({ path: `${OUT}/03-item.png` });
  await page.click(".mi-dialog button[type=submit]");
  await page.waitForSelector(".mi-namebtn:has-text('Wärmflasche')");
  check(await page.locator(".mi-irow", { hasText: "Wärmflasche" }).locator(".mi-warn").count() === 1, "new item with a past deadline is flagged");

  // delete with undo
  await page.click(".mi-namebtn:has-text('Wärmflasche')");
  await page.click(".mi-dialog .mi-danger");
  await page.click(".mi-dialog .mi-danger");
  await page.waitForSelector(".m-snack.is-on");
  check(await page.locator(".mi-namebtn:has-text('Wärmflasche')").count() === 0, "delete removes the item");
  await page.click(".m-snack-btn");
  await page.waitForSelector(".mi-namebtn:has-text('Wärmflasche')");
  check(true, "undo brings it back");

  // storage places: link to Mace Home (pick, create)
  await page.click("button:has-text('Storage Places')");
  await page.waitForSelector(".mi-tree");
  check(await page.locator(".mi-homechip").count() === 2, "places linked to Mace Home show a chip");
  await page.screenshot({ path: `${OUT}/04-places.png` });
  await page.click(".mi-tree button:has-text('Kiste 7')");
  await page.click(".mi-dialog button:has-text('Create Pin in Mace Home')");
  await page.waitForSelector(".mi-refline");
  check((await page.locator(".mi-refline").innerText()).includes("Kiste 7"), "a new Mace Home pin is created and linked");
  await page.click(".mi-dialog button[type=submit]");
  await page.waitForFunction(() => document.querySelectorAll(".mi-homechip").length === 3);
  check(true, "the place now carries the Mace Home link");

  // BAN import: unknown layout, quarantine, preview, re-import
  await page.goto(fresh("mock=1", "#/equipment/import"));
  await page.waitForSelector(".mi-dropbox");
  const bad = await banPdf({ header: ["Lfd. Nr.", "Gegenstand"], rows: [{ name: "Feldbluse", qty: 2 }] });
  await page.setInputFiles(".mi-dropbox input[type=file]", bad);
  await page.waitForSelector(".m-notice[data-level=error]");
  check((await page.innerText(".m-notice[data-level=error]")).includes("not known"), "unknown layout gives a clear message");
  await page.click("button:has-text('Try Another File')");
  const marked = await banPdf({ rows: [{ name: "Feldbluse", qty: 2 }] }, "VS-NfD");
  await page.setInputFiles(".mi-dropbox input[type=file]", marked);
  await page.waitForSelector(".mi-import .m-notice[data-level=error]");
  await page.screenshot({ path: `${OUT}/05-quarantine.png` });
  check(await page.locator(".mi-li", { hasText: "VS-NfD" }).count() >= 1, "a VS-NfD marking puts the BAN into quarantine");
  await page.click("button:has-text('Discard')");
  const good = await banPdf({ rows: [
    { nsn: "8415-12-000-0001", name: "Feldbluse", size: "52", qty: 2 }, { nsn: "8430-12-000-0003", name: "Kampfstiefel", size: "44", qty: 1 },
    { name: "Feldflasche", qty: 2 }, { name: "Biwaksack", qty: 1 }] });
  await page.setInputFiles(".mi-dropbox input[type=file]", good);
  await page.waitForSelector(".mi-prow:not(.mi-ihead)");
  await page.screenshot({ path: `${OUT}/06-preview.png`, fullPage: true });
  const txt = await page.innerText(".mi-ptable");
  check(!/Mustermann|Obergefreiter|010101|Musterweg/.test(txt), "no personal data in the preview");
  check(await page.locator(".mi-prow:not(.mi-ihead)").count() === 4, "four rows in the preview");
  check(await page.locator("button:has-text('Save')").isDisabled(), "save waits for the confirmation");
  await page.check("#mi-noclass");
  await page.click("button:has-text('Save')");
  await page.waitForSelector(".m-notice[data-level=ok]");
  // same file again: nothing new
  await page.click("button:has-text('Import Another')");
  await page.setInputFiles(".mi-dropbox input[type=file]", good);
  await page.waitForSelector(".mi-prow:not(.mi-ihead)");
  check((await page.innerText(".mi-import .mi-pane > .mi-meta")).includes("0 new"), "re-import of the same BAN finds nothing new");

  // alerts: bell with a dot in the header, no counters on the tabs; an entry opens the item
  await page.goto(fresh("mock=1", "#/knowledge"));
  await page.waitForSelector(".mi-doc");
  check((await page.locator(".m-tabs .m-badge, .m-tabbar .m-badge").count()) === 0, "no counters on the tabs");
  check(await page.locator(".m-alertdot").isVisible(), "the alerts button shows a dot");
  await page.click(".m-alertbtn");
  check((await page.locator(".m-alert").count()) === 2, "both deadlines are listed");
  await page.locator(".m-alert", { hasText: "Maskenfilter" }).click();
  await page.waitForSelector(".mi-dialog");
  check((await page.inputValue(".mi-dialog input >> nth=0")).includes("Maskenfilter"), "an alert opens its item");
  await page.keyboard.press("Escape");
  // Import BAN sits in the settings menu
  await page.click(".m-header .m-avatar");
  await page.click(".m-menu-item:has-text('Import BAN')");
  await page.waitForSelector(".mi-dropbox");
  check(true, "Import BAN opens from the settings menu");
  // sub-section tabs Events | Templates
  await page.goto(fresh("mock=1", "#/checklists"));
  await page.waitForSelector(".mi-clcard");
  await page.click(".m-subnav button:has-text('Templates')");
  await page.waitForFunction(() => location.hash === "#/checklists/templates" && document.querySelector(".m-pagehead h2")?.textContent === "Templates");
  await page.click(".m-subnav button:has-text('Events')");
  await page.waitForSelector(".mi-clcard");
  check(true, "Events and Templates are tabs");

  // checklists: tick, weights, missing last time, print layout
  await page.goto(fresh("mock=1", "#/checklists"));
  await page.waitForSelector(".mi-clcard");
  await page.screenshot({ path: `${OUT}/07-checklists.png` });
  await page.click(".mi-clcard:has-text('Biwak Übungsplatz')");
  await page.waitForSelector(".mi-checklist");
  check(await page.locator(".m-tag:has-text('Missing Last Time')").count() === 3, "missing last time hints");
  check(await page.locator(".mi-checkrow:has-text('Feldflasche') .m-tag:has-text('Too Few')").count() === 1, "too few bottles");
  const row = page.locator(".mi-checkrow", { hasText: "Isomatte" });
  await row.click();
  await page.waitForFunction(() => [...document.querySelectorAll(".mi-checkrow")].find((r) => r.textContent.includes("Isomatte"))?.getAttribute("aria-checked") === "true");
  check(await page.evaluate(() => document.activeElement?.textContent.includes("Isomatte")), "ticking keeps the focus on the row");
  await page.screenshot({ path: `${OUT}/08-checklist.png`, fullPage: true });
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: `${OUT}/09-print.png`, fullPage: true });
  await page.emulateMedia({ media: "screen" });

  // new checklist from a template
  await page.goto(fresh("mock=1", "#/checklists"));
  await page.waitForSelector(".mi-clcard");
  await page.click(".m-headadd");
  await page.selectOption(".mi-dialog select", "tpl-abc", { force: true });
  await page.click("button[type=submit]:visible");
  await page.waitForSelector(".mi-checklist");
  await page.screenshot({ path: `${OUT}/09b-abc.png`, fullPage: true });
  check(await page.locator(".mi-checkrow:has(.mi-postitle:text-is('Maskenfilter')) .m-tag:has-text('Deadline Passed')").count() === 1, "ABC checklist flags the expired filter");

  // template editor
  await page.goto(fresh("mock=1", "#/checklists/templates/tpl-biwak"));
  await page.waitForSelector(".mi-tplrow");
  await page.screenshot({ path: `${OUT}/10-template.png`, fullPage: true });
  check(await page.locator(".mi-tplfit[data-zero]").count() >= 1, "template shows positions without stock");

  // German
  await page.evaluate(() => localStorage.setItem("np-lang", "de"));
  await page.goto(fresh("mock=1", "#/equipment"));
  await page.waitForSelector(".mi-irow:not(.mi-ihead)");
  check((await page.innerText(".mi-header")).includes("Ausrüstung"), "German tab names");
  await page.evaluate(() => localStorage.removeItem("np-lang"));

  // filters live behind one button next to the search (sheet), active ones show as chips
  await page.goto(fresh("mock=1", "#/equipment"));
  await page.waitForSelector(".mi-irow:not(.mi-ihead)");
  check((await page.locator(".mi-page .m-seg").count()) === 0, "no filter controls on the list itself");
  await page.click(".m-viewbtn[data-view=filter]");
  await page.click('.m-filtersheet .m-seg button[data-v="private"]');
  await page.click(".mi-sheetfoot .m-btn:has-text('Done')");
  check((await page.locator(".m-filterchips .m-chip").count()) === 1 && (await page.innerText(".m-viewbtn[data-view=filter] .m-badge")) === "1", "one active filter shows as chip and badge");
  const origins = await page.evaluate(() => [...document.querySelectorAll(".mi-irow:not(.mi-ihead) .m-tag")].map((x) => x.textContent));
  check(!origins.includes("Issued"), "only private items listed");
  await page.click(".m-filterchips .m-chip");
  check((await page.locator(".m-filterchips").count()) === 0, "a tap on the chip clears the filter");

  // typing keeps the caret at the end (Notion bug: "hose" became "esoh")
  await hsearch(page, "");
  await page.click(".m-hsearch-input");
  await page.keyboard.type("hose", { delay: 30 });
  check((await page.inputValue(".m-hsearch-input")) === "hose", "typing in the search runs forwards");
  check((await page.locator(".mi-irow:not(.mi-ihead)").count()) > 0, "typed search finds items");
  await hsearch(page, "");
  // groups collapse one by one and all at once; the state survives a reload
  const groupsN = await page.locator(".mi-group").count();
  await page.locator(".m-foldtoggle").first().click();
  check((await page.locator('.mi-group[data-open="false"]').count()) === 1, "one group collapses");
  await page.click(".m-viewfold");
  check((await page.locator('.mi-group[data-open="false"]').count()) === groupsN, "Collapse All closes every group");
  await page.reload();
  await page.waitForSelector(".mi-group");
  check((await page.locator('.mi-group[data-open="false"]').count()) === groupsN, "collapsed groups survive a reload");
  await page.click(".m-viewfold");
  check((await page.locator('.mi-group[data-open="true"]').count()) === groupsN, "Expand All opens every group");
  // item sheet: the button footer stays visible, only the content scrolls
  await page.locator(".mi-namebtn").first().click();
  await page.waitForSelector(".mi-sheetfoot button[type=submit]");
  const footIn = await page.evaluate(() => { const f = document.querySelector(".mi-sheetfoot").getBoundingClientRect(); return f.bottom <= innerHeight + 1 && f.top > 0; });
  check(footIn, "Save stays in view in the item sheet");
  await page.keyboard.press("Escape");

  // knowledge: sample documents, search with typo and abbreviation, viewer, upload with quarantine
  await page.goto(fresh("mock=1", "#/knowledge"));
  await page.waitForSelector(".mi-doc");
  check((await page.locator(".mi-doc").count()) === 3, "knowledge lists the 3 sample documents");
  // grouping by category (default) and the tag picker (Notion task "Knowledge Tab")
  check((await page.locator(".mi-kgroup").count()) === 2, "library is grouped by category (Field Notes, Merkblätter)");
  await page.locator(".mi-kgroup").filter({ hasText: "Field Notes" }).locator(".mi-docedit").click();
  const tagIn = page.locator(".m-tags-input").nth(1);
  await tagIn.click();
  check((await page.locator(".m-float .m-menu-item").count()) === 4, "tag list offers the 4 earlier tags");
  await page.locator(".m-float .m-menu-item", { hasText: "biwak" }).click();
  await tagIn.type("karte");
  check((await page.locator(".m-float .m-menu-item[data-new]").count()) === 1, "a new tag shows an Add row");
  await tagIn.press("Enter");
  const catIn = page.locator(".m-tags-input").nth(0);
  await catIn.click();
  await catIn.type("Lehrgang");
  await catIn.press("Enter");
  await page.click(".mi-sheetfoot .m-btn:has-text('Save')");
  await page.waitForTimeout(300);
  const edited = await page.evaluate(() => Object.values(window.__mi.repo.kit.docs).find((d) => d.id === "d_demo2"));
  check(edited.category === "Lehrgang" && edited.tags.join() === "navigation,biwak,karte", "picked and new tags and a new category are saved");
  check((await page.locator(".mi-kgroup").count()) === 2 && (await page.innerText(".mi-kgroups")).includes("LEHRGANG".toLowerCase()) || (await page.innerText(".mi-kgroups")).toLowerCase().includes("lehrgang"), "the new category becomes a group");
  await page.click(".m-viewbtn[data-view=group]");
  await page.click('.m-menu-item[data-v="tag"]');
  check((await page.locator(".mi-kgroup").count()) === 5, "grouped by tag: one group per tag (ausrüstung, biwak, karte, navigation, sanität)");
  await page.locator(".mi-kgroup .m-foldtoggle").first().click();
  check((await page.locator(".mi-kgroup[data-open=false]").count()) === 1, "a tag group collapses");
  await page.screenshot({ path: `${OUT}/14a-knowledge-by-tag.png`, fullPage: true });
  await page.evaluate(() => { localStorage.removeItem("mi-kgroup"); localStorage.removeItem("mi-kcollapsed"); });
  await hsearch(page, "Biawk");
  await page.waitForSelector(".mi-hit");
  check((await page.innerText(".mi-hit >> nth=0")).includes("Merkblatt Biwak"), "search with swapped letters finds Biwak");
  check((await page.locator(".mi-hit .mi-mark").first().innerText()).toLowerCase().includes("biwak"), "hit word is marked");
  await hsearch(page, "unterkühlng");
  await page.waitForSelector(".mi-hit");
  check((await page.innerText(".mi-hit >> nth=0")).includes("Erste Hilfe"), "typo finds Unterkühlung");
  await page.screenshot({ path: `${OUT}/14-knowledge-search.png` });
  await page.locator(".mi-hit").first().click();
  await page.waitForSelector(".mi-kviewer .mi-ktext");
  check((await page.innerText(".mi-kpager")).includes("Page 2 of 2"), "hit opens its page in the viewer");
  check((await page.locator(".mi-ktext .mi-mark").count()) >= 1, "viewer marks the search word");
  await page.keyboard.press("ArrowLeft");
  const turned = await page.waitForFunction(() => location.hash.endsWith("/1") && document.querySelector(".mi-kpager")?.innerText.includes("Page 1 of 2"), null, { timeout: 5000 }).then(() => true, () => false);
  check(turned, "arrow key turns the page");
  // upload: a PDF, a Markdown file and a marked PDF
  const okPdf = await textPdf([["Funkgeraet Bedienung (Testdokument)", "Die Antenne wird vor dem Einschalten montiert."], ["Seite zwei: Akku laden und Reservebatterien mitnehmen."]], "funk.pdf");
  const md = path.join(OUT, "notizen.md"); fs.writeFileSync(md, "# Notizen\n\nDer Spaten gehoert in die Klappspatentasche.\n");
  const markedDoc = await textPdf([["VS-NUR FUER DEN DIENSTGEBRAUCH", "VS-NfD", "Testinhalt"]], "marked.pdf");
  await page.goto(fresh("mock=1", "#/knowledge/add"));
  await page.setInputFiles(".mi-kupload input[type=file]", [okPdf, md, markedDoc]);
  await page.waitForSelector(".mi-kfiles");
  check((await page.locator('.mi-kfile[data-status="quarantine"]').count()) === 1, "marked PDF is held back");
  check((await page.locator('.mi-kfile[data-status="ready"]').count()) === 2, "PDF and Markdown are ready");
  const add = page.locator(".mi-kupload .mi-endrow .m-btn").last();
  check(await add.isDisabled(), "add stays disabled until the confirmation");
  await page.screenshot({ path: `${OUT}/15-knowledge-upload.png`, fullPage: true });
  await page.check("#mi-knoclass");
  check((await add.innerText()).includes("Add 2 Documents"), "only the 2 clean files are added");
  await add.click();
  await page.waitForSelector(".mi-kupload .m-notice[data-level=ok]");
  const docs = await page.evaluate(() => Object.values(window.__mi.repo.kit.docs).filter((d) => !d.deleted).map((d) => [d.title, d.kind, d.pages, d.noClassified]));
  check(docs.length === 5 && docs.every((d) => d[3] === true) && !docs.some((d) => /marked/.test(d[0])), "5 documents, none of them the marked one");
  await page.goto(fresh("mock=1", "#/knowledge"));
  await page.waitForSelector(".mi-doc");
  check((await page.locator(".mi-doc").count()) === 3, "a reload of the mock starts again from the sample");
  await page.evaluate(() => { location.hash = "#/knowledge/add"; });
  await page.waitForSelector(".mi-kupload input[type=file]", { state: "attached" });
  await page.setInputFiles(".mi-kupload input[type=file]", [okPdf]);
  await page.waitForSelector(".mi-kfiles");
  await page.check("#mi-knoclass");
  await page.locator(".mi-kupload .mi-endrow .m-btn").last().click();
  await page.waitForSelector(".mi-kupload .m-notice[data-level=ok]");
  await page.evaluate(() => { location.hash = "#/knowledge"; });
  await page.waitForSelector(".mi-doc");
  await hsearch(page, "Reservebatterie");
  await page.waitForSelector(".mi-hit");
  check((await page.innerText(".mi-hit >> nth=0")).includes("Page 2"), "the new PDF is searchable at once, with its page");
  await page.locator(".mi-hit").first().click();
  await page.waitForSelector(".mi-kcanvas");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/16-knowledge-viewer.png` });
  check(await page.evaluate(() => document.querySelector(".mi-kcanvas").width > 100), "the PDF page is drawn");
  await hsearch(page, "").catch(() => {});

  // phone, dark, offline
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p2 = await phone.newPage();
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.addInitScript(() => localStorage.setItem("theme-mode", "dark"));
  await p2.goto(fresh("mock=1&state=offline", "#/checklists/c_demo2"));
  await p2.waitForSelector(".mi-checklist");
  await p2.locator(".mi-checkrow", { hasText: "Stirnlampe" }).click();
  await p2.waitForFunction(() => document.querySelector(".mi-syncbtn")?.dataset.state === "off");
  check((await p2.getAttribute(".mi-syncbtn", "aria-label")).includes("No connection"), "offline: ticking works and waits for the sync");
  await p2.screenshot({ path: `${OUT}/11-phone-offline.png` });
  await p2.goto(fresh("mock=1", "#/equipment"));
  await p2.waitForSelector(".mi-irow:not(.mi-ihead)");
  await p2.screenshot({ path: `${OUT}/12-phone-list.png` });
  await p2.click(".m-headadd");
  await p2.waitForSelector(".mi-sheetpanel");
  await p2.screenshot({ path: `${OUT}/13-phone-item.png` });
  check(errors.length === 0, `no JS errors (${errors.slice(0, 3).join(" | ")})`);
} finally {
  await browser.close();
  server.close();
}
if (fails.length) { console.error(`${fails.length} failed`); process.exit(1); }
console.log("all ok");
