// node --test tools/games/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  matches, comparator, visibleGames, genreCounts, coverUrl, platformKind, playtimeShort, hoursParts,
  isFavorite, toggleFavorite, freeColumns, newFree, withRedeemed, releaseKey, presentPlatforms, wishlistOf, daysUntil,
} from "../js/model/library.js";

import { normalizeUrl, linkHost, linksOf, searchUrl } from "../js/model/links.js";

const G = [
  { title: "Injustice 2", platform: "Multiple", platforms: ["PS4", "Steam"], categories: ["Console", "PC"], playtime_hours: 950, last_played: "2019-02-17T00:00:00Z", age_rating: 16, rating: 8.1, genres: "Fighting", release_date: "16/05/2017", steam_appid: "627270",
    entries: [{ title: "Injustice 2", platform: "PS4" }, { title: "Injustice™ 2", platform: "Steam" }] },
  { title: "Half-Life", platform: "Steam", platforms: ["Steam"], category: "PC", playtime_hours: 12, last_played: "2024-01-02T10:00:00Z", age_rating: 18, genres: "Shooter", cover_image_id: "co1abc" },
  { title: "Celeste", platform: "Epic", category: "PC", playtime_hours: 0, last_played: null, genres: "Platform, Indie", image_url: "https://cdn/x.jpg" },
];

test("search matches any store title of a merged game", () => {
  assert.ok(matches(G[0], { q: "injustice™" }));
  assert.ok(!matches(G[1], { q: "injustice" }));
});

test("platform, category and age filters", () => {
  assert.ok(matches(G[0], { filters: new Set(["PS4"]) }));
  assert.ok(matches(G[0], { filters: new Set(["PC"]) }));
  assert.ok(!matches(G[2], { filters: new Set(["Console"]) }));
  assert.ok(matches(G[1], { filters: new Set(["usk:18", "Steam"]) }));
  assert.ok(!matches(G[1], { filters: new Set(["usk:12"]) }));
  assert.ok(matches(G[2], { genres: new Set(["Indie"]) }));
});

test("sorting keeps empty values last", () => {
  const byLast = [...G].sort(comparator("last_played|desc")).map((g) => g.title);
  assert.deepEqual(byLast, ["Half-Life", "Injustice 2", "Celeste"]);
  const asc = [...G].sort(comparator("last_played|asc")).map((g) => g.title);
  assert.equal(asc.at(-1), "Celeste");
  assert.deepEqual(visibleGames(G, {}, "title|asc").map((g) => g.title), ["Celeste", "Half-Life", "Injustice 2"]);
  assert.equal([...G].sort(comparator("release|desc"))[0].title, "Injustice 2");
});

test("covers: IGDB first, then store art, then Steam", () => {
  assert.match(coverUrl(G[1]), /images\.igdb\.com.*t_cover_big\/co1abc\.jpg$/);
  assert.equal(coverUrl(G[2]), "https://cdn/x.jpg");
  assert.match(coverUrl(G[0]), /steam\/apps\/627270\//);
});

test("formats and helpers", () => {
  assert.equal(playtimeShort(0), "");
  assert.equal(playtimeShort(0.2), "<1h");
  assert.equal(playtimeShort(950), "1mo 1w");
  assert.deepEqual(hoursParts(1500), { value: 1.5, digits: 1, k: true });
  assert.equal(platformKind("PSVITA"), "ps");
  assert.equal(platformKind("Multiple"), "multi");
  assert.equal(releaseKey(G[0]), "2017-05-16");
  assert.deepEqual(genreCounts(G), [["Fighting", 1], ["Indie", 1], ["Platform", 1], ["Shooter", 1]]);
  assert.ok(presentPlatforms(G).has("Epic"));
});

test("favorites: any store title counts, unstar removes all", () => {
  let f = new Set(["Injustice™ 2"]);
  assert.ok(isFavorite(f, G[0]));
  f = toggleFavorite(f, G[0]);
  assert.equal(f.size, 0);
  f = toggleFavorite(f, G[1]);
  assert.deepEqual([...f], ["Half-Life"]);
});

test("free games: four store columns, new first, redeemed last", () => {
  const free = { items: [{ id: "a", store: "Steam", title: "A" }, { id: "b", store: "Steam", title: "B" }, { id: "c", store: "Steam", title: "C" }, { id: "x", store: "Itch", title: "X" }],
    new_items: [{ id: "a" }, { id: "c" }], errors: [{ id: "error:get_epic" }], redeemed: ["a"] };
  const cols = freeColumns(free);
  assert.deepEqual(cols.map((c) => c.store), ["PS Plus", "Epic Games Store", "Steam", "Amazon Luna", "Itch"]);
  assert.deepEqual(cols.map((c) => c.failed), [false, true, false, false, false]);
  assert.deepEqual(cols[2].items.map((i) => [i.id, i.isNew, i.redeemed]), [["c", true, false], ["b", false, false], ["a", false, true]]);
  assert.deepEqual(newFree(free).map((i) => i.id), ["c"]);
  assert.equal(freeColumns({}).length, 4);
});

test("marking a free game as redeemed", () => {
  const free = { items: [] };
  const on = withRedeemed(free, "a", true);
  assert.deepEqual(on.redeemed, ["a"]);
  assert.equal(withRedeemed(on, "a", true), on);
  assert.deepEqual(withRedeemed(on, "a", false).redeemed, []);
  assert.equal(withRedeemed(null, "a", true), null);
});

test("wishlist: hidden when skipped, new sales first, releases by date", () => {
  assert.equal(wishlistOf({}).on, false);
  assert.equal(wishlistOf({ wishlist: { skipped: true } }).on, false);
  const w = wishlistOf({ wishlist: {
    sales: [{ title: "A", discount_pct: 80 }, { title: "B", discount_pct: 20, new: true }, { title: "C", discount_pct: 0 }],
    releases: [{ title: "Late", release_date: "2027-03-01" }, { title: "Early", release_date: "2027-01-10" }, { title: "None" }],
    error: "private",
  } });
  assert.deepEqual(w.sales.map((s) => s.title), ["B", "A"]);
  assert.deepEqual(w.releases.map((r) => r.title), ["Early", "Late"]);
  assert.equal(w.error, "private");
});

test("daysUntil counts calendar days", () => {
  const now = new Date(2026, 11, 21, 23, 30);
  assert.equal(daysUntil("2026-12-22", now), 1);
  assert.equal(daysUntil("2026-12-21", now), 0);
  assert.equal(daysUntil("2027-01-20", now), 30);
  assert.equal(daysUntil("", now), null);
});

test("web addresses: scheme added, anything but http(s) refused", () => {
  assert.equal(normalizeUrl(" mapgenie.io/elden-ring "), "https://mapgenie.io/elden-ring");
  assert.equal(normalizeUrl("http://nas:8080/x"), "http://nas:8080/x");
  assert.equal(normalizeUrl("maps.test:8080/a b"), "https://maps.test:8080/a%20b");
  for (const bad of ["", "guide", "javascript:alert(1)", "ftp://a.test", "mailto:me@a.test", "https://me:pw@a.test"]) assert.equal(normalizeUrl(bad), "", bad);
  assert.equal(linkHost("https://www.ign.com/wikis"), "ign.com");
});

test("links belong to every store title of a merged game", () => {
  const links = [{ id: "1", game: "Injustice™ 2" }, { id: "2", game: "Celeste" }, { id: "3", game: "Injustice 2" }];
  assert.deepEqual(linksOf(links, G[0]).map((l) => l.id), ["1", "3"]);
  assert.deepEqual(linksOf(null, G[0]), []);
});

test("online search carries the game as context", () => {
  const q = (g, words) => new URL(searchUrl(g, words)).searchParams.get("q");
  assert.equal(q({ title: "Injustice™ 2 (PlayStation®5)" }, "  best  gear "), "Injustice 2 game best gear");
  assert.equal(q({ title: "Control" }, "map & guide"), "Control game map & guide");
});
