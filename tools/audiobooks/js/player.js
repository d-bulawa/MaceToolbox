// Playback controller: opens an Audiobookshelf play session, plays its tracks back to back,
// keeps chapter state, syncs progress (every 15 s while playing, on pause, on page hide), runs the
// sleep timer and feeds the lock screen (Media Session). State goes to store.player for the UI.

import * as S from "./settings.js";
import { trackAt, chapterIndexAt, effectiveChapters, prevChapterTarget, nextChapterTarget } from "./logic/playback.js";
import { startSleep, sleepStatus, retarget, extend } from "./logic/sleep.js";
import { htmlEngine } from "./engine.js";
import { fakeEngine } from "./data/mock-audio.js";
import { t } from "./i18n.js";
import { toast } from "./ui/popover.js";

const SYNC_EVERY = 15;

export function createPlayer(app) {
  const { store } = app;
  const engine = app.mock ? fakeEngine() : htmlEngine();
  let session = null, book = null, tracks = [], chapters = [], track = -1;
  let sleep = null, baseVolume = 1, listened = 0, lastTick = 0, sinceSync = 0, opening = null;
  const rate0 = Number(S.get("rate")) || 1;
  engine.rate = rate0;

  const position = () => (track >= 0 ? tracks[track].start + engine.time : 0);
  const duration = () => session?.duration || book?.duration || 0;

  function publish(patch = {}) {
    const pos = position();
    const ci = chapterIndexAt(chapters, pos);
    const st = sleep ? sleepStatus(sleep, { now: Date.now(), position: pos, rate: engine.rate }) : null;
    store.set({ player: {
      ...store.get().player, book, position: pos, duration: duration(), chapters, chapterIndex: ci,
      playing: !engine.paused, rate: engine.rate,
      sleep: sleep ? { mode: sleep.mode, remaining: st.remaining, minutes: sleep.minutes } : null,
      ...patch,
    } });
  }

  // ── session ──
  async function open(b, { at = null, autoplay = true } = {}) {
    if (book?.id === b.id && session) { if (at != null) await seek(at); if (autoplay) await play(); return; }
    await closeSession();
    book = b; session = null; tracks = []; chapters = effectiveChapters(b.chapters, [], b.duration); track = -1;
    S.set("last", b.id);
    store.set({ player: { status: "loading", book: b, position: at ?? app.progressOf(b.id)?.currentTime ?? 0, duration: b.duration, chapters, chapterIndex: 0, playing: false, rate: engine.rate, sleep: null } });
    opening = (async () => {
      const s = await app.client.play(b.id);
      if (book?.id !== b.id) return;
      session = s; tracks = s.tracks;
      chapters = effectiveChapters(s.chapters, s.tracks, s.duration);
      let start = at ?? (s.currentTime > 0 && s.currentTime < s.duration - 2 ? s.currentTime : 0);
      await loadAt(start);
      mediaSession();
      publish({ status: "ready" });
    })();
    try { await opening; } catch (err) {
      publish({ status: "error", error: err?.message || String(err) });
      toast(t("Playback failed: {msg}", { msg: err?.message || String(err) }), { error: true });
      return;
    } finally { opening = null; }
    if (autoplay) await play();
  }

  async function loadAt(t0) {
    const { index, offset } = trackAt(tracks, t0);
    if (index < 0) throw new Error(t("This audiobook has no audio files."));
    if (index !== track) { track = index; await engine.load(tracks[index].url, { offset, duration: tracks[index].duration }); }
    else engine.time = offset;
  }

  async function closeSession() {
    if (!session) return;
    const s = session;
    await flush();
    app.client.close(s.id, { currentTime: position(), timeListened: 0, duration: duration() });
  }

  // ── transport ──
  async function play() {
    if (opening) await opening.catch(() => {});
    if (!session) { if (book) return open(book, { at: store.get().player?.position ?? null }); return; }
    lastTick = performance.now();
    try { await engine.play(); } catch (err) { toast(t("Playback failed: {msg}", { msg: err?.message || String(err) }), { error: true }); }
    publish();
  }
  function pause() { engine.pause(); flush(); publish(); }
  function toggle() { if (engine.paused) play(); else pause(); }
  async function seek(t0) {
    if (!session) { store.set({ player: { ...store.get().player, position: t0 } }); return; }
    const t1 = Math.max(0, Math.min(duration() - 0.5, t0));
    const was = !engine.paused;
    await loadAt(t1);
    if (was && engine.paused) await engine.play().catch(() => {});
    sleep = retarget(sleep, { position: t1, chapters, duration: duration() });
    publish();
    mediaPosition();
  }
  const skip = (d) => seek(position() + d);
  const prevChapter = () => seek(prevChapterTarget(chapters, position()));
  const nextChapter = () => seek(nextChapterTarget(chapters, position(), duration()));
  function setRate(r) { engine.rate = r; S.set("rate", r); publish(); mediaPosition(); }

  // ── sleep timer ──
  function setSleep(mode, minutes) {
    engine.volume = baseVolume;
    sleep = mode === "off" ? null : startSleep(mode, { minutes, now: Date.now(), position: position(), chapters, duration: duration() });
    S.setJson("sleep", sleep ? { mode, minutes } : null);
    publish();
    if (sleep && engine.paused && session) play();
  }
  function extendSleep(min = 5) { sleep = extend(sleep, min, Date.now()); engine.volume = baseVolume; publish(); }
  function checkSleep() {
    if (!sleep || engine.paused) return;
    const st = sleepStatus(sleep, { now: Date.now(), position: position(), rate: engine.rate });
    if (st.fire) {
      sleep = null;
      engine.pause();
      engine.volume = baseVolume;
      flush();
      toast(t("Sleep timer: playback stopped."));
    } else engine.volume = baseVolume * st.volume;
  }

  // ── progress sync ──
  function tickListened() {
    const now = performance.now();
    if (!engine.paused && lastTick) { const d = Math.min(5, (now - lastTick) / 1000); listened += d; sinceSync += d; }
    lastTick = now;
  }
  async function flush() {
    tickListened();
    if (!session) return;
    const payload = { currentTime: position(), timeListened: listened, duration: duration() };
    listened = 0; sinceSync = 0;
    app.noteProgress(book.id, payload.currentTime, payload.duration);
    try { await app.client.sync(session.id, payload); } catch (err) {
      if (err?.kind === "notfound") session = null;   // server restarted: next play opens a new session
    }
  }

  engine.on("time", () => {
    tickListened();
    checkSleep();
    if (sinceSync >= SYNC_EVERY) flush();
    publish();
  });
  engine.on("play", () => { lastTick = performance.now(); publish(); if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing"; });
  engine.on("pause", () => { publish(); if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused"; });
  engine.on("error", () => { if (session) publish({ status: "error" }); });
  engine.on("ended", async () => {
    if (track + 1 < tracks.length) {
      await loadAt(tracks[track + 1].start);
      engine.play().catch(() => {});
      return;
    }
    // end of the book
    if (sleep?.mode === "title") { sleep = null; engine.volume = baseVolume; }
    await flush();
    try { await app.client.setProgress(book.id, { isFinished: true, currentTime: duration(), duration: duration() }); } catch { /* next sync retries */ }
    app.noteProgress(book.id, duration(), duration(), true);
    toast(t("Finished: {title}", { title: book.title }));
    publish();
  });
  window.addEventListener("pagehide", () => { if (session) { tickListened(); app.client.close(session.id, { currentTime: position(), timeListened: listened, duration: duration() }); } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });

  // ── lock screen / headphones ──
  function mediaSession() {
    if (!("mediaSession" in navigator) || !book) return;
    const art = app.coverUrl(book);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: book.title, artist: book.author, album: book.series || "Mace Audiobooks", artwork: art ? [{ src: art, sizes: "400x400" }] : [] });
      const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch { /* unsupported */ } };
      set("play", () => play()); set("pause", () => pause());
      set("seekbackward", (d) => skip(-(d.seekOffset || 15))); set("seekforward", (d) => skip(d.seekOffset || 30));
      set("previoustrack", () => prevChapter()); set("nexttrack", () => nextChapter());
      set("seekto", (d) => seek(d.seekTime));
    } catch { /* ignore */ }
  }
  function mediaPosition() {
    try { navigator.mediaSession?.setPositionState?.({ duration: duration(), position: Math.min(position(), duration()), playbackRate: engine.rate }); } catch { /* ignore */ }
  }

  /** After reload: show the last book paused in the mini player; the session opens on Play. */
  function restore(b) {
    if (!b || book) return;
    book = b; chapters = effectiveChapters(b.chapters, [], b.duration);
    store.set({ player: { status: "idle", book: b, position: app.progressOf(b.id)?.currentTime || 0, duration: b.duration, chapters, chapterIndex: chapterIndexAt(chapters, app.progressOf(b.id)?.currentTime || 0), playing: false, rate: engine.rate, sleep: null } });
  }

  return { open, play, pause, toggle, seek, skip, prevChapter, nextChapter, setRate, setSleep, extendSleep, restore, get book() { return book; } };
}
