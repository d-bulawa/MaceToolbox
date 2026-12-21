// Optional ballistic data of an ammunition (ammo.ballistics): maker's and own chronograph velocity, spread,
// ballistic coefficients, cartridge length. Muzzle energy is computed, never stored. Pure, no DOM;
// tests/accessory.test.mjs. guns-api checks the same keys and ranges (checkAmmo).

/** [key, label, unit, min, max, decimals] */
export const BALLISTIC_FIELDS = [
  ["v0", "Muzzle Velocity (Maker)", "m/s", 50, 2000, 0],
  ["v0Measured", "Muzzle Velocity (Measured)", "m/s", 50, 2000, 0],
  ["sd", "Velocity Spread (SD)", "m/s", 0, 200, 1],
  ["bcG1", "Ballistic Coefficient G1", "", 0.01, 2, 3],
  ["bcG7", "Ballistic Coefficient G7", "", 0.01, 2, 3],
  ["oal", "Cartridge Length (OAL)", "mm", 5, 200, 2],
];

const GRAIN_KG = 0.00006479891;

/** Muzzle energy in joules from bullet weight (grain) and velocity (m/s), or null. */
export function energyJ(weightGr, v) {
  if (!(weightGr > 0) || !(v > 0)) return null;
  return 0.5 * weightGr * GRAIN_KG * v * v;
}

/** The velocity to use: own measurement first, else the maker's. */
export const bestV0 = (b) => b?.v0Measured || b?.v0 || null;

/** Clean form values (numbers in range, empty dropped; gunId = gun used for the measurement). */
export function cleanBallistics(vals = {}, guns = {}) {
  const out = {};
  for (const [key, , , min, max] of BALLISTIC_FIELDS) {
    const v = vals[key];
    if (v === "" || v == null) continue;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    if (Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  if (out.v0Measured && vals.gunId && guns[vals.gunId]) out.gunId = vals.gunId;
  return out;
}
