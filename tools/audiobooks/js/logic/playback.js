// Track and chapter arithmetic (pure). A book is one or more audio tracks laid end to end
// (track.start = startOffset in the book); chapters are [start, end) ranges on the same time line.

/** Index of the track that plays at position t, and the offset inside it. */
export function trackAt(tracks, t) {
  if (!tracks.length) return { index: -1, offset: 0 };
  let i = 0;
  for (let k = 0; k < tracks.length; k++) if (t >= tracks[k].start - 1e-6) i = k;
  return { index: i, offset: Math.max(0, Math.min(t - tracks[i].start, tracks[i].duration)) };
}

/** Index of the chapter at position t (-1 when there are none). */
export function chapterIndexAt(chapters, t) {
  let idx = -1;
  for (let k = 0; k < chapters.length; k++) if (t >= chapters[k].start - 0.05) idx = k;
  return chapters.length ? Math.max(0, idx) : -1;
}

/**
 * Chapters to show: the book's own, else one per track (multi-file books without chapter marks),
 * else the whole book as one. Titles of derived chapters stay empty; the UI labels them.
 */
export function effectiveChapters(chapters, tracks, duration) {
  const own = (chapters || []).filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
    .map((c, i) => ({ id: c.id ?? i, start: c.start, end: c.end, title: c.title || "" }))
    .sort((a, b) => a.start - b.start);
  if (own.length) return own;
  if ((tracks || []).length > 1) return tracks.map((tr, i) => ({ id: i, start: tr.start, end: tr.start + tr.duration, title: tr.title || "" }));
  return [{ id: 0, start: 0, end: duration || 0, title: "" }];
}

/** Position of the previous-chapter button: restart the chapter unless we are within 3 s of its start. */
export function prevChapterTarget(chapters, t) {
  const i = chapterIndexAt(chapters, t);
  if (i < 0) return 0;
  if (t - chapters[i].start > 3 || i === 0) return chapters[i].start;
  return chapters[i - 1].start;
}

export function nextChapterTarget(chapters, t, duration) {
  const i = chapterIndexAt(chapters, t);
  return i >= 0 && i + 1 < chapters.length ? chapters[i + 1].start : duration;
}

/** Progress 0..1 inside the current chapter. */
export function chapterProgress(ch, t) {
  if (!ch || ch.end <= ch.start) return 0;
  return Math.min(1, Math.max(0, (t - ch.start) / (ch.end - ch.start)));
}

export const SPEEDS = [0.75, 0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.75, 2];
