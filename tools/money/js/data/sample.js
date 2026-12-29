// Self-made sample data for ?mock=1, the online demo and the tests. Everything here is invented:
// made-up people, shops and example IBANs. No real data ever goes into this repository.

import { normalize, planImport } from "../model/txn.js";
import { addMonths, addDays, fromDate, toDate, monthOf } from "../model/dates.js";

export const SAMPLE_ACCOUNTS = [
  { id: "a_giro", name: "Checking (Sparkasse)", bank: "sparkasse", kind: "giro", currency: "EUR", iban: "DE89370400440532013000", opening: 184250, owners: ["Dennis"] },
  { id: "a_com", name: "Household (comdirect)", bank: "comdirect", kind: "giro", currency: "EUR", iban: "DE75512108001245126199", opening: 96000, owners: ["Dennis", "Alex"] },
  { id: "a_save", name: "Savings (comdirect)", bank: "comdirect", kind: "savings", currency: "EUR", iban: "DE02120300000000202051", opening: 1500000, owners: ["Alex"] },
];

/** Small deterministic random generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const pick = (r, list) => list[Math.floor(r() * list.length)];
const between = (r, a, b) => Math.round(a + r() * (b - a));

/** Rows for one month of the Checking account (plain objects like a parser returns them). */
function giroMonth(ym, r, { last = false } = {}) {
  const d = (day) => `${ym}-${String(day).padStart(2, "0")}`;
  const rows = [];
  const add = (day, amount, payee, purpose, type = "") => rows.push({ date: d(day), valuta: d(day), amount, payee, purpose, type });
  add(1, -98000, "Hausverwaltung Muster", `Miete ${ym.slice(5)}/${ym.slice(0, 4)}`, "DAUERAUFTRAG");
  add(2, -20000, "Eigenes Tagesgeld", "Sparrate", "DAUERAUFTRAG");
  add(3, -6200, "Stadtwerke Musterstadt", "Abschlag Strom Kundennr 4711", "LASTSCHRIFT");
  add(5, -3999, "NetzKom GmbH", "Internet Vertrag 90210", "LASTSCHRIFT");
  add(12, ym >= "2026-06" ? -1299 : -999, "StreamBox", "Abo StreamBox", "LASTSCHRIFT");
  add(15, -2990, "FitPlus Studio", "Mitgliedsbeitrag", "LASTSCHRIFT");
  add(28, 285000, "Beispiel GmbH", `Gehalt ${ym.slice(5)}/${ym.slice(0, 4)}`, "GEHALT");
  if (["01", "04", "07", "10"].includes(ym.slice(5))) add(1, -11840, "Muster Versicherung AG", "Hausrat Beitrag Quartal", "LASTSCHRIFT");
  if (ym.slice(5) === "03") add(10, -24000, "Muster Versicherung AG", "Haftpflicht Jahresbeitrag", "LASTSCHRIFT");
  if (ym.slice(5) === "06") add(4, -490, "Sparkasse Musterstadt", "Entgelt Kreditkarte", "ENTGELT");
  const n = between(r, 7, 10);
  for (let i = 0; i < n; i++) {
    const day = between(r, 4, 27);
    const kind = r();
    if (kind < 0.55) add(day, -between(r, 450, 6800), pick(r, ["MusterMarkt Nord", "Bäckerei Korn", "Biohof Sonnental", "Drogerie Blume"]), "Kartenzahlung girocard", "KARTENZAHLUNG");
    else if (kind < 0.8) add(day, -between(r, 4500, 8200), "Tankstelle Nord", "Kartenzahlung girocard", "KARTENZAHLUNG");
    else add(day, -between(r, 900, 3500), pick(r, ["Pizzeria Roma", "Cafe Lindenhof", "Kino Zentral"]), "Kartenzahlung girocard", "KARTENZAHLUNG");
  }
  if (last) {   // made to be noticed: a double charge, an unusually high grocery bill, a fee
    add(20, -4990, "Online Shop Beispiel", "Bestellung 778812", "LASTSCHRIFT");
    add(20, -4990, "Online Shop Beispiel", "Bestellung 778812", "LASTSCHRIFT");
    add(21, -31250, "MusterMarkt Nord", "Kartenzahlung girocard", "KARTENZAHLUNG");
    add(22, -175, "Sparkasse Musterstadt", "Entgelt Auslandseinsatz", "ENTGELT");
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

function householdMonth(ym, r) {
  const d = (day) => `${ym}-${String(day).padStart(2, "0")}`;
  const rows = [{ date: d(3), amount: 120000, payee: "Eigenes Girokonto", purpose: "Haushaltsgeld", type: "UEBERWEISUNG" }];
  const n = between(r, 5, 9);
  for (let i = 0; i < n; i++) rows.push({ date: d(between(r, 2, 27)), amount: -between(r, 800, 9500), payee: pick(r, ["MusterMarkt Nord", "Drogerie Blume", "Bäckerei Korn", "Spielwaren Bunt", "Apotheke am Markt"]), purpose: "Kartenzahlung", type: "Visa-Umsatz" });
  rows.push({ date: d(18), amount: -1199, payee: "Cloudspeicher24", purpose: "Abo Cloudspeicher", type: "Lastschrift" });
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

function savingsMonth(ym) {
  return [{ date: `${ym}-02`, amount: 20000, payee: "Eigenes Girokonto", purpose: "Sparrate", type: "Gutschrift" }];
}

/** Invented assets next to the accounts (one of each kind that people ask about). */
export const SAMPLE_ASSETS = [
  { id: "a55e700000000001", type: "fund", name: "World Index ETF", owners: ["Dennis"], qty: 120, unit: "shares", cost: 960000, bought: "2024-05-14", note: "", values: [["2025-06-30", 1068000], ["2025-12-31", 1140000], ["2026-06-30", 1188000], ["2026-11-30", 1254000]] },
  { id: "a55e700000000002", type: "stock", name: "Beispiel Motoren AG", owners: ["Dennis"], qty: 40, unit: "shares", cost: 312000, bought: "2025-02-03", note: "", values: [["2025-12-31", 298000], ["2026-11-30", 274000]] },
  { id: "a55e700000000003", type: "crypto", name: "Bitcoin", owners: ["Dennis"], qty: 0.085, unit: "coins", cost: 420000, bought: "2025-03-10", note: "", values: [["2025-12-31", 650000], ["2026-06-30", 590000], ["2026-11-30", 705000]] },
  { id: "a55e700000000004", type: "nft", name: "Pixel Fox #1204", owners: ["Mia"], qty: null, unit: "", cost: 45000, bought: "2025-08-21", note: "", values: [["2026-11-30", 18000]] },
  { id: "a55e700000000005", type: "land", name: "Meadow near Musterstadt", owners: ["Dennis", "Alex"], qty: 2400, unit: "m²", cost: 1680000, bought: "2024-09-01", note: "Leased until 2029", values: [["2025-12-31", 1750000], ["2026-10-15", 1800000]] },
  { id: "a55e700000000006", type: "metal", name: "Gold Bars", owners: ["Dennis"], qty: 100, unit: "g", cost: 780000, bought: "2025-01-20", note: "", values: [["2025-12-31", 1090000], ["2026-11-30", 1165000]] },
  { id: "a55e700000000007", type: "jewelry", name: "Wedding Jewelry", owners: ["Alex"], qty: null, unit: "", cost: null, bought: null, note: "Appraised", values: [["2026-03-12", 340000]] },
].map((a) => ({ ...a, values: a.values.map(([date, value]) => ({ date, value })) }));

/** Whole sample: months ending at `end` (ISO date, default fixed for the demo so numbers stay stable). */
export function makeSample({ end = "2026-11-30", months = 14, seed = 7 } = {}) {
  const r = rng(seed);
  const last = monthOf(end);
  const list = [];
  for (let i = months - 1; i >= 0; i--) list.push(monthOf(addMonths(`${last}-01`, -i)));
  const accounts = SAMPLE_ACCOUNTS.map((a) => ({ ...a, owner: "demo", ownerName: "You", shares: {} }));
  const txns = [];
  for (const a of accounts) {
    const rows = [];
    list.forEach((ym, i) => {
      const part = a.id === "a_giro" ? giroMonth(ym, r, { last: i === list.length - 1 }) : a.id === "a_com" ? householdMonth(ym, r) : savingsMonth(ym);
      rows.push(...part.filter((x) => x.date <= end));
    });
    const plan = planImport([], rows.map((row) => normalize({ ...row }, { account: a.id, currency: a.currency, src: "sample" }).txn));
    txns.push(...plan.add);
    const sum = plan.add.reduce((s, t) => s + t.amount, 0);
    a.balance = a.opening + sum;
  }
  accounts[0].shares = { partner: "read" };
  accounts[1].shares = { partner: "edit" };
  Object.assign(accounts[2], { owner: "partner", ownerName: "Partner", shares: { demo: "read" } });   // seen from the demo user: a read-only account
  return { accounts, txns };
}
