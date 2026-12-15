// Unit tests of the pure modules: tracks/chapters, sleep timer, catalog, categorization, import grouping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { trackAt, chapterIndexAt, effectiveChapters, prevChapterTarget, nextChapterTarget } from "../js/logic/playback.js";
import { startSleep, sleepStatus, retarget, extend, FADE } from "../js/logic/sleep.js";
import { filterBooks, normalizeView, continueListening, facets, statusOf, isKids } from "../js/logic/catalog.js";
import { suggestTags, parseRules, mergeRules, planTagging, DEFAULT_RULES } from "../js/logic/categorize.js";
import { groupFiles, mergeCandidates, splitAuthorTitle, fmtSize } from "../js/logic/import.js";
import { fmtClock } from "../js/logic/time.js";
import * as N from "../js/data/normalize.js";

const tracks = [{ start: 0, duration: 40 }, { start: 40, duration: 40 }, { start: 80, duration: 40 }];
const chapters = [{ start: 0, end: 60, title: "A" }, { start: 60, end: 120, title: "B" }];

test("trackAt maps book time to track and offset", () => {
  assert.deepEqual(trackAt(tracks, 0), { index: 0, offset: 0 });
  assert.deepEqual(trackAt(tracks, 45), { index: 1, offset: 5 });
  assert.deepEqual(trackAt(tracks, 119), { index: 2, offset: 39 });
  assert.equal(trackAt([], 10).index, -1);
});

test("chapters: current, previous restarts within 3 s, next, derived from tracks", () => {
  assert.equal(chapterIndexAt(chapters, 59.9), 0);
  assert.equal(chapterIndexAt(chapters, 60), 1);
  assert.equal(prevChapterTarget(chapters, 70), 60);
  assert.equal(prevChapterTarget(chapters, 61), 0);
  assert.equal(nextChapterTarget(chapters, 10, 120), 60);
  assert.equal(nextChapterTarget(chapters, 70, 120), 120);
  assert.equal(effectiveChapters([], tracks, 120).length, 3);
  assert.deepEqual(effectiveChapters([], [tracks[0]], 40), [{ id: 0, start: 0, end: 40, title: "" }]);
});

test("sleep timer: minutes, end of chapter (follows seeks), end of book, fade, extend", () => {
  const now = 1_000_000;
  const m = startSleep("minutes", { minutes: 15, now });
  assert.equal(sleepStatus(m, { now, position: 0 }).remaining, 900);
  assert.equal(sleepStatus(m, { now: now + 900_000, position: 0 }).fire, true);
  assert.equal(sleepStatus(m, { now: now + 895_000, position: 0 }).volume, 5 / FADE);
  assert.equal(sleepStatus(extend(m, 5, now), { now, position: 0 }).remaining, 1200);
  const c = startSleep("chapter", { now, position: 10, chapters, duration: 120 });
  assert.equal(c.target, 60);
  assert.equal(sleepStatus(c, { now, position: 30, rate: 1.5 }).remaining, 20);
  assert.equal(sleepStatus(c, { now, position: 60 }).fire, true);
  assert.equal(retarget(c, { position: 70, chapters, duration: 120 }).target, 120);
  assert.equal(startSleep("title", { now, duration: 500 }).target, 500);
  assert.equal(startSleep("off", { now }), null);
});

const book = (o) => ({ id: o.id || "x", title: "T", subtitle: "", author: "", narrator: "", series: "", genres: [], tags: [], description: "", publisher: "", path: "", duration: 3600, addedAt: 0, explicit: false, ...o });

test("catalog: filters, search folding, status, kids, sorting, facets", () => {
  const books = [book({ id: "a", title: "Der Bär", author: "Zoe", tags: ["Kinder"], addedAt: 3 }), book({ id: "b", title: "Apfel", author: "Anna", genres: ["Krimi"], addedAt: 1 }), book({ id: "c", title: "Café", author: "Bert", addedAt: 2 })];
  const prog = new Map([["b", { currentTime: 10, lastUpdate: 5 }], ["c", { isFinished: true, lastUpdate: 9 }]]);
  const v = (o) => normalizeView(o);
  assert.deepEqual(filterBooks(books, v({ sort: "title" }), prog).map((b) => b.id), ["b", "a", "c"]);   // "Der" is ignored
  assert.deepEqual(filterBooks(books, v({ q: "cafe" }), prog).map((b) => b.id), ["c"]);
  assert.deepEqual(filterBooks(books, v({ status: "started" }), prog).map((b) => b.id), ["b"]);
  assert.deepEqual(filterBooks(books, v({ sort: "recent" }), prog).map((b) => b.id), ["c", "b", "a"]);
  assert.deepEqual(filterBooks(books, v({}), prog, { kidsTag: "kinder", kidsOnly: true }).map((b) => b.id), ["a"]);
  assert.equal(statusOf(undefined), "new");
  assert.equal(isKids(books[0], "KINDER"), true);
  assert.deepEqual(continueListening(books, prog).map((b) => b.id), ["b"]);
  assert.deepEqual(facets(books, "tags"), [["Kinder", 1]]);
  assert.equal(normalizeView({ sort: "nope" }).sort, "recent");
});

test("categorize: genre, folder, series, publisher; threshold; existing tags skipped", () => {
  const tags = (b) => suggestTags(book(b)).map((s) => s.tag);
  assert.deepEqual(tags({ genres: ["Kinderhörbuch"] }), ["Kinder"]);
  assert.deepEqual(tags({ path: "Kinder/Clara Moos/Funkel" }), ["Kinder"]);
  assert.deepEqual(tags({ genres: ["Thriller"], tags: ["Thriller"] }), []);
  assert.deepEqual(tags({ description: "Ein Krimi." }), []);                       // description alone is weak
  assert.deepEqual(tags({ title: "Die drei ??? Kids: Folge 1", publisher: "Europa" }).sort(), ["Hörspiel", "Kinder"]);   // Krimi: title alone (2) stays below the threshold
  assert.deepEqual(tags({ genres: ["Science Fiction"] }), ["Science-Fiction"]);    // not Sachbuch
  assert.deepEqual(tags({ genres: ["Kinder"], explicit: true }), []);
  assert.ok(suggestTags(book({ genres: ["Juvenile Fiction"], duration: 1200 }))[0].why.includes("short"));
});

test("categorize: own rules, merge, plan", () => {
  const r = parseRules("# comment\nPodcast-Krimi: true crime, mord\nbroken line\nKinder: einschlaf");
  assert.deepEqual(r.errors, [3]);
  const rules = mergeRules(r.rules);
  assert.equal(rules.length, DEFAULT_RULES.length + 1);
  assert.ok(rules.find((x) => x.tag === "Kinder").words.includes("einschlaf"));
  const plan = planTagging([book({ id: "1", genres: ["True Crime"] }), book({ id: "2", genres: ["Krimi"], tags: ["x"] })], rules, { onlyUntagged: true });
  assert.deepEqual(plan.map((p) => [p.id, p.add]), [["1", ["Krimi", "Podcast-Krimi"]]]);
  assert.equal(planTagging([book({ genres: ["Krimi"], addedAt: 5 })], rules, { since: 10 }).length, 0);
});

test("import: grouping by folders, m4b singles, DRM refused, plain pick", () => {
  const f = (path, size = 1) => ({ name: path.split("/").pop(), path, size });
  const { jobs, skipped } = groupFiles([
    f("Hörbücher/Ada Fern/Leuchtturm/01.mp3"), f("Hörbücher/Ada Fern/Leuchtturm/02.mp3"), f("Hörbücher/Ada Fern/Leuchtturm/cover.jpg"),
    f("Hörbücher/Ben Kaltz/Lenz/Nachtzug/Nachtzug.m4b"),
    f("Hörbücher/Einzeln/Clara Moos - Funkel.m4b"), f("Hörbücher/Einzeln/Lotte Weiß - Igel.m4b"),
    f("Hörbücher/Audible/Buch.aax"), f("Hörbücher/notes.docx"),
  ]);
  const byTitle = Object.fromEntries(jobs.map((j) => [j.title, j]));
  assert.equal(byTitle.Leuchtturm.author, "Ada Fern");
  assert.equal(byTitle.Leuchtturm.files.length, 3);
  assert.equal(byTitle.Leuchtturm.merge, true);
  assert.deepEqual([byTitle.Nachtzug.author, byTitle.Nachtzug.series], ["Ben Kaltz", "Lenz"]);
  assert.equal(byTitle.Funkel.author, "Clara Moos");
  assert.equal(byTitle.Igel.files.length, 1);
  assert.deepEqual(skipped.map((s) => s.reason).sort(), ["drm", "type"]);
  const plain = groupFiles([f("Ada Fern - Der Leuchtturm.m4b")]).jobs[0];
  assert.deepEqual([plain.author, plain.title, plain.merge], ["Ada Fern", "Der Leuchtturm", false]);
  assert.deepEqual(splitAuthorTitle("Nur Titel"), { author: "", title: "Nur Titel" });
  assert.deepEqual(mergeCandidates([{ numAudioFiles: 1 }, { numAudioFiles: 5 }]), [{ numAudioFiles: 5 }]);
  assert.equal(fmtSize(1_500_000), "1.5 MB");
});

test("time format", () => {
  assert.equal(fmtClock(3725), "1:02:05");
  assert.equal(fmtClock(125), "2:05");
  assert.equal(fmtClock(-65), "-1:05");
});

test("normalize: real Audiobookshelf 2.39.0 shapes", () => {
  const b = N.book({ id: "i", libraryId: "l", relPath: "Ada Fern/Der Leuchtturm", addedAt: 5, media: { coverPath: null, tags: ["K"], duration: 180, numAudioFiles: 1, numChapters: 3,
    metadata: { title: "Der Leuchtturm", authorName: "Ada Fern", authorNameLF: "Fern, Ada", narratorName: "", seriesName: "Reihe #2", genres: ["Kinderhörbuch"] } } });
  assert.deepEqual([b.title, b.author, b.series, b.seriesSeq, b.hasCover, b.numAudioFiles], ["Der Leuchtturm", "Ada Fern", "Reihe", 2, false, 1]);
  const s = N.session({ id: "s", libraryItemId: "i", duration: 120, currentTime: 0, chapters: [], audioTracks: [{ startOffset: 40, duration: 40, contentUrl: "/api/items/i/file/2", mimeType: "audio/mpeg" }, { startOffset: 0, duration: 40, contentUrl: "/api/items/i/file/1" }] }, (u) => `B${u}`);
  assert.deepEqual(s.tracks.map((x) => [x.start, x.url]), [[0, "B/api/items/i/file/1"], [40, "B/api/items/i/file/2"]]);
  const u = N.user({ id: "u", username: "root", type: "root", permissions: { update: true, upload: true }, mediaProgress: [{ libraryItemId: "i" }, { libraryItemId: "p", episodeId: "e" }] });
  assert.deepEqual([u.isAdmin, u.canUpdate, u.progress.length], [true, true, 1]);
});
