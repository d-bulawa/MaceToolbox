import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSET_TYPES, assetSeries, byType, change, gainSeries, listAssets, parseQuantity, quantityToInput, totalOf, wealth, wealthHistory, withValue } from "../js/model/assets.js";
import { ASSET_TYPES as SERVER_TYPES } from "../../../money-api/validate.mjs";
import { SAMPLE_ASSETS } from "../js/data/sample.js";

const asset = (o) => ({ id: "a", type: "stock", name: "X", qty: null, unit: "", cost: null, bought: null, note: "", values: [{ date: "2026-01-01", value: 100 }], ...o });
const box = (assets, o = {}) => ({ id: "v", kind: "assets", currency: "EUR", assets: Object.fromEntries(assets.map((a, i) => [String(i), { ...a, id: String(i) }])), ...o });
const bank = (o = {}) => ({ id: "b", name: "Bank", currency: "EUR", txns: { t: { id: "t", date: "2026-02-01", amount: -2000 } }, statements: [{ to: "2026-02-28", closing: 50000 }], ...o });

test("client and server know the same asset types", () => {
  assert.deepEqual(ASSET_TYPES.map((x) => x.id).sort(), SERVER_TYPES.slice().sort());
});

test("quantities follow the language and keep small decimals", () => {
  assert.equal(parseQuantity("1.234,5", "de"), 1234.5);
  assert.equal(parseQuantity("0,00012345", "de"), 0.00012345);
  assert.equal(parseQuantity("1,234.5", "en"), 1234.5);
  assert.equal(parseQuantity(".5", "en"), 0.5);
  for (const bad of ["", "abc", "-1", "0,5", "1.2.3"]) assert.equal(parseQuantity(bad, "en"), null, bad);
  assert.equal(quantityToInput(0.00000001, "de"), "0,00000001");
  assert.equal(totalOf(3, 1.005), 302);
  assert.equal(totalOf(0.085, 82941.17647059), 705000);
});

test("one value per day, oldest first; gain against the purchase price", () => {
  const v = withValue([{ date: "2026-02-01", value: 2 }], "2026-01-01", 1);
  assert.deepEqual(withValue(v, "2026-02-01", 3), [{ date: "2026-01-01", value: 1 }, { date: "2026-02-01", value: 3 }]);
  assert.equal(change(asset({})), null);
  assert.deepEqual(change(asset({ cost: 80 })), { diff: 20, ratio: 0.25 });
  assert.equal(change(asset({ cost: 0 })).ratio, null);
});

test("types are summed and the curve carries the last known value on", () => {
  const list = listAssets({ v: box([asset({ cost: 50, bought: "2025-06-01" }), asset({ type: "land", values: [{ date: "2025-12-01", value: 300 }, { date: "2026-03-01", value: 400 }] })]) });
  assert.deepEqual(byType(list).map((x) => [x.cat, x.total, x.share]), [["land", 400, 0.8], ["stock", 100, 0.2]]);
  assert.deepEqual(assetSeries(list), [{ date: "2025-06-01", balance: 50 }, { date: "2025-12-01", balance: 350 }, { date: "2026-01-01", balance: 400 }, { date: "2026-03-01", balance: 500 }]);
});

test("total wealth: accounts + digital + physical, other currencies left out", () => {
  const v = box([asset({}), asset({ type: "metal", values: [{ date: "2026-01-01", value: 900 }] })]);
  const w = wealth({ b: bank() }, { v });
  assert.deepEqual([w.accounts, w.digital, w.physical, w.total, w.estimated], [50000, 100, 900, 51000, false]);
  const usd = wealth({ b: bank(), c: bank({ id: "c", name: "US", currency: "USD" }), d: bank({ id: "d" }) }, { v });
  assert.equal(usd.accounts, 100000);
  assert.deepEqual(usd.skipped.map((d) => d.name), ["US"]);
  assert.equal(wealth({}, { v: { ...v, currency: "CHF" } }).currency, "CHF");   // assets only
  assert.equal(wealth({}, {}).total, 0);
});

test("sample assets are valid for the server", async () => {
  const { checkAsset } = await import("../../../money-api/validate.mjs");
  for (const a of SAMPLE_ASSETS) assert.deepEqual(checkAsset(a.id, a, "2026-12-31"), a);
});

test("history of gain and wealth", () => {
  const a = asset({ cost: 80, bought: "2025-12-01", values: [{ date: "2026-01-01", value: 100 }, { date: "2026-03-01", value: 60 }] });
  assert.deepEqual(gainSeries([a, asset({ id: "b" })]).map((p) => p.balance), [0, 20, -20]);
  const h = wealthHistory({ b: bank() }, { v: box([a]) }), w = wealth({ b: bank() }, { v: box([a]) });
  assert.deepEqual(h.map((m) => m.ym), [...h.map((m) => m.ym)].sort());
  assert.equal(h.at(-1).total, w.total);
  assert.deepEqual(wealthHistory({}, {}), []);
});
