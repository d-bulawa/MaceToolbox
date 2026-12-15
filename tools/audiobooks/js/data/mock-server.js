// Fake Audiobookshelf 2.39.0 for ?mock=1 and the Pages demo (config "demo": true). Answers the same
// endpoints with the same JSON shapes as the real server (checked 2026-12-15), so AbsClient runs
// unchanged. Invented titles and authors only; covers are drawn on a canvas; audio is silent (the
// fake engine in mock-audio.js just advances the clock). State lives in memory per page load.
//   ?mock=1&state=empty|loading|offline|auth

const DAY = 86400000;
const NOW = Date.now();
const LIB = "lib-books", POD = "lib-podcasts", FOLDER = "fold-books";

// [title, author, narrator, series, seq, genres, tags, minutes, chapters, files, publisher, description]
const SEED = [
  ["Der Leuchtturm am Ende der Welt", "Ada Fern", "Jonas Brück", "", null, ["Roman"], ["Klassiker"], 512, 24, 1, "Nordlicht Audio", "Eine Wärterin, ein Sturm und ein Brief, der dreißig Jahre zu spät ankommt."],
  ["Nachtzug nach Triest", "Ben Kaltz", "Mira Olsen", "Kommissarin Lenz", 1, ["Krimi"], ["Krimi"], 618, 31, 1, "Hörwerk", "Ein Toter im Schlafwagen, und niemand will etwas gesehen haben."],
  ["Schnee über Görlitz", "Ben Kaltz", "Mira Olsen", "Kommissarin Lenz", 2, ["Krimi"], ["Krimi"], 590, 29, 1, "Hörwerk", "Lenz ermittelt im Winter an der Grenze."],
  ["Die letzte Fähre", "Ben Kaltz", "Mira Olsen", "Kommissarin Lenz", 3, ["Krimi"], [], 604, 30, 18, "Hörwerk", "Der dritte Fall: ein Mord an Bord der letzten Fähre des Jahres."],
  ["Kleiner Drache Funkel", "Clara Moos", "Pia Sand", "Funkel", 1, ["Kinderhörbuch"], ["Kinder"], 48, 6, 1, "Silberfisch", "Funkel kann noch kein Feuer spucken, nur Funken."],
  ["Funkel und der Mondsee", "Clara Moos", "Pia Sand", "Funkel", 2, ["Kinderhörbuch"], [], 52, 6, 1, "Silberfisch", "Ein Ausflug zum Mondsee, eine verlorene Laterne und ein neuer Freund."],
  ["Gute Nacht, kleiner Igel", "Lotte Weiß", "Pia Sand", "", null, ["Kinder"], [], 22, 4, 4, "Karussell", "Einschlafgeschichten zum Vorlesen und Zuhören."],
  ["Das Rätsel der Glocke", "Tom Rehm", "Ensemble", "Die Spürnasen", 12, ["Hörspiel", "Kinder"], [], 61, 1, 1, "Europa", "Folge 12: Wer läutet nachts die Kirchenglocke?"],
  ["Sternenstaub", "Ira Wendt", "Karl Hain", "Orbit", 1, ["Science Fiction"], ["Science-Fiction"], 755, 40, 1, "Weltenklang", "Eine Raumstation, ein Signal und eine Crew, die sich nicht mehr traut."],
  ["Orbit: Rückkehr", "Ira Wendt", "Karl Hain", "Orbit", 2, ["Science Fiction"], [], 801, 42, 22, "Weltenklang", "Die Crew kehrt zurück, aber die Erde ist eine andere."],
  ["Die Kunst, nichts zu tun", "Dr. Hanna Pohl", "Hanna Pohl", "", null, ["Sachbuch", "Psychologie"], [], 312, 14, 1, "Klartext Audio", "Ein Ratgeber über Pausen, Langeweile und warum sie uns guttun."],
  ["Wasser, Brot und Zeit", "Felix Aurich", "Felix Aurich", "", null, ["Biography & Autobiography"], [], 466, 20, 1, "Klartext Audio", "Erinnerungen eines Bäckers an fünfzig Jahre Nachtschicht."],
  ["Die Glasmagierin", "Noor Vessel", "Lena Trapp", "Splitterkrone", 1, ["Fantasy"], ["Fantasy"], 1022, 52, 1, "Weltenklang", "Wer Glas formen kann, kann Erinnerungen fangen."],
  ["Splitterkrone II", "Noor Vessel", "Lena Trapp", "Splitterkrone", 2, ["Fantasy"], [], 1110, 55, 1, "Weltenklang", "Der Krieg der Spiegel beginnt."],
  ["Morgen ist auch noch ein Tag", "Greta Sommer", "Lena Trapp", "", null, ["Romance"], [], 540, 26, 1, "Nordlicht Audio", "Eine Liebesgeschichte zwischen Hamburg und Lissabon."],
  ["Lachen mit Onkel Udo", "Udo Brack", "Udo Brack", "", null, ["Comedy"], [], 95, 12, 9, "Hörwerk", "Kabarett und Geschichten vom Land, live aufgenommen."],
  ["Kurze Geschichte der Brücken", "Paul Ebner", "Jonas Brück", "", null, ["History"], [], 388, 18, 1, "Klartext Audio", "Von der Steinbrücke bis zur Hängebrücke: wie Brücken Städte verändern."],
  ["Die Insel der Füchse", "Mara Holt", "Pia Sand", "", null, ["Juvenile Fiction"], [], 210, 15, 1, "Oetinger", "Drei Geschwister, ein Sommer und eine Insel voller Füchse."],
  ["Schattenfall", "Rune Dahl", "Karl Hain", "", null, ["Thriller"], ["Thriller"], 702, 48, 1, "Hörwerk", "Ein Psychothriller über eine Stadt, in der niemand mehr schläft."],
  ["Die Stille vor dem Lied", "Ada Fern", "Jonas Brück", "", null, ["Roman"], [], 430, 22, 1, "Nordlicht Audio", "Ein Chor, ein Dorf und ein Lied, das niemand singen will."],
];
// Untagged extras for the categorize demo (new imports from the NAS folder).
const EXTRA = Array.from({ length: 16 }, (_, i) => [
  `Hörbuch ${i + 1}: ${["Der rote Ballon", "Im Nebel", "Weite Felder", "Die Uhrmacherin", "Funkenflug", "Das stille Haus", "Am Fluss", "Der Bote", "Kaltes Licht", "Unter Linden", "Fernweh", "Die Brücke", "Zugvögel", "Asche", "Winterreise", "Der Garten"][i]}`,
  ["Lotte Weiß", "Rune Dahl", "Ira Wendt", "Mara Holt"][i % 4], "Jonas Brück", "", null,
  [["Kinderhörbuch"], ["Thriller"], ["Science Fiction"], ["Roman"]][i % 4], [], [40, 620, 700, 380][i % 4] + i * 7, 10 + (i % 5), i % 3 === 0 ? 12 : 1, "", "",
]);

function chaptersFor(seconds, n) {
  const step = seconds / n;
  return Array.from({ length: n }, (_, i) => ({ id: i, start: Math.round(i * step * 1000) / 1000, end: Math.round((i + 1) * step * 1000) / 1000, title: n === 1 ? "" : `Kapitel ${i + 1}` }));
}

function makeItems() {
  return [...SEED, ...EXTRA].map(([title, author, narrator, series, seq, genres, tags, minutes, nch, files, publisher, description], i) => {
    const id = `li-${String(i + 1).padStart(3, "0")}`;
    const duration = minutes * 60 + (i * 37) % 60;
    return {
      id, libraryId: LIB, folderId: FOLDER, relPath: `${author}/${series ? `${series}/` : ""}${title}`, isMissing: false, isInvalid: false,
      addedAt: NOW - (i < SEED.length ? (60 - i) * DAY : (i - SEED.length) * 3600000), updatedAt: NOW - i * 1000, mediaType: "book", size: Math.round(duration * 8000),
      media: {
        id: `bk-${i}`, coverPath: `/metadata/items/${id}/cover.jpg`, tags: [...tags], duration, numAudioFiles: files, numTracks: files, numChapters: nch,
        metadata: { title, subtitle: null, authorName: author, authorNameLF: author.split(" ").reverse().join(", "), narratorName: narrator, seriesName: series ? `${series} #${seq}` : "", genres: [...genres], publishedYear: String(2015 + (i % 10)), publisher, description, language: "de", explicit: false },
        chapters: chaptersFor(duration, nch),
      },
    };
  });
}

function makeProgress(items) {
  const at = (id, frac, daysAgo, fin = false) => {
    const it = items.find((x) => x.id === id);
    const d = it.media.duration;
    return { id: `mp-${id}`, libraryItemId: id, episodeId: null, duration: d, progress: fin ? 1 : frac, currentTime: fin ? d : Math.round(d * frac), isFinished: fin, hideFromContinueListening: false, lastUpdate: NOW - daysAgo * DAY, startedAt: NOW - 30 * DAY, finishedAt: fin ? NOW - daysAgo * DAY : null };
  };
  return [at("li-002", 0.62, 0.1), at("li-005", 0.35, 0.5), at("li-013", 0.18, 2), at("li-009", 0.81, 4), at("li-001", 1, 10, true), at("li-003", 1, 20, true)];
}

const HUES = [24, 36, 48, 140, 160, 190, 200, 220, 260, 280];   // no reds: red is for alerts only
const coverCache = new Map();
function cover(item) {
  if (coverCache.has(item.id)) return coverCache.get(item.id);
  let url = "";
  try {
    const c = document.createElement("canvas");
    c.width = 300; c.height = 300;
    const g = c.getContext("2d");
    const n = [...item.id].reduce((s, ch) => s + ch.charCodeAt(0), 0);
    const hue = HUES[n % HUES.length];
    const grad = g.createLinearGradient(0, 0, 300, 300);
    grad.addColorStop(0, `hsl(${hue} 70% 58%)`);   // lint-ok: generated demo cover
    grad.addColorStop(1, `hsl(${(hue + 40) % 360} 65% 32%)`);   // lint-ok: generated demo cover
    g.fillStyle = grad; g.fillRect(0, 0, 300, 300);
    g.globalAlpha = 0.18; g.fillStyle = "#fff";   // lint-ok: generated demo cover
    g.beginPath(); g.arc(230, 70, 120, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1; g.fillStyle = "#fff";   // lint-ok: generated demo cover
    g.font = "700 26px Inter, system-ui, sans-serif";
    const words = item.media.metadata.title.split(" ");
    let line = "", y = 190;
    const lines = [];
    for (const w of words) { const test = line ? `${line} ${w}` : w; if (g.measureText(test).width > 250 && line) { lines.push(line); line = w; } else line = test; }
    lines.push(line);
    lines.slice(0, 3).forEach((l, i) => g.fillText(l, 24, y - (Math.min(lines.length, 3) - 1 - i) * 30));
    g.font = "500 16px Inter, system-ui, sans-serif"; g.globalAlpha = 0.85;
    g.fillText(item.media.metadata.authorName, 24, 270);
    url = c.toDataURL("image/jpeg", 0.8);
  } catch { url = ""; }
  coverCache.set(item.id, url);
  return url;
}

export function createMockAbs({ state = "" } = {}) {
  const items = state === "empty" ? [] : makeItems();
  const progress = state === "empty" ? [] : makeProgress(items);
  const sessions = new Map();
  const tasks = [];
  const base = "http://mock-abs.local/audiobookshelf";
  const json = (data, status = 200) => new Response(typeof data === "string" ? data : JSON.stringify(data), { status, headers: { "content-type": typeof data === "string" ? "text/plain" : "application/json" } });
  const find = (id) => items.find((x) => x.id === id);
  const prog = (id) => progress.find((p) => p.libraryItemId === id);
  const upsert = (id, patch) => {
    let p = prog(id);
    if (!p) { p = { id: `mp-${id}`, libraryItemId: id, episodeId: null, progress: 0, currentTime: 0, isFinished: false, hideFromContinueListening: false, startedAt: Date.now() }; progress.push(p); }
    Object.assign(p, patch, { lastUpdate: Date.now() });
    if (p.duration) p.progress = p.isFinished ? 1 : Math.min(1, p.currentTime / p.duration);
    if (p.isFinished && patch.currentTime == null) p.currentTime = p.duration || 0;
    return p;
  };
  const expanded = (it) => ({ ...it, media: { ...it.media, audioFiles: Array.from({ length: it.media.numAudioFiles }, (_, i) => ({ index: i + 1, ino: `${it.id}-${i}` })) }, userMediaProgress: prog(it.id) || null });

  async function transport(url, opts = {}) {
    await new Promise((r) => setTimeout(r, 60));
    if (state === "loading") return new Promise(() => {});
    if (state === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(url);
    const path = u.pathname.replace(/^\/audiobookshelf/, "");
    const method = (opts.method || "GET").toUpperCase();
    const body = typeof opts.body === "string" ? JSON.parse(opts.body) : null;
    if (path === "/login") return state === "auth" ? json("Unauthorized", 401) : json({ user: { accessToken: "mock", id: "u-1", username: "demo" } });
    if (state === "auth") return json("Unauthorized", 401);
    let m;
    if (path === "/api/me") return json({ id: "u-1", username: "demo", type: "root", permissions: { download: true, update: true, delete: true, upload: true }, mediaProgress: progress });
    if (path === "/api/libraries") return json({ libraries: [
      { id: LIB, name: "Hörbücher", mediaType: "book", folders: [{ id: FOLDER, fullPath: "/audiobooks" }] },
      { id: POD, name: "Podcasts", mediaType: "podcast", folders: [{ id: "fold-pod", fullPath: "/podcasts" }] },
    ] });
    if ((m = path.match(/^\/api\/libraries\/([^/]+)\/items$/))) return json({ results: m[1] === LIB ? items : [], total: m[1] === LIB ? items.length : 0, limit: 0, page: 0 });
    if ((m = path.match(/^\/api\/libraries\/([^/]+)\/scan$/)) && method === "POST") return json("OK");
    if ((m = path.match(/^\/api\/items\/([^/]+)$/))) { const it = find(m[1]); return it ? json(expanded(it)) : json("Not Found", 404); }
    if ((m = path.match(/^\/api\/items\/([^/]+)\/play$/)) && method === "POST") {
      const it = find(m[1]);
      if (!it) return json("Not Found", 404);
      const id = `ses-${Math.random().toString(36).slice(2, 9)}`;
      const n = it.media.numAudioFiles, d = it.media.duration;
      const audioTracks = Array.from({ length: n }, (_, i) => ({ index: i + 1, startOffset: (d / n) * i, duration: d / n, title: `${String(i + 1).padStart(2, "0")}.mp3`, contentUrl: `/api/items/${it.id}/file/${i}`, mimeType: n > 1 ? "audio/mpeg" : "audio/mp4" }));
      sessions.set(id, it.id);
      const p = prog(it.id);
      return json({ id, libraryItemId: it.id, duration: d, currentTime: p && !p.isFinished ? p.currentTime : 0, playMethod: 0, mediaPlayer: "html5", chapters: it.media.chapters, audioTracks });
    }
    if ((m = path.match(/^\/api\/session\/([^/]+)\/(sync|close)$/)) && method === "POST") {
      const itemId = sessions.get(m[1]);
      if (!itemId) return json("Not Found", 404);
      upsert(itemId, { currentTime: body.currentTime, duration: body.duration, isFinished: body.currentTime >= body.duration - 1 });
      if (m[2] === "close") sessions.delete(m[1]);
      return json("OK");
    }
    if ((m = path.match(/^\/api\/me\/progress\/([^/]+)$/)) && method === "PATCH") { const it = find(m[1]); upsert(m[1], { duration: it?.media.duration || 0, ...body }); return json("OK"); }
    if ((m = path.match(/^\/api\/items\/([^/]+)\/media$/)) && method === "PATCH") {
      const it = find(m[1]);
      if (!it) return json("Not Found", 404);
      if (Array.isArray(body.tags)) it.media.tags = body.tags;
      if (body.metadata?.genres) it.media.metadata.genres = body.metadata.genres;
      it.updatedAt = Date.now();
      return json({ updated: true, libraryItem: expanded(it) });
    }
    if ((m = path.match(/^\/api\/items\/([^/]+)\/match$/)) && method === "POST") {
      const it = find(m[1]);
      if (!it) return json("Not Found", 404);
      if (it.media.metadata.description) return json({ warning: `No ${body.provider} match found` });
      it.media.metadata.description = "Beschreibung aus dem Metadaten-Abgleich (Demo).";
      it.updatedAt = Date.now();
      return json({ updated: true, libraryItem: expanded(it) });
    }
    if (path === "/api/upload" && method === "POST") {
      const fd = opts.body;
      const files = [...fd.entries()].filter(([k]) => /^\d+$/.test(k)).map(([, f]) => f);
      const title = fd.get("title"), author = fd.get("author") || "", series = fd.get("series") || "";
      const id = `li-up-${Math.random().toString(36).slice(2, 7)}`;
      const duration = 1800 + files.length * 600;
      items.push({ id, libraryId: LIB, folderId: FOLDER, relPath: [author, series, title].filter(Boolean).join("/"), addedAt: Date.now(), updatedAt: Date.now(), mediaType: "book", size: files.reduce((s, f) => s + (f.size || 0), 0),
        media: { tags: [], duration, numAudioFiles: files.filter((f) => !/\.(jpe?g|png|webp|opf|nfo|txt|cue)$/i.test(f.name)).length, numChapters: files.length, coverPath: "x", chapters: chaptersFor(duration, Math.max(1, files.length)),
          metadata: { title, authorName: author, narratorName: "", seriesName: series, genres: [], description: "", publisher: "", explicit: false } } });
      return json("OK");
    }
    if ((m = path.match(/^\/api\/tools\/item\/([^/]+)\/encode-m4b$/)) && method === "POST") {
      const it = find(m[1]);
      if (!it) return json("Not Found", 404);
      if (tasks.some((x) => x.data.libraryItemId === it.id)) return json("Audiobook is already processing", 400);
      const task = { id: `task-${it.id}`, action: "encode-m4b", title: "Encoding M4b", isFinished: false, isFailed: false, data: { libraryItemId: it.id } };
      tasks.push(task);
      setTimeout(() => { it.media.numAudioFiles = 1; it.updatedAt = Date.now(); tasks.splice(tasks.indexOf(task), 1); }, 3500);
      return json("OK");
    }
    if (path === "/api/tasks") return json({ tasks });
    return json("Not Found", 404);
  }
  return { base, transport, coverUrl: (b) => { const it = find(b.id); return it ? cover(it) : ""; } };
}
