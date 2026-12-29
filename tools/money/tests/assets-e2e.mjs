// Browser run through the Assets section and the Total Wealth card with ?mock=1:
//   NODE_PATH=$(npm root -g) node tools/money/tests/assets-e2e.mjs [--shots DIR]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import assert from "node:assert/strict";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const { chromium } = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/tools/money/index.html`;
const browser = await chromium.launch();
const errors = [];
async function open(query, { width = 1280, height = 900, lang = "en", theme = "light" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(([l, th]) => { localStorage.setItem("np-lang", l); localStorage.setItem("theme-mode", th); }, [lang, theme]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}${query}`);
  return page;
}
const shot = async (page, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `assets-${name}.png`), fullPage: true }); } };
const cents = (s) => Number(s.replace(/[^\d−-]/g, "").replace("−", "-"));
const sum = async (page) => cents(await page.locator(".mn-wealthsum").textContent());
const noOverflow = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling");

try {
  const page = await open("?mock=1");
  await page.waitForSelector(".mn-wealth");
  const before = await sum(page);
  const parts = await page.locator(".mn-wealthpart b").allTextContents();
  assert.equal(parts.map(cents).reduce((a, b) => a + b), before, "the three parts add up");
  await shot(page, "overview");

  // jump to the digital ones, Back returns
  await page.click(".mn-wealthpart[data-part='digital']");
  await page.waitForSelector(".mn-assetrow");
  assert.equal(await page.locator(".mn-assetrow").count(), 4);
  assert.match(page.url(), /#\/assets\/digital$/);
  await page.goBack();
  await page.waitForSelector(".mn-wealth");

  // add: quantity × price fills the value
  await page.click(".mn-center .m-tab[data-tab='assets']");
  await page.click(".m-subnav button:has-text('All')");
  assert.equal(await page.locator(".mn-assetrow").count(), 7);
  await shot(page, "list");
  await page.click(".m-headadd");
  const field = (label) => page.locator(`[data-assetform] input[aria-label='${label}']`);
  await page.click("[data-assetform] button[type=submit]");
  assert.match(await page.locator("[data-assetform] [role=alert]").textContent(), /needs a name/);
  await field("Name").fill("Silver Coins");
  await field("Quantity").fill("20");
  await field("Price per Unit").fill("30.5");
  assert.equal(await field("Current Value").inputValue(), "610.00");
  await field("Purchase Price").fill("500");
  await shot(page, "form");
  await page.click("[data-assetform] button[type=submit]");
  await page.waitForSelector(".mn-assetrow:has-text('Silver Coins')");
  assert.match(await page.locator(".mn-assetrow:has-text('Silver Coins')").textContent(), /€610\.00.*\+€110\.00 \(\+22 %\)/);

  // a new value keeps the old one in the history
  await page.click(".mn-assetrow:has-text('Gold Bars')");
  await field("Current Value").fill("12,000");
  assert.equal(await field("Price per Unit").inputValue(), "120");
  await page.click("[data-assetform] button[type=submit]");
  await page.click(".mn-assetrow:has-text('Gold Bars')");
  assert.match(await page.locator("[data-assetform] summary").textContent(), /3 stored values/);
  await page.click(".mn-assetdel");
  await page.click("[data-assetform] button:has-text('Delete Asset')");
  await page.waitForSelector(".mn-assetrow:has-text('Gold Bars')", { state: "detached" });

  // the start screen follows: + 610 silver − 11,650 gold
  await page.click(".mn-center .m-tab[data-tab='overview']");
  assert.equal(await sum(page), before + 61000 - 1165000);

  // search, sort, share
  await page.click(".mn-center .m-tab[data-tab='assets']");
  await page.click(".m-hsearch-btn"); await page.fill(".m-hsearch-input", "bitcoin");
  await page.waitForFunction(() => document.querySelectorAll(".mn-assetrow").length === 1);
  await page.fill(".m-hsearch-input", "");
  await page.waitForFunction(() => document.querySelectorAll(".mn-assetrow").length === 7);
  await page.click(".m-viewbar button:has-text('Share')");
  await page.click(".mn-share form button[type=submit]");
  await page.waitForSelector(".mn-share .mn-rulerm");
  await page.keyboard.press("Escape");

  // owner: the group menu, a new name is offered again
  await page.click(".mn-assetrow:has-text('Bitcoin')");
  await page.fill("[data-assetform] .m-tags-input", "Robin"); await page.keyboard.press("Enter");
  await page.click("[data-assetform] button[type=submit]");
  assert.match(await page.locator(".mn-assetrow:has-text('Bitcoin')").textContent(), /Dennis, Robin/);
  await page.click(".m-viewbtn[data-view=group]"); await page.click(".m-menu-item[data-v=owner]");
  await page.waitForSelector(".m-foldname:text-is('Dennis, Robin')");
  await page.click(".m-viewbtn[data-view=group]"); await page.click(".m-menu-item[data-v=type]");

  // colors: a type looks the same in every tab
  const color = (name) => page.locator(`.mn-catbtn:has-text('${name}') .mn-sw`).getAttribute("class");
  const jewelry = await color("Jewelry");
  await page.click(".m-subnav button:has-text('Physical')");
  assert.equal(await color("Jewelry"), jewelry);
  await page.click(".mn-center .m-tab[data-tab='accounts']");
  await page.click(".mn-acct:has-text('Checking') button:has-text('Edit')");
  await page.click(".mn-acctform .m-tags-input");
  await page.click(".m-menu-item[role=option]:has-text('Robin')");
  await page.keyboard.press("Escape");
  await page.click(".mn-acctform button[type=submit]");
  await page.waitForSelector(".mn-acct:has-text('Checking') .mn-ownertag:has-text('Dennis, Robin')");

  // a click on an account box shows only its bookings, until the tab is left
  await page.click(".mn-acct:has-text('Savings') .mn-acctbal");
  await page.waitForSelector(".mn-tx-table");
  assert.match(await page.locator(".mn-count").textContent(), /^14 bookings/);
  await shot(page, "account-bookings");
  await page.click(".mn-center .m-tab[data-tab='accounts']");
  await shot(page, "accounts");

  // alerts: summary line and bell open the same dialog
  await page.click(".mn-center .m-tab[data-tab='overview']");
  assert.equal(await page.locator(".mn-alertline").textContent(), "1 High Booking, 1 Double Booking, 1 Price Increase, 1 Notification");
  await page.click(".mn-alertline");
  assert.equal(await page.locator(".mn-alert").count(), 4);
  await shot(page, "alerts");
  await page.click(".mn-alert:has-text('Bank Fee') button:has-text('In Order')");
  await page.waitForFunction(() => document.querySelectorAll(".mn-alert").length === 3);
  await page.click(".mn-alerts .mn-hist summary"); await page.click(".mn-alerts .mn-hist button");
  await page.waitForFunction(() => document.querySelectorAll(".mn-alert").length === 4);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".mn-alerts", { state: "detached" });
  await page.click(".mn-bell");
  await page.click(".mn-alert:has-text('Double Charge') button:has-text('Show Bookings')");
  await page.waitForSelector(".mn-tx-table");
  assert.equal(await page.locator(".mn-alerts").count(), 0);

  // nobody has anything yet: the first asset makes the document
  const fresh = await open("?mock=1&state=empty#/assets");
  await fresh.click(".mn-empty button");
  await fresh.fill("[data-assetform] input[aria-label='Name']", "Plot"); await fresh.fill("[data-assetform] input[aria-label='Current Value']", "5000");
  await fresh.click("[data-assetform] button[type=submit]");
  await fresh.click(".mn-center .m-tab[data-tab='overview']");
  assert.equal(await sum(fresh), 500000);

  // phone, German, dark: amounts with a comma
  const phone = await open("?mock=1", { width: 390, height: 844, lang: "de", theme: "dark" });
  await phone.waitForSelector(".mn-wealth"); await noOverflow(phone); await shot(phone, "phone-overview");
  await phone.click(".mn-wealthpart[data-part='physical']");
  await phone.waitForSelector(".mn-assetrow"); await noOverflow(phone); await shot(phone, "phone-list");
  await phone.click(".mn-assetrow:has-text('Gold Bars')");
  await phone.fill("[data-assetform] input[aria-label='Aktueller Wert']", "12.345,67");
  await noOverflow(phone); await shot(phone, "phone-form");
  await phone.click("[data-assetform] button[type=submit]");
  await phone.waitForSelector(".mn-assetrow:has-text('12.345,67 €')");
  assert.deepEqual(errors, []);
  console.log("assets e2e ok");
} finally { await browser.close(); server.close(); }
