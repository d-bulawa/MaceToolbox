// Audiobookshelf JSON → the shapes the UI uses. Field names checked against Audiobookshelf 2.39.0
// (see CLAUDE.md, "Audiobookshelf API").

const arr = (v) => (Array.isArray(v) ? v : []);
const names = (v) => arr(v).map((x) => (typeof x === "string" ? x : x?.name)).filter(Boolean);

/** Library item (minified list entry or expanded item) → Book. */
export function book(item) {
  const media = item.media || {};
  const md = media.metadata || {};
  const series = arr(md.series)[0];
  const seriesName = md.seriesName || (series ? `${series.name}${series.sequence ? ` #${series.sequence}` : ""}` : "");
  const seqMatch = String(seriesName).match(/#\s*([\d.]+)\s*$/);
  return {
    id: item.id,
    libraryId: item.libraryId,
    folderId: item.folderId,
    path: item.relPath || "",
    title: md.title || item.relPath || "",
    subtitle: md.subtitle || "",
    author: md.authorName || names(md.authors).join(", "),
    authorLF: md.authorNameLF || "",
    narrator: md.narratorName || names(md.narrators).join(", "),
    series: seriesName.replace(/\s*#\s*[\d.]+\s*$/, ""),
    seriesSeq: series?.sequence != null ? Number(series.sequence) : seqMatch ? Number(seqMatch[1]) : null,
    genres: arr(md.genres).filter(Boolean),
    tags: arr(media.tags).filter(Boolean),
    description: md.description || "",
    publisher: md.publisher || "",
    year: md.publishedYear || "",
    language: md.language || "",
    explicit: !!md.explicit,
    asin: md.asin || "",
    duration: Number(media.duration) || 0,
    numAudioFiles: Number(media.numAudioFiles ?? arr(media.audioFiles).length) || 0,
    numChapters: Number(media.numChapters ?? arr(media.chapters).length) || 0,
    size: Number(item.size ?? media.size) || 0,
    addedAt: Number(item.addedAt) || 0,
    updatedAt: Number(item.updatedAt) || 0,
    hasCover: !!media.coverPath,
    missing: !!(item.isMissing || item.isInvalid),
    chapters: arr(media.chapters).map((c) => ({ id: c.id, start: Number(c.start) || 0, end: Number(c.end) || 0, title: c.title || "" })),
  };
}

/** Media progress → { currentTime, duration, progress, isFinished, lastUpdate }. */
export function progress(p) {
  return {
    currentTime: Number(p.currentTime) || 0,
    duration: Number(p.duration) || 0,
    progress: Number(p.progress) || 0,
    isFinished: !!p.isFinished,
    lastUpdate: Number(p.lastUpdate) || 0,
    hidden: !!p.hideFromContinueListening,
  };
}

/** Playback session → { id, tracks: [{ start, duration, url, mime, title }], chapters, currentTime, duration }. */
export function session(s, resolveUrl) {
  return {
    id: s.id,
    itemId: s.libraryItemId,
    currentTime: Number(s.currentTime) || 0,
    duration: Number(s.duration) || 0,
    playMethod: s.playMethod,
    tracks: arr(s.audioTracks).map((tr) => ({
      start: Number(tr.startOffset) || 0, duration: Number(tr.duration) || 0, url: resolveUrl(tr.contentUrl), mime: tr.mimeType || "", title: tr.title || tr.metadata?.filename || "",
    })).sort((a, b) => a.start - b.start),
    chapters: arr(s.chapters).map((c) => ({ id: c.id, start: Number(c.start) || 0, end: Number(c.end) || 0, title: c.title || "" })),
  };
}

export function user(u) {
  const p = u.permissions || {};
  return {
    id: u.id, name: u.username || "", type: u.type || "user",
    isAdmin: u.type === "admin" || u.type === "root",
    canUpdate: !!p.update, canUpload: !!p.upload, canDelete: !!p.delete,
    progress: arr(u.mediaProgress).filter((x) => !x.episodeId),
  };
}

export function library(l) {
  return { id: l.id, name: l.name || "", mediaType: l.mediaType, folders: arr(l.folders).map((f) => ({ id: f.id, path: f.fullPath })) };
}
