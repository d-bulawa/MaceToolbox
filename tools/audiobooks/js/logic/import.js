// Import helpers (pure): turns picked files or a picked folder into upload jobs for Audiobookshelf
// (POST /api/upload: one job = one book folder Author/[Series/]Title on the NAS), and finds books that
// would benefit from merging into a single m4b (Audiobookshelf's own "M4B encoder").

export const AUDIO_EXT = ["m4b", "m4a", "mp3", "aac", "mp4", "ogg", "oga", "opus", "flac", "wav", "wma", "aiff", "webm", "mka"];
export const EXTRA_EXT = ["jpg", "jpeg", "png", "webp", "opf", "nfo", "txt", "cue"];
// Formats with DRM that Audiobookshelf cannot play; we refuse them with a hint instead of uploading.
export const DRM_EXT = ["aax", "aaxc", "aa", "m4p"];

export const ext = (name) => (String(name).match(/\.([^.\/]+)$/)?.[1] || "").toLowerCase();
const stem = (name) => String(name).replace(/\.[^.\/]+$/, "");
const clean = (s) => String(s || "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();

/** "Ada Fern - Der Leuchtturm" → { author, title }; otherwise only the title. */
export function splitAuthorTitle(name) {
  const m = clean(name).match(/^(.+?)\s+[-–]\s+(.+)$/);
  return m ? { author: m[1].trim(), title: m[2].trim() } : { author: "", title: clean(name) };
}

/**
 * files: [{ name, size, path }] where path is the folder-relative path ("Root/Author/Title/01.mp3")
 * or just the name for a plain file pick. Returns { jobs, skipped: [{ name, reason }] }.
 * Rules: files are grouped by their folder; title = folder, author = the folder above it, series =
 * the folder between them (Author/Series/Title, as Audiobookshelf lays out its library). The picked
 * root folder itself is never an author. Several m4b files in one folder are separate books.
 * A plain pick without folders becomes one book named after the first file.
 */
export function groupFiles(files) {
  const skipped = [];
  const dirs = new Map();
  for (const f of files) {
    const e = ext(f.name);
    if (DRM_EXT.includes(e)) { skipped.push({ name: f.name, reason: "drm" }); continue; }
    if (!AUDIO_EXT.includes(e) && !EXTRA_EXT.includes(e)) { skipped.push({ name: f.name, reason: "type" }); continue; }
    const parts = String(f.path || f.name).split("/").filter(Boolean);
    const dir = parts.slice(0, -1);
    const key = dir.join("/");
    if (!dirs.has(key)) dirs.set(key, { dir, files: [] });
    dirs.get(key).files.push(f);
  }
  const jobs = [];
  for (const { dir, files: list } of dirs.values()) {
    const audio = list.filter((f) => AUDIO_EXT.includes(ext(f.name)));
    if (!audio.length) { for (const f of list) skipped.push({ name: f.name, reason: "noaudio" }); continue; }
    const named = dir.slice(1);   // without the picked root
    if (audio.length > 1 && audio.every((f) => ext(f.name) === "m4b")) {
      for (const f of audio) {
        const at = splitAuthorTitle(stem(f.name));
        jobs.push(job({ title: at.title, author: at.author || clean(named[named.length - 1] || ""), series: "", files: [f] }));
      }
      continue;
    }
    let title, author = "", series = "";
    if (!dir.length) {
      const at = splitAuthorTitle(stem(audio[0].name));
      title = at.title; author = at.author;
    } else {
      title = clean(dir[dir.length - 1]);
      if (named.length >= 3) { author = clean(named[named.length - 3]); series = clean(named[named.length - 2]); }
      else if (named.length === 2) author = clean(named[0]);
      if (!author) { const at = splitAuthorTitle(title); if (at.author) { author = at.author; title = at.title; } }
    }
    jobs.push(job({ title, author, series, files: list }));
  }
  jobs.sort((a, b) => (a.author + a.title).localeCompare(b.author + b.title, "de"));
  return { jobs, skipped };
}

function job({ title, author, series, files }) {
  const audio = files.filter((f) => AUDIO_EXT.includes(ext(f.name)));
  return {
    title, author, series,
    files: files.slice().sort((a, b) => String(a.path || a.name).localeCompare(String(b.path || b.name), "de", { numeric: true })),
    size: files.reduce((s, f) => s + (f.size || 0), 0),
    audioCount: audio.length,
    formats: [...new Set(audio.map((f) => ext(f.name)))],
    // several audio files, not already one m4b per book: merging gives chapters and one file for the apps
    merge: audio.length > 1,
  };
}

/** Books worth merging into one m4b: more than one audio file. */
export function mergeCandidates(books) {
  return books.filter((b) => b.numAudioFiles > 1).sort((a, b) => b.numAudioFiles - a.numAudioFiles);
}

/** 1536 → "1.5 KB" style (decimal units like Finder and DSM). */
export function fmtSize(bytes, locale = "en-US") {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let v = Number(bytes) || 0, i = 0;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v.toLocaleString(locale, { maximumFractionDigits: v < 10 && i ? 1 : 0 })} ${u[i]}`;
}
