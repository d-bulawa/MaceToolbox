// Sleep timer (pure): stop after a set time, at the end of the chapter or at the end of the book.
// The player asks sleepStatus() every tick; the last FADE seconds fade the volume out.
//
// timer = { mode: "minutes", endsAt }            wall clock (ms) when playback stops
//       | { mode: "chapter" | "title", target }  book position (s) where playback stops

import { chapterIndexAt } from "./playback.js";

export const FADE = 10;
export const SLEEP_MINUTES = [5, 10, 15, 30, 45, 60, 90];

export function startSleep(mode, { minutes = 30, now, position = 0, chapters = [], duration = 0 }) {
  if (mode === "minutes") return { mode, minutes, endsAt: now + minutes * 60000 };
  if (mode === "chapter") return { mode, target: chapterEnd(chapters, position, duration) };
  if (mode === "title") return { mode, target: duration };
  return null;
}

function chapterEnd(chapters, t, duration) {
  const i = chapterIndexAt(chapters, t);
  return i >= 0 ? chapters[i].end : duration;
}

/** After the user jumped (seek, chapter tap): "end of chapter" follows to the new chapter. */
export function retarget(timer, { position, chapters, duration }) {
  if (timer?.mode !== "chapter") return timer;
  return { ...timer, target: chapterEnd(chapters, position, duration) };
}

/** Add minutes to a running minutes timer (the "+5 min" button). */
export function extend(timer, minutes, now) {
  if (timer?.mode !== "minutes") return timer;
  return { ...timer, endsAt: Math.max(timer.endsAt, now) + minutes * 60000 };
}

/**
 * { remaining: seconds of wall-clock time left, fire: stop now, volume: 0..1 fade factor }.
 * Position-based modes divide by the playback rate (1.5× reaches the chapter end sooner).
 */
export function sleepStatus(timer, { now, position, rate = 1 }) {
  if (!timer) return { remaining: Infinity, fire: false, volume: 1 };
  const remaining = timer.mode === "minutes" ? (timer.endsAt - now) / 1000 : (timer.target - position) / Math.max(0.25, rate);
  const fire = remaining <= 0.05;
  const volume = fire ? 0 : Math.min(1, Math.max(0.05, remaining / FADE));
  return { remaining: Math.max(0, remaining), fire, volume };
}
