// Other assets next to the bank accounts (pure, tested): digital (stocks, crypto, NFTs …) and physical (real
// estate, land, gold, jewelry …). An asset keeps the values the user entered as a list of { date, value }, so the
// newest one counts and the older ones draw the curve. Money is whole cents; only the quantity is a decimal number.
import { balanceSeries, mainCurrency } from "./stats.js";
import { addMonths, monthOf } from "./dates.js";

/** [id, group, label, icon, usual unit]; ids are checked by money-api/validate.mjs (ASSET_TYPES). */
export const ASSET_TYPES = [
  ["stock", "digital", "Stocks", "trend", "shares"],
  ["fund", "digital", "Funds and ETFs", "chart", "shares"],
  ["bond", "digital", "Bonds", "file", ""],
  ["crypto", "digital", "Crypto", "coin", "coins"],
  ["nft", "digital", "NFTs", "image", ""],
  ["digital", "digital", "Other Digital Assets", "box", ""],
  ["realestate", "physical", "Real Estate", "home", "m²"],
  ["land", "physical", "Land", "map", "m²"],
  ["metal", "physical", "Gold and Precious Metals", "bars", "g"],
  ["jewelry", "physical", "Jewelry", "gem", ""],
  ["watch", "physical", "Watches", "watch", ""],
  ["vehicle", "physical", "Vehicles", "car", ""],
  ["art", "physical", "Art and Collectibles", "image", ""],
  ["physical", "physical", "Other Physical Assets", "box", ""],
].map(([id, group, label, icon, unit]) => ({ id, group, label, icon, unit }));
const BY_ID = new Map(ASSET_TYPES.map((x) => [x.id, x]));
export const assetType = (id) => BY_ID.get(id) || BY_ID.get("physical");
export const UNITS = ["", "shares", "coins", "pieces", "g", "kg", "oz", "m²", "ha"];

/** "1.234,5" (de) / "1,234.5" (en) → number, or null. Any number of decimals (coins need them), never negative. */
export function parseQuantity(text, lang = "en") {
  const s = String(text ?? "").replace(/\s+/g, "");
  const re = lang === "de" ? /^(\d{1,3}(?:\.\d{3})+|\d+)?(?:,(\d+))?$/ : /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d+))?$/;
  const m = re.exec(s);
  if (!s || !m || (m[1] === undefined && m[2] === undefined)) return null;
  const n = Number(`${(m[1] || "0").replace(/[.,]/g, "")}.${m[2] || "0"}`);
  return Number.isFinite(n) ? n : null;
}
/** Number → text for a field, without grouping. */
export function quantityToInput(n, lang = "en", digits = 10) {
  if (n == null) return "";
  return new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: digits }).format(n).replace(".", lang === "de" ? "," : ".");
}

export const latest = (a) => a.values[a.values.length - 1];
/** Quantity × price per unit in whole cents. */
export const totalOf = (qty, price) => Math.round(Number((qty * price * 100).toPrecision(15)));

/** Values with `value` set on `date` (replaces that day's entry), oldest first. */
export const withValue = (values, date, value) => [...(values || []).filter((v) => v.date !== date), { date, value }].sort((a, b) => a.date.localeCompare(b.date));

/** Gain or loss against the purchase price: { diff, ratio } or null without one. */
export function change(a) {
  if (a.cost == null) return null;
  const diff = latest(a).value - a.cost;
  return { diff, ratio: a.cost ? diff / a.cost : null };
}

/** Every asset of the documents with its group, current value and where it is stored. */
export function listAssets(vaults) {
  return Object.values(vaults || {}).flatMap((d) => Object.values(d.assets || {}).map((a) => ({ ...a, group: assetType(a.type).group, value: latest(a).value, asOf: latest(a).date, vault: d.id })));
}

/** Sum per type, biggest first: [{ cat (type id), total, share, count }]. */
export function byType(list) {
  const map = new Map();
  for (const a of list) { const x = map.get(a.type) || { cat: a.type, total: 0, count: 0 }; x.total += a.value; x.count++; map.set(a.type, x); }
  const sum = list.reduce((s, a) => s + a.value, 0);
  return [...map.values()].map((x) => ({ ...x, share: sum ? x.total / sum : 0 })).sort((a, b) => b.total - a.total || a.cat.localeCompare(b.cat));
}

/** What an asset was worth over time: its stored values, before them the purchase price when it is known. */
export const assetSteps = (a) => (a.cost != null && a.bought && a.bought < a.values[0].date ? [{ date: a.bought, value: a.cost }, ...a.values] : a.values);
/** Its value on a day: the last one known by then, 0 before it was bought. */
export const valueAt = (a, date) => assetSteps(a).filter((v) => v.date <= date).pop()?.value || 0;

/** Total value over time [{ date, balance }]: each asset counts from its purchase (or first value) with its last known value. */
export function assetSeries(list) {
  const dates = [...new Set(list.flatMap((a) => assetSteps(a).map((v) => v.date)))].sort();
  return dates.map((date) => ({ date, balance: list.reduce((sum, a) => sum + valueAt(a, date), 0) }));
}

/** Gain or loss against the purchase prices over time [{ date, balance }]; assets without a price are left out. */
export function gainSeries(list) {
  const paid = list.filter((a) => a.cost != null);
  return assetSeries(paid).map((p) => ({ date: p.date, balance: p.balance - paid.reduce((s, a) => s + (assetSteps(a)[0].date <= p.date ? a.cost : 0), 0) }));
}

/**
 * History behind wealth(): the value of accounts, digital and physical assets at the end of each month, from the first
 * booking on (without accounts: from the first value of an asset), [{ ym, accounts, digital, physical, total }].
 */
export function wealthHistory(docs, vaults) {
  const { currency } = wealth(docs, vaults);
  const same = (d) => d.currency === currency;
  const list = listAssets(Object.fromEntries(Object.entries(vaults || {}).filter(([, d]) => same(d))));
  const bank = balanceSeries(Object.values(docs || {}).filter(same)).points;
  const all = assetSeries(list);
  const first = (bank[0] || all[0])?.date, last = [bank[bank.length - 1]?.date, all[all.length - 1]?.date].filter(Boolean).sort().pop();
  if (!first) return [];
  const out = [];
  for (let ym = monthOf(first); ym <= monthOf(last); ym = monthOf(addMonths(`${ym}-01`, 1))) {
    const end = `${ym}-31`, sum = (g) => list.filter((a) => a.group === g).reduce((s, a) => s + valueAt(a, end), 0);
    const accounts = bank.filter((p) => p.date <= end).pop()?.balance || 0, digital = sum("digital"), physical = sum("physical");
    out.push({ ym, accounts, digital, physical, total: accounts + digital + physical });
  }
  return out;
}

/**
 * Everything together, independent of period and filters: newest balance of every bank account plus the assets.
 * Other currencies are left out and named in `skipped`.
 */
export function wealth(docs, vaults) {
  const banks = Object.values(docs || {}), boxes = Object.values(vaults || {}).filter((v) => Object.keys(v.assets || {}).length);
  const { currency } = mainCurrency(banks.length ? banks : boxes);
  const same = (d) => d.currency === currency;
  const used = banks.filter(same);
  const series = balanceSeries(used);
  const accounts = series.points[series.points.length - 1]?.balance || 0;
  const list = listAssets(Object.fromEntries(boxes.filter(same).map((d) => [d.id, d])));
  const sum = (g) => list.filter((a) => a.group === g).reduce((s, a) => s + a.value, 0);
  const digital = sum("digital"), physical = sum("physical");
  return { currency, accounts, digital, physical, total: accounts + digital + physical, accountCount: used.length,
    digitalCount: list.filter((a) => a.group === "digital").length, physicalCount: list.filter((a) => a.group === "physical").length,
    estimated: series.estimated, skipped: [...banks, ...boxes].filter((d) => !same(d)) };
}
