// Time helpers (pure). Positions are seconds in the whole book, as Audiobookshelf counts them.

const pad = (n) => String(n).padStart(2, "0");

/** 3725 → "1:02:05", 125 → "2:05". Negative values get a leading minus. */
export function fmtClock(sec) {
  if (!Number.isFinite(sec)) return "0:00";
  const neg = sec < 0;
  let s = Math.floor(Math.abs(sec) + 1e-6);
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  return (neg ? "-" : "") + (h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`);
}

/** Hours and minutes for labels: 29580 → { h: 8, m: 13 } (rounded to the minute). */
export function hm(sec) {
  const total = Math.max(0, Math.round((Number(sec) || 0) / 60));
  return { h: Math.floor(total / 60), m: total % 60 };
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
