// Checks for what the browser sends. The server never trusts the client's shape: every transaction is
// re-validated, and fields are cut to length, so a broken or hostile client cannot corrupt an account.

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const str = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validIso = (s) => { if (!ISO.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

// "assets" is not a bank account: it holds a person's other assets (stocks, crypto, real estate, gold …), with
// the same owner, shares, versions and backups as an account.
export const KINDS = ["giro", "savings", "card", "depot", "assets"];
export const ASSET_TYPES = ["stock", "fund", "bond", "crypto", "nft", "digital", "realestate", "land", "metal", "jewelry", "watch", "vehicle", "art", "physical"];
export const LIMITS = { txns: 100_000, statements: 2_000, rules: 1_000, dismissed: 5_000, assets: 2_000, values: 2_000 };

/** Who it belongs to: names only, several for something shared. Has nothing to do with access rights. */
const checkOwners = (list) => { if (!Array.isArray(list) || list.length > 10) throw new Error("Bad owners"); return [...new Set(list.map((n) => str(n, 40)).filter(Boolean))]; };

export function checkMeta(m, { partial = false } = {}) {
  if (!isObj(m)) throw new Error("Bad account");
  const out = {};
  if (!partial || m.name !== undefined) { out.name = str(m.name, 80); if (!out.name) throw new Error("The account needs a name"); }
  if (!partial || m.bank !== undefined) out.bank = str(m.bank, 40);
  if (!partial || m.kind !== undefined) { out.kind = KINDS.includes(m.kind) ? m.kind : "giro"; }
  if (!partial || m.currency !== undefined) { out.currency = /^[A-Z]{3}$/.test(m.currency) ? m.currency : "EUR"; }
  if (!partial || m.iban !== undefined) { out.iban = str(m.iban, 40).replace(/\s+/g, "").toUpperCase(); if (out.iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(out.iban)) throw new Error("That does not look like an IBAN"); }
  if (m.owners !== undefined) out.owners = checkOwners(m.owners);
  return out;
}

export function checkTxn(id, t, account) {
  if (!isObj(t) || t.id !== id || !/^[a-f0-9]{16}$/.test(id)) throw new Error("Broken booking entry");
  if (t.account !== account.id) throw new Error("Booking belongs to another account");
  if (!validIso(t.date) || (t.valuta && !validIso(t.valuta))) throw new Error("Booking with a bad date");
  if (!Number.isSafeInteger(t.amount)) throw new Error("Booking amounts must be whole cents");
  if (t.currency !== account.currency) throw new Error("Booking currency differs from the account");
  return {
    id, account: account.id, date: t.date, valuta: t.valuta || t.date, amount: t.amount, currency: account.currency,
    payee: str(t.payee, 160), purpose: str(t.purpose, 600), type: str(t.type, 80), iban: str(t.iban, 40), ref: str(t.ref, 80),
    src: str(t.src, 30), cat: t.cat ? str(t.cat, 40) : null, note: str(t.note, 300),
    ...(isObj(t.link) && t.link.id ? { link: { src: str(t.link.src, 20), id: str(t.link.id, 40), title: str(t.link.title, 120) } } : {}),
  };
}

export function checkAsset(id, a, today = new Date(Date.now() + 86400000).toISOString().slice(0, 10)) {
  if (!isObj(a) || a.id !== id || !/^[a-f0-9]{16}$/.test(id)) throw new Error("Broken asset entry");
  const name = str(a.name, 80);
  if (!name) throw new Error("The asset needs a name");
  if (!ASSET_TYPES.includes(a.type)) throw new Error("Unknown asset type");
  const cents = (v) => Number.isSafeInteger(v) && v >= 0;
  const day = (d) => validIso(d) && d <= today;   // one day of slack for time zones
  if (!Array.isArray(a.values) || !a.values.length || a.values.length > LIMITS.values) throw new Error("The asset needs a value");
  const byDate = new Map();
  for (const v of a.values) {
    if (!isObj(v) || !day(v.date) || !cents(v.value)) throw new Error("Asset values must be whole cents with a date that is not in the future");
    byDate.set(v.date, v.value);
  }
  if (a.qty != null && !(Number.isFinite(a.qty) && a.qty > 0 && a.qty <= 1e15)) throw new Error("Bad asset quantity");
  if (a.cost != null && !cents(a.cost)) throw new Error("Bad purchase price");
  if (a.bought && !day(a.bought)) throw new Error("Bad purchase date");
  return { id, type: a.type, name, qty: a.qty ?? null, unit: str(a.unit, 12), cost: a.cost ?? null, bought: a.bought || null, note: str(a.note, 300), owners: checkOwners(a.owners ?? []),
    values: [...byDate].map(([date, value]) => ({ date, value })).sort((x, y) => x.date.localeCompare(y.date)) };
}

export function checkData(body, account) {
  if (!isObj(body)) throw new Error("Bad data");
  if (!isObj(body.txns) || Object.keys(body.txns).length > LIMITS.txns) throw new Error("Bookings missing or too many");
  const txns = {};
  for (const [id, t] of Object.entries(body.txns)) txns[id] = checkTxn(id, t, account);
  const list = (x, max, what) => { if (x === undefined) return []; if (!Array.isArray(x) || x.length > max) throw new Error(`Bad ${what}`); return x; };
  const statements = list(body.statements, LIMITS.statements, "statements").map((s) => {
    if (!isObj(s)) throw new Error("Bad statement entry");
    const n = (v) => (Number.isSafeInteger(v) ? v : null);
    return { id: str(s.id, 40), at: str(s.at, 30), by: str(s.by, 60), format: str(s.format, 30), from: validIso(s.from) ? s.from : null, to: validIso(s.to) ? s.to : null,
      opening: n(s.opening), closing: n(s.closing), count: n(s.count) ?? 0, added: n(s.added) ?? 0, check: ["ok", "mismatch", "unchecked"].includes(s.check) ? s.check : "unchecked" };
  });
  const rules = list(body.rules, LIMITS.rules, "rules").map((r) => {
    if (!isObj(r) || !r.cat) throw new Error("Bad rule");
    return { id: str(r.id, 40), cat: str(r.cat, 40), match: str(r.match, 120).toLowerCase(), field: ["any", "payee", "purpose"].includes(r.field) ? r.field : "any", sign: ["any", "in", "out"].includes(r.sign) ? r.sign : "any" };
  });
  const customCats = list(body.categories, 100, "categories").map((c) => ({ id: str(c.id, 40), name: str(c.name, 40), color: str(c.color, 20) }));
  const dismissed = isObj(body.dismissed) ? Object.fromEntries(Object.entries(body.dismissed).slice(0, LIMITS.dismissed).map(([k, v]) => [str(k, 120), str(v, 30)])) : {};
  if (account.kind !== "assets") return { txns, statements, rules, categories: customCats, dismissed };
  if (!isObj(body.assets) || Object.keys(body.assets).length > LIMITS.assets) throw new Error("Assets missing or too many");
  const assets = Object.fromEntries(Object.entries(body.assets).map(([id, a]) => [id, checkAsset(id, a)]));
  return { txns, statements, rules, categories: customCats, dismissed, assets };
}
