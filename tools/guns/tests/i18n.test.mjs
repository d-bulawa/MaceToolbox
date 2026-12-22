// Every English UI string in js/ has a German entry in js/i18n-de.js, and no entry is stale.
// Strings that reach t() as variables (labels from tables, server messages) are listed in EXTRA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DE } from "../js/i18n-de.js";
import { uiStrings } from "./i18n-strings.mjs";

const EXTRA = [
  "Sessions", "Guns", "Ammo", "Targets", "Statistics", "12 Months", "This Year", "All",                                                                  // header TABS
  "Pistol", "Revolver", "Rifle", "Shotgun", "Air Gun", "Other",                               // GUN_KINDS
  "Sight", "Optic", "Magazine", "Suppressor", "Cleaning Kit", "Case", "Gun Safe",                  // ACC_KINDS
  "Purchase", "Use", "Correction", "Book Purchase", "Book Use", "Count Stock",                // booking kinds and sheet titles
  "This Home Assistant user is not on the list of Mace Guns users.", "Not Signed In", "Home Assistant rejected the token", "Home Assistant Unreachable",
  "Server Unreachable", "The server did not answer", "No server address", "HTTPS page cannot use an http server address", "Could not read the photo",
  "Only JPEG and PNG photos are accepted", "A photo was not uploaded",
  "Top", "Right", "Bottom", "Left", "Top Left", "Top Right", "Bottom Right", "Bottom Left", "This file is not a photo",   // target marking points, editor errors
  "Disciplines", "Rimfire (KK)", "Pistol Cartridge (KW)", "Centre Fire", "Self-Loading", "Lever Action",    // disciplines tab, requirement tags
  "Open Sights", "Optical Sight", "Aperture Sight", "Not Given", "Bolt Action", "Pump Action", "Single Shot",                       // sights, GUN_ACTIONS
  "Programme", "Distance", "Handbook Part", "Gun Type", "WBK", "Short Guns", "Rifles", "Shotguns", "Air Guns", "Other Guns",              // disciplines: group by, gun groups
  "Muzzle Loader / Other", "Other Action", "Green WBK", "Yellow WBK", "Green or Yellow WBK",
  "Gun type does not fit", "Check the caliber", "Check the bore", "Check the case length (47 mm limit)", "Gun has no action entered",    // fit reasons (WHY)
  "Service gun rules: check the model", "Historic design: check the model and year", "Check the barrel length", "Single action only: check the gun", "Muzzle loader: check the gun",
  "Drills", "Fundamentals", "Accuracy", "Speed", "Transitions", "Reloads and Malfunctions", "Positions and One Hand", "Zero and Groups",   // drills: tab, categories
  "Standards and Tests", "Dry Fire", "From Ready", "From the Holster", "From the Bench",                                                     // drill start positions
  "Rings with Tenths", "Scoring Zones", "Hit or Miss", "Other",                                                                              // target library: scoring, distance
  "BDS", "ISSF", "IPSC", "USPSA", "IDPA", "Bundeswehr", "Service",                                                          // target library: scoring, FAMILIES
  "Home", "Log", "Armory", "Library", "Overview", "Evaluated Targets", "Accessories",                                                      // header GROUPS, SECTION_LABELS
  "Hearing Protection", "Eye Protection", "Maintenance", "Cleaning", "Competition", "Purchase", "Ammunition",                              // ACC_KINDS, SERVICE_KINDS, LOG_TYPES, graph TYPE_LABEL
  "{n} accessory", "{n} accessories", "{n} ammunition type", "{n} ammunition types",
  "Session", "Training or competition", "Cleaning of a gun", "Service, parts replaced", "Ammunition Purchase", "Rounds bought",                // Log: add menu                                                                                   // home page counts (tn with variables)
  "Magnification", "Reticle", "Zero Distance", "Battery", "Sight Type", "Capacity", "Number of Magazines", "Shot Count", "Caliber", "Length",      // ACC_SPECS labels
  "Noise Reduction (SNR)", "Electronic", "Lens", "Standard", "Security Class", "Weight", "Gun Slots", "Calibers", "Lockable", "m", "rds", "mm", "dB", "kg",
  "Muzzle Velocity (Maker)", "Muzzle Velocity (Measured)", "Velocity Spread (SD)", "Ballistic Coefficient G1", "Ballistic Coefficient G7", "Cartridge Length (OAL)", "m/s", // BALLISTIC_FIELDS
  "Preliminary", "Training", "Guard Duty", "Bronze", "Silver/Gold",                                                                         // Bundeswehr exercise kinds, Schützenschnur levels
  "Code", "Name", "Distance", "Programme", "Handbook Part", "Gun Type", "WBK", "Highest Stock", "Lowest Stock", "Price per Shot", "Caliber", "Maker", "Rulebook", "Scoring", "Fewest Shots", "Weapon", "Type", "Fewest Rounds", "Shortest Par Time", "Category", "Most Rounds", "Newest First", "Kind", "Oldest First", "Best Score", "Month", "Target Type", "Gun", "No Grouping",   // sort and group menus (ui/listview.js)
];

test("every UI string has a German entry", () => {
  const used = new Set([...uiStrings(), ...EXTRA]);
  const missing = [...used].filter((s) => !(s in DE));
  assert.deepEqual(missing, []);
  const stale = Object.keys(DE).filter((k) => !used.has(k));
  assert.deepEqual(stale, []);
});

test("placeholders survive translation", () => {
  for (const [en, de] of Object.entries(DE)) {
    const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    assert.equal(ph(de), ph(en), en);
    assert.ok(de.trim(), en);
  }
});
