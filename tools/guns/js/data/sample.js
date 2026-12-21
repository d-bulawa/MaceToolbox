// Sample data for ?mock=1 and the Pages demo. The two guns, the optics, the ear protection and the ammunition are
// the owner's real models (2026-12-21); serial numbers, permit entries, round counts and everything else are
// invented. Photos: product pictures from the owner in sample-img/ (ids "sample:<file>", resolved by the mock
// backend); the .223 box is a drawn stand-in, not a product photo.
import { todayIso, addDays } from "../model/dates.js";

export function sampleBook() {
  const t = todayIso();
  const d = (n) => addDays(t, -n);
  const guns = {
    g_sample0001: { id: "g_sample0001", maker: "CZ", model: "Shadow 2 OR", caliber: "9 mm Luger", kind: "pistol", action: "semi", serial: "XX000000", acquired: d(800), permit: "WBK 0000/00, Pos. 1", disciplines: ["BDS 25 m Precision", "BDS Pistol 1"], notes: "Trigger tuned by the club armourer.", photos: ["sample:cz-shadow2-or"], roundsBefore: 3400, serviceInterval: 1500, services: [{ id: "v_sample0001", kind: "maintenance", date: d(120), rounds: 3200, note: "Recoil spring replaced" }, { id: "v_sample0002", kind: "cleaning", date: d(16), rounds: 3510, note: "Full clean after the competition" }], archived: false },
    g_sample0002: { id: "g_sample0002", maker: "Schmeisser", model: "AR15 M5FL", caliber: ".223 Remington", kind: "rifle", action: "semi", serial: "XX111111", acquired: d(400), permit: "WBK 0000/00, Pos. 2", disciplines: ["BDS 100 m Rifle"], notes: "", photos: ["sample:schmeisser-ar15-m5fl"], roundsBefore: 300, serviceInterval: 1000, services: [{ id: "v_sample0003", kind: "cleaning", date: d(44), rounds: 340, note: "Bolt carrier group" }], archived: false },
  };
  const accessories = {
    a_sample0001: { id: "a_sample0001", gunId: "g_sample0001", kind: "magazine", name: "Magazine 17 rds (×3)", notes: "", photos: [] },
    a_sample0002: { id: "a_sample0002", gunId: "g_sample0001", kind: "optic", name: "Vortex Venom 3 MOA", notes: "Red dot on the optics-ready slide", photos: ["sample:vortex-venom"] },
    a_sample0003: { id: "a_sample0003", gunId: "g_sample0002", kind: "optic", name: "Vortex Viper PST 4–16×50 FFP", notes: "EBR-1 MOA reticle, zeroed at 100 m", photos: ["sample:vortex-viper-pst"] },
    a_sample0004: { id: "a_sample0004", gunId: "g_sample0002", kind: "suppressor", name: "Suppressor", notes: "", acquired: "2024-04-12", maint: { on: true, mode: "cycle", every: 6, last: "2026-07-01" }, specs: { shotCount: 1840, caliber: ".223 Remington", length: 165 }, photos: [] },
    a_sample0005: { id: "a_sample0005", gunId: "", kind: "cleaning", name: "Cleaning kit 9 mm / .223", notes: "", photos: [] },
    a_sample0006: { id: "a_sample0006", gunId: "", kind: "hearing", name: "Howard Leight Impact Sport", notes: "", acquired: "2023-02-18", maint: { on: true, mode: "date", due: "2027-01-10" }, specs: { snr: 25, electronic: true, battery: "2× AAA" }, photos: ["sample:impact-sport"] },
  };
  const ammo = {
    m_sample0001: { id: "m_sample0001", caliber: "9 mm Luger", maker: "Sellier & Bellot", bullet: "FMJ", weight: 124, lot: "SB-24-118", notes: "", ballistics: { v0: 360, v0Measured: 352, sd: 7.4, gunId: "g_sample0001", oal: 29.7 }, photos: ["sample:sb-9mm-fmj"], archived: false },
    m_sample0002: { id: "m_sample0002", caliber: ".223 Remington", maker: "Winchester", bullet: "FMJ", weight: 55, lot: "W-25-07", notes: "", ballistics: { v0: 990, bcG1: 0.243 }, photos: ["sample:rifle-223-fmj"], archived: false },
  };
  const bookings = {
    b_sample0001: { id: "b_sample0001", ammoId: "m_sample0001", date: d(200), kind: "purchase", qty: 1000, cents: 31000, sessionId: "", note: "" },
    b_sample0002: { id: "b_sample0002", ammoId: "m_sample0001", date: d(60), kind: "purchase", qty: 500, cents: 16500, sessionId: "", note: "" },
    b_sample0003: { id: "b_sample0003", ammoId: "m_sample0001", date: d(30), kind: "correction", qty: -4, cents: 0, sessionId: "", note: "Counted" },
    b_sample0004: { id: "b_sample0004", ammoId: "m_sample0002", date: d(150), kind: "purchase", qty: 200, cents: 12000, sessionId: "", note: "" },
    b_sample0005: { id: "b_sample0005", ammoId: "m_sample0001", date: d(100), kind: "use", qty: 150, cents: 0, sessionId: "", note: "" },
  };
  // sessions with their use bookings (as putSession would make them)
  const sessions = {};
  const plan = [
    [3, "training", "g_sample0001", "m_sample0001", "BDS 25 m Precision", 30, [88, 91, 90], "Sample Club Range"],
    [10, "training", "g_sample0002", "m_sample0002", "BDS 100 m Rifle", 20, [92.4, 94.1], "Sample Club Range"],
    [17, "competition", "g_sample0001", "m_sample0001", "BDS Pistol 1", 40, [86, 89, 92, 90], "District Range"],
    [31, "training", "g_sample0001", "m_sample0001", "BDS 25 m Precision", 30, [85, 87, 89], "Sample Club Range"],
    [45, "training", "g_sample0002", "m_sample0002", "BDS 100 m Rifle", 20, [90.8, 91.5], "Sample Club Range"],
    [52, "training", "g_sample0001", "m_sample0001", "BDS 25 m Precision", 40, [84, 86, 88, 85], "Sample Club Range"],
  ];
  plan.forEach(([ago, kind, gunId, ammoId, discipline, shots, series, venue], i) => {
    const id = `s_sample000${i + 1}`;
    sessions[id] = { id, date: d(ago), kind, venue, gunId, ammoId, discipline, shots, series, weather: i % 2 ? "Sunny, light wind" : "", notes: "",
      organizer: kind === "competition" ? "Sample District" : "", event: kind === "competition" ? "District Championship" : "", place: kind === "competition" ? 4 : null, field: kind === "competition" ? 23 : null };
    bookings[`b_samples00${i + 1}`] = { id: `b_samples00${i + 1}`, ammoId, date: d(ago), kind: "use", qty: shots, cents: 0, sessionId: id, note: "" };
  });
  // two evaluated 25 m targets (hits in mm, invented): group a little low and left
  let seed = 42;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const normal = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const targets = {};
  [["t_sample0001", "s_sample0001", 3, 26], ["t_sample0002", "s_sample0004", 31, 32]].forEach(([id, sessionId, ago, sd]) => {
    const hits = [];
    for (let i = 0; i < 30; i++) hits.push({ x: Math.round((-11 + normal() * sd) * 10) / 10, y: Math.round((-16 + normal() * sd) * 10) / 10, s: Math.floor(i / 10) });
    targets[id] = { id, sessionId, typeId: "issf-25m-precision", date: d(ago), caliber: 9.65, hits, note: "" };
  });
  return { guns, accessories, ammo, bookings, sessions, targets };
}
