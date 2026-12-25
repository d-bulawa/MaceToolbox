// Browser walk-through with ?mock=1 (Playwright, Chromium): opens a gun, reveals the serial number, adds a
// gun through the sheet (storage-word guard), books ammunition, deletes and undoes, and checks the read-only
// view. Writes screenshots to the folder given as the first argument (default /tmp/guns-shots).
// Run: node tools/guns/tests/e2e.mjs [dir]   (Playwright from the global npm folder)
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = process.argv[2] || "/tmp/guns-shots";
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/tools/guns/index.html`;
const browser = await chromium.launch();
const errors = [];
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });

// tab group (bottom bar on phones, tabs on desktop), then the section in the sub-navigation
async function nav(page, group, section) {
  await page.locator(".gn-tabbar:visible, .gn-tabs:visible").first().getByRole("button", { name: group, exact: true }).click();
  if (section) await page.locator(".gn-subnav").getByRole("button", { name: section, exact: true }).click();
}

// the native select stays hidden behind the Mace dropdown (shared/controls.js): set it by force
const choose = (scope, label, value) => scope.getByLabel(label).and(scope.locator("select")).first().selectOption(value, { force: true });
// view tools (shared/viewbar.js): filter sheet, sort and group menus
const VIEW = ".m-viewbtn[data-view=";
async function filter(page, fn) {
  await page.click(`${VIEW}filter]`);
  await page.locator(".m-filtersheet").waitFor();
  await fn(page.locator(".m-filtersheet"));
  await page.locator(".m-filterend").getByRole("button", { name: "Done" }).click();
}
async function menu(page, which, value) {
  await page.click(`${VIEW}${which}]`);
  await page.click(`.m-menu-item[data-v="${value}"]`);
}

async function run(viewport, tag, extra = "") {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 700 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|net::ERR_FAILED/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(`${base}?mock=1${extra}`);
  return { ctx, page };
}

try {
  // ── phone, writer ──
  let { ctx, page } = await run({ width: 390, height: 844 }, "phone");
  // home (start tab): the graph with the guns in the centre; a tap shows the connections, Open leads to the gun
  await page.getByRole("heading", { name: "Overview" }).waitFor();
  await page.locator(".gn-gnode[data-type=gun]").first().waitFor();
  assert.ok(await page.locator(".gn-gnode[data-type=accessory]").count() >= 4, "accessories in the graph");
  await page.locator(".gn-gnode image").first().waitFor();
  await shot(page, "phone-home");
  await page.locator(".gn-gnode[data-type=gun]", { hasText: "CZ Shadow" }).dispatchEvent("keydown", { key: "Enter" });
  await page.locator(".gn-gpanel").getByText("Vortex Venom 3 MOA").waitFor();
  await page.locator(".gn-gnode[data-type=discipline]").first().waitFor();
  await shot(page, "phone-home-selected");
  await page.locator(".gn-gpanel").getByRole("button", { name: "Open", exact: true }).click();
  await page.getByText("••••••••").waitFor();
  await page.getByRole("button", { name: "All Guns" }).click();
  // log: compact rows with type filter
  await nav(page, "Log");
  await page.getByRole("heading", { name: /Log/ }).waitFor();
  const rows0 = await page.locator(".gn-logrow").count();
  await filter(page, (f) => choose(f, "Type", "cleaning"));
  assert.ok((await page.locator(".gn-logrow").count()) < rows0 && (await page.locator('.gn-logrow[data-kind="cleaning"]').count()) === (await page.locator(".gn-logrow").count()), "filter by type");
  await page.locator(".m-filterchips .m-chip", { hasText: "Cleaning" }).click();
  assert.equal(await page.locator(".gn-logrow").count(), rows0, "a tap on the chip clears the filter");
  await shot(page, "phone-log");
  // sessions: add one at the range, ammunition goes down, the gun's rounds go up
  await nav(page, "Armory", "Ammo");
  const stockOf = async (name) => Number((await page.getByRole("button", { name }).locator(".gn-stock b").textContent()).replace(/\D/g, ""));
  const stock0 = await stockOf(/Sellier/);
  await nav(page, "Armory", "Guns");
  const rounds0 = Number((await page.getByRole("button", { name: /CZ Shadow/ }).locator(".gn-rounds").textContent()).replace(/\D/g, ""));
  await nav(page, "Log");
  await page.locator(".m-headadd").click();
  await page.getByRole("dialog", { name: "Add to the Log" }).getByRole("button", { name: /^Session/ }).click();
  const ss = page.getByRole("dialog", { name: "Add Session" });
  await choose(ss, "Gun", { label: "CZ Shadow 2 OR · 9 mm Luger" });
  await ss.getByRole("button", { name: "30", exact: true }).click();
  await ss.getByLabel("Series 1").fill("91");
  await ss.getByRole("button", { name: "Add Series" }).click();
  await ss.getByLabel("Series 2").fill("93,5");
  await ss.getByText("Total 184.5 · 2 series").waitFor();
  await shot(page, "phone-add-session");
  await ss.getByRole("button", { name: "Save Session" }).click();
  await page.getByText("Session saved").waitFor();
  await shot(page, "phone-session-detail");
  await nav(page, "Armory", "Ammo");
  assert.equal(await stockOf(/Sellier/), stock0 - 30, "session books the ammunition out");
  await nav(page, "Armory", "Guns");
  assert.equal(Number((await page.getByRole("button", { name: /CZ Shadow/ }).locator(".gn-rounds").textContent()).replace(/\D/g, "")), rounds0 + 30, "rounds counted");
  await page.getByRole("button", { name: /CZ Shadow 2 OR/ }).click();
  await page.getByText("••••••••").waitFor();
  assert.equal(await page.getByText("XX000000").count(), 0, "serial hidden by default");
  await page.getByRole("button", { name: "Show Serial Number" }).click();
  await page.getByText("XX000000").waitFor();
  await shot(page, "phone-gun-detail");
  // link an existing accessory (the rifle scope) to this gun
  await page.getByRole("heading", { name: "Accessories" }).getByRole("button", { name: "Add" }).click();
  const acc = page.getByRole("dialog", { name: "Add Accessory" });
  await choose(acc, "Kind", "optic");
  await shot(page, "phone-accessory-existing");
  await acc.getByRole("listitem").filter({ hasText: "Vortex Viper" }).click();
  await page.getByText("Accessory linked").waitFor();
  await page.getByRole("button", { name: /Edit Vortex Viper/ }).waitFor();
  await page.getByRole("button", { name: "All Guns" }).click();
  await page.getByRole("button", { name: "Add Gun" }).last().click();
  const sheet = page.getByRole("dialog", { name: "Add Gun" });
  await sheet.getByLabel("Maker").fill("Testwerk");
  await sheet.getByLabel("Model").fill("T1");
  await sheet.getByLabel("Caliber").fill("9 mm Luger");
  await sheet.getByLabel("Notes").fill("Liegt im Tresor im Keller");
  await shot(page, "phone-add-gun");
  await sheet.getByRole("button", { name: "Add Gun" }).click();
  await sheet.getByText(/looks like it names a storage place/).waitFor();
  await sheet.getByLabel("Notes").fill("Trigger 1000 g");
  await sheet.getByRole("button", { name: "Add Gun" }).click();
  await page.getByRole("heading", { name: "Testwerk T1" }).waitFor();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByText("Gun deleted").waitFor();
  await page.locator(".m-snack-btn").click();
  await page.getByRole("heading", { name: "Testwerk T1" }).waitFor({ state: "detached" }).catch(() => {});
  await page.getByRole("button", { name: /Testwerk T1/ }).waitFor();          // back in the list after Undo
  // accessories: grouped by kind, product photo in the detail
  await nav(page, "Armory", "Accessories");
  await page.getByRole("heading", { name: /Accessories/ }).waitFor();
  await page.getByRole("button", { name: /Howard Leight Impact Sport/ }).click();
  await page.locator(".gn-photo img").first().waitFor();
  await shot(page, "phone-accessory");
  // ammunition: purchase 500 for 165,00 → stock rises, price per shot shown
  await nav(page, "Armory", "Ammo");
  await page.getByRole("button", { name: /Sellier/ }).click();
  const before = Number((await page.locator(".m-kpi b").first().textContent()).replace(/\D/g, ""));
  await page.getByRole("button", { name: "Purchase" }).click();
  const bs = page.getByRole("dialog", { name: "Book Purchase" });
  await bs.getByRole("button", { name: "500" }).click();
  await bs.getByLabel("Total Price (€)").fill("165,00");
  await bs.getByText(/per shot/).waitFor();
  await shot(page, "phone-book-purchase");
  await bs.getByRole("button", { name: "Book" }).click();
  await page.getByText("Booked", { exact: true }).waitFor();
  const after = Number((await page.locator(".m-kpi b").first().textContent()).replace(/\D/g, ""));
  assert.equal(after, before + 500);
  await page.getByRole("button", { name: "Count" }).click();
  const cs = page.getByRole("dialog", { name: "Count Stock" });
  await cs.getByLabel("Counted Rounds").fill(String(after - 3));
  await cs.getByText(/correction −3/).waitFor();
  await cs.getByRole("button", { name: "Book" }).click();
  await page.waitForFunction((n) => document.querySelector(".m-kpi b")?.textContent.replace(/\D/g, "") === String(n), after - 3);
  await shot(page, "phone-ammo-detail");
  // statistics: charts with table twins, maintenance
  await nav(page, "Statistics");
  await page.locator("svg.m-chart").first().waitFor();
  assert.ok(await page.locator("svg.m-chart[role=img][aria-label]").count() >= 3, "charts with description");
  await shot(page, "phone-stats");
  await page.getByText("Show as Table").first().click();
  await page.locator(".gn-twin[open] table").waitFor();
  // log a service on the rifle (interval 1000): meter text changes
  await nav(page, "Armory", "Guns");
  await page.getByRole("button", { name: /Schmeisser/ }).click();
  await page.getByRole("button", { name: "Log Service" }).click();
  await page.getByRole("dialog", { name: "Log Service" }).getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText(/^0 of 1,000 rounds/).waitFor();
  await ctx.close();

  // ── phone, writer: targets (sample overlay, detail, evaluate a generated photo) ──
  ({ ctx, page } = await run({ width: 390, height: 844 }, "phone-targets", "&tab=targets"));
  await page.getByRole("heading", { name: /Evaluated Targets/ }).waitFor();
  await page.locator(".gn-overlay svg.m-target").waitFor();
  await shot(page, "phone-targets");
  const targets0 = await page.locator(".gn-targetcard").count();
  await page.locator(".gn-targetcard").first().click();
  await page.getByText("Group Centre").first().waitFor();
  await shot(page, "phone-target-detail");
  await page.getByRole("button", { name: "All Targets" }).click();
  // a photo of a 25 m precision target, rotated and sheared (affine), with 6 holes (mm, y up)
  const HOLES = [[4, -6], [-35, 20], [60, -15], [-90, -70], [130, 40], [10, 160]];
  const A = { a: 1.55, b: 0.22, c: 0.12, d: 1.45, e: 640, f: 470 };     // canvas = A · (x, −y) + (e, f)
  const P = (x, y) => ({ x: A.a * x + A.c * -y + A.e, y: A.b * x + A.d * -y + A.f });
  const png = await page.evaluate(({ A, HOLES }) => {
    const c = document.createElement("canvas"); c.width = 1300; c.height = 960;
    const g = c.getContext("2d");
    g.fillStyle = "#6e6e6e"; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(A.a, A.b, A.c, A.d, A.e, A.f);
    g.fillStyle = "#f3f1ea"; g.fillRect(-260, -260, 520, 520);
    g.fillStyle = "#151515"; g.beginPath(); g.arc(0, 0, 100, 0, 7); g.fill();
    for (let r = 25; r <= 250; r += 25) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.lineWidth = 0.5; g.strokeStyle = r <= 100 ? "#d8d8d8" : "#222"; g.stroke(); }
    for (const [x, y] of HOLES) { g.beginPath(); g.arc(x, -y, 4.6, 0, 7); g.fillStyle = Math.hypot(x, y) < 100 ? "#8c8c8c" : "#4a4a4a"; g.fill(); }
    return c.toDataURL("image/png").split(",")[1];
  }, { A, HOLES });
  await page.getByRole("button", { name: "Evaluate Target" }).first().click();
  await page.getByText("Step 1 of 3").waitFor();
  await shot(page, "phone-target-setup");
  await page.locator(".gn-editsetup input[type=file]").nth(1).setInputFiles({ name: "target.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByText("Step 2 of 3").waitFor();
  const cv = page.locator("canvas.gn-markcanvas");
  const box = await cv.boundingBox();
  for (const [x, y] of [[0, 100], [100, 0], [0, -100], [-100, 0]]) {       // edge of the black: top, right, bottom, left
    const q = P(x, y);
    await page.mouse.click(box.x + q.x * box.width / 1300, box.y + q.y * box.height / 960);
  }
  await page.getByText("Check that the drawn rings sit").waitFor();
  await shot(page, "phone-target-mark");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByText("Step 3 of 3").waitFor();
  await page.getByRole("button", { name: "Suggest Hits" }).click();
  await page.getByRole("button", { name: "Accept All" }).waitFor();
  await shot(page, "phone-target-suggest");
  await page.getByRole("button", { name: "Accept All" }).click();
  const hits = Number(await page.locator(".gn-editkpis .m-kpi").nth(2).locator("b").textContent());
  assert.equal(hits, HOLES.length, "every hole suggested and accepted");
  // add one by tapping on the vector target, then delete it again
  const sv = await page.locator("svg.gn-editsvg").boundingBox();
  await page.locator("svg.gn-editsvg").click({ position: { x: sv.width * 0.8, y: sv.height * 0.2 } });
  assert.equal(Number(await page.locator(".gn-editkpis .m-kpi").nth(2).locator("b").textContent()), HOLES.length + 1);
  await page.getByRole("button", { name: "Delete Hit" }).click();
  // zoom in (0.13.0): two hits less than a gauge apart, then drag the second one, pan, reset
  {
    const count = async () => Number(await page.locator(".gn-editkpis .m-kpi").nth(2).locator("b").textContent());
    const ed = page.locator("svg.gn-editsvg"), width = () => ed.evaluate((el) => el.viewBox.baseVal.width);
    const w0 = await width();
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Zoom In" }).click();
    assert.ok(Math.abs(w0 / await width() - 1.5 ** 4) < 0.01, "zoomed in");
    await ed.scrollIntoViewIfNeeded();
    const b = await ed.boundingBox(), px = b.width / await width(), cx = b.x + b.width * 0.7, cy = b.y + b.height * 0.7;
    await page.mouse.click(cx, cy);
    await page.mouse.click(cx + 6 * px, cy);
    assert.equal(await count(), HOLES.length + 2, "hits 6 mm apart are two hits");
    await shot(page, "phone-target-zoom");
    const last = () => ed.locator(`[data-i="${HOLES.length + 1}"]`).evaluate((c) => Number(c.getAttribute("cx")));
    const x0 = await last();
    await page.mouse.move(cx + 6 * px + 5, cy); await page.mouse.down(); await page.mouse.move(cx + 3 * px + 5, cy, { steps: 6 }); await page.mouse.up();
    assert.ok(Math.abs(x0 - await last() - 3) < 0.3, "the dragged hit moves with the pointer, without a jump");
    const v0 = await ed.getAttribute("viewBox");
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 80, b.y + 60, { steps: 4 }); await page.mouse.up();
    assert.notEqual(await ed.getAttribute("viewBox"), v0, "dragging beside a hit moves the view");
    assert.equal(await count(), HOLES.length + 2);
    for (let i = 0; i < 2; i++) { await page.locator(".gn-hitlist").evaluate((el) => { el.closest("details").open = true; }); await page.getByRole("button", { name: `Delete hit ${HOLES.length + 2 - i}`, exact: true }).click(); }
    await page.getByRole("button", { name: "Reset View" }).click();
    assert.equal(await width(), w0);
  }
  await page.getByRole("button", { name: "Save Target" }).click();
  await page.getByRole("button", { name: "Edit Hits" }).waitFor();
  await shot(page, "phone-target-saved");
  await page.getByRole("button", { name: "All Targets" }).click();
  assert.equal(await page.locator(".gn-targetcard").count(), targets0 + 1);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("canvas")].filter((c) => c.width > 1).length), 0, "no photo canvas left");
  await ctx.close();

  // ── desktop, German, read-only ──
  ({ ctx, page } = await run({ width: 1280, height: 860 }, "desktop", "&role=read"));
  await page.evaluate(() => { localStorage.setItem("np-lang", "de"); });
  await page.reload();
  await page.getByText("Nur Lesen").first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Waffe hinzufügen" }).count(), 0, "no add button for readers");
  await shot(page, "desktop-de-home");
  await nav(page, "Waffenkammer", "Waffen");
  await page.getByRole("button", { name: /Schmeisser/ }).click();
  assert.equal(await page.getByRole("button", { name: "Bearbeiten", exact: true }).count(), 0, "no edit for readers");
  await shot(page, "desktop-de-readonly");
  await ctx.close();

  // ── desktop dark, writer: edit sheet ──
  ({ ctx, page } = await run({ width: 1280, height: 860 }, "desktop-dark"));
  await page.evaluate(() => { localStorage.setItem("theme-mode", "dark"); localStorage.setItem("np-lang", "en"); });
  await page.reload();
  await shot(page, "desktop-dark-home");
  await nav(page, "Armory", "Guns");
  await page.getByRole("button", { name: /CZ Shadow/ }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await shot(page, "desktop-dark-edit");
  await page.keyboard.press("Escape");
  await nav(page, "Statistics");
  await page.locator("svg.m-chart").first().waitFor();
  await shot(page, "desktop-dark-stats");
  await nav(page, "Statistics", "Evaluated Targets");
  await nav(page, "Log");
  await page.locator(".gn-logrow").first().waitFor();
  await shot(page, "desktop-dark-log");
  await nav(page, "Statistics", "Evaluated Targets");
  await page.locator(".gn-targetcard").first().click();
  await page.getByText("Group Centre").first().waitFor();
  await shot(page, "desktop-dark-target");
  await ctx.close();
  assert.deepEqual(errors, []);
  // ── phone, writer: target library and drills ──
  ({ ctx, page } = await run({ width: 390, height: 844 }, "phone-lib", "&tab=library"));
  await page.getByText(/38 of 38 target types/).waitFor();
  await filter(page, (f) => choose(f, "Rulebook", "ipsc"));
  assert.equal(await page.locator(".gn-libcard").count(), 3);
  await page.locator(".gn-libcard", { hasText: "IPSC Target (Classic)" }).click();
  await page.getByText("Reference only: this face cannot be evaluated.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Evaluate with this Target" }).count(), 0);
  await shot(page, "phone-ref-target");
  await page.getByRole("button", { name: "Target Library" }).click();
  await filter(page, (f) => choose(f, "Rulebook", "issf"));
  assert.equal(await page.locator(".gn-libcard").count(), 6);
  await page.locator(".gn-libcard", { hasText: "Precision Pistol" }).click();
  await page.getByText("Used in Disciplines").first().waitFor();
  await shot(page, "phone-target-type");
  await nav(page, "Library", "Disciplines");
  await page.click(`${VIEW}filter]`);
  await page.locator(".m-filtersheet").getByRole("button", { name: "Bundeswehr", exact: true }).click();
  await page.getByText(/56 of 56 exercises/).waitFor();
  await filter(page, (f) => choose(f, "Exercise Type", "wue"));
  await page.getByText("Schützenschnur (Marksmanship Lanyard)").waitFor();
  await page.locator(".gn-dcode", { hasText: /^P-S-2$/ }).click();
  const ex = page.getByRole("dialog", { name: "P-S-2" });
  await ex.getByText("alle Scheiben getroffen").waitFor();
  await shot(page, "phone-bw-exercise");
  await ex.getByRole("button", { name: "Open in the Target Library" }).click();
  await page.getByRole("heading", { name: /Nr\. 7/ }).waitFor();
  await nav(page, "Library", "Drills");
  await page.getByRole("heading", { name: "Drills" }).waitFor();
  await filter(page, (f) => choose(f, "Category", "dry"));
  assert.ok((await page.locator(".gn-drow").count()) >= 3);
  await filter(page, (f) => choose(f, "Category", ""));
  await page.getByRole("button", { name: /^Bill Drill/ }).click();
  const dr = page.getByRole("dialog", { name: "Bill Drill" });
  await dr.getByRole("button", { name: "Start", exact: true }).click();
  await dr.getByText("Go", { exact: true }).waitFor({ timeout: 6000 });
  await dr.getByRole("button", { name: "Stop", exact: true }).click();
  await dr.getByText(/Stopped at/).waitFor();
  await shot(page, "phone-drill");
  await dr.getByRole("button", { name: "Log as Session" }).click();
  const ls = page.getByRole("dialog", { name: "Add Session" });
  assert.equal(await ls.getByLabel("Discipline").inputValue(), "Bill Drill");
  await ctx.close();

  // ── desktop: accessory details and ammunition ballistics (0.10.0) ──
  ({ ctx, page } = await run({ width: 1280, height: 860 }, "details", "#/accessories/a_sample0004"));
  await page.getByText("Shot Count").waitFor();
  await page.getByRole("button", { name: "Mark as Maintained" }).waitFor();
  await shot(page, "desktop-accessory-details");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const af = page.getByRole("dialog", { name: /Accessory/ });
  await choose(af, "Kind", "safe");
  await af.getByRole("button", { name: /^Security Class/ }).waitFor();
  await af.getByLabel("Every (Months)").waitFor();
  await shot(page, "desktop-accessory-form");
  await page.keyboard.press("Escape");
  await page.goto(`${base}?mock=1#/ammo/m_sample0001`);
  await page.getByRole("heading", { name: "Ballistics", exact: true }).waitFor();
  await page.getByText(/52[0-9] J|50[0-9] J|49[0-9] J/).first().waitFor();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const mf = page.getByRole("dialog", { name: "Edit Ammunition" });
  await mf.getByText("Ballistics (optional)").waitFor();
  await mf.getByLabel(/Muzzle Velocity \(Measured\)/).fill("380");
  await mf.getByText(/Muzzle Energy: 58[0-9] J/).waitFor();
  await shot(page, "desktop-ammo-ballistics");
  await mf.getByLabel(/Muzzle Velocity \(Maker\)/).fill("9000");
  await mf.getByRole("button", { name: "Save" }).click();
  await mf.getByText(/value out of range/).waitFor();
  await ctx.close();

  // ── view tools on every page: tabs level with the title, sort, group, collapse; full screen on Home (0.12.0) ──
  ({ ctx, page } = await run({ width: 1280, height: 860 }, "view"));
  await page.locator(".gn-gnode[data-type=gun]").first().waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + document.querySelector(".m-herospace").offsetHeight + 1), "Home fits the window (below the hero image)");
  await page.getByRole("button", { name: "Full Screen", exact: true }).click();
  await page.locator(".gn-glayout[data-full]").waitFor();
  await page.waitForTimeout(400);
  const fb = await page.locator(".gn-glayout").boundingBox();
  assert.deepEqual([fb.x, fb.y, fb.width], [0, 0, 1280], "the graph fills the window");
  await page.locator(".gn-gstage .m-subnav").getByRole("button", { name: "Drills" }).click();      // the focus tabs stay
  await page.locator(".gn-gnode[data-type=drill]").first().waitFor();
  await page.locator(".gn-gstage .m-subnav").getByRole("button", { name: "Guns" }).click();
  await page.locator(".gn-gnode[data-type=gun]").first().waitFor();
  await page.locator(".gn-gnode[data-type=gun]", { hasText: "CZ Shadow" }).dispatchEvent("keydown", { key: "Enter" });
  await page.locator(".gn-gnode[data-type=discipline]").first().waitFor();
  await page.waitForTimeout(1200);
  await shot(page, "desktop-home-full");
  await page.locator(".gn-glink", { hasText: "Pistole bis 9 mm" }).first().click();
  await page.locator(".gn-gpanel").getByRole("button", { name: "Open", exact: true }).click();
  await page.locator(".gn-layer").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".gn-layer").waitFor({ state: "detached" });
  assert.equal(await page.locator(".gn-glayout[data-full]").count(), 1, "Escape closes the sheet first");
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector(".gn-glayout[data-full]") && !document.fullscreenElement);
  assert.ok(await page.locator(".gn-home").isVisible(), "Back leaves full screen, not the page");
  assert.equal(await page.locator("[inert]").count(), 0);
  await page.getByRole("button", { name: "Full Screen", exact: true }).click();
  await page.locator(".gn-gpanel .gn-glink", { hasText: "CZ Shadow" }).first().click();
  await page.locator(".gn-gpanel").getByRole("button", { name: "Open", exact: true }).click();
  await page.getByText("••••••••").waitFor();
  await page.waitForFunction(() => !document.fullscreenElement && !document.body.classList.contains("gn-locked"));   // Open leaves full screen
  for (const id of ["sessions", "guns", "ammo", "accessories", "library", "disciplines", "drills", "targets"]) {
    await page.goto(`${base}?mock=1&n=${id}#/${id}`);
    await page.locator(".m-fold").first().waitFor();
    const mid = (b) => b.y + b.height / 2;
    if (id !== "sessions") {
      const tabs = await page.locator(".m-subnav").boundingBox(), title = await page.locator(".m-pagehead h2").boundingBox(), card = await page.locator(".m-fold").first().boundingBox();
      assert.ok(Math.abs(mid(tabs) - mid(title)) <= 2, `${id}: tabs level with the title`);
      assert.ok(card.y - tabs.y - tabs.height >= 24, `${id}: room below the tabs`);
    }
    const n = await page.locator(".m-fold").count();
    await page.locator(".m-foldtoggle").first().click();
    assert.equal(await page.locator('.m-fold[data-open="false"]').count(), 1, `${id}: one group collapses`);
    if (n > 1) await page.click(".m-viewfold");
    assert.equal(await page.locator('.m-fold[data-open="false"]').count(), n, `${id}: Collapse All`);
    await page.reload();
    await page.locator(".m-fold").first().waitFor();
    assert.equal(await page.locator('.m-fold[data-open="false"]').count(), n, `${id}: kept after a reload`);
    await page.click(".m-viewfold");
    for (const [which, end] of [["sort", 0], ["group", 0]]) {
      await page.click(`${VIEW}${which}]`);
      const vals = await page.locator(".m-menu-item[data-v]").evaluateAll((l) => l.map((x) => x.dataset.v));
      await page.keyboard.press("Escape");
      for (const v of [...vals.slice(1), vals[end]]) {
        await menu(page, which, v);
        if (which === "group") assert.equal(await page.locator(".m-fold").count() > 0, v !== "none", `${id}: group by ${v}`);
      }
    }
  }
  await ctx.close();
  assert.deepEqual(errors, []);

  console.log(`ok: e2e (${OUT})`);
} finally {
  await browser.close();
  server.close();
}
