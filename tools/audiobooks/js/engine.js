// The real audio engine: one <audio> element that plays one track of a book at a time.
// Same interface as data/mock-audio.js (load/play/pause/time/rate/volume/on).
// iOS ignores element volume, so the sleep timer's fade-out only works on desktop and Android
// (playback still stops on time on iOS).

export function htmlEngine() {
  const a = new Audio();
  a.preload = "auto";
  a.preservesPitch = true;
  const handlers = {};
  const emit = (ev) => handlers[ev]?.forEach((fn) => fn());
  a.addEventListener("timeupdate", () => emit("time"));
  a.addEventListener("seeked", () => emit("time"));
  a.addEventListener("ended", () => emit("ended"));
  a.addEventListener("play", () => emit("play"));
  a.addEventListener("pause", () => emit("pause"));
  a.addEventListener("waiting", () => emit("waiting"));
  a.addEventListener("playing", () => emit("playing"));
  a.addEventListener("error", () => emit("error"));
  let rate = 1;
  return {
    fake: false,
    load(url, { offset = 0 } = {}) {
      return new Promise((resolve, reject) => {
        const done = () => { cleanup(); try { a.currentTime = offset; } catch { /* not seekable yet */ } a.playbackRate = rate; resolve(); };
        const fail = () => { cleanup(); reject(new Error(a.error?.message || "Audio could not be loaded")); };
        const cleanup = () => { a.removeEventListener("loadedmetadata", done); a.removeEventListener("error", fail); };
        a.addEventListener("loadedmetadata", done);
        a.addEventListener("error", fail);
        a.src = url;
        a.load();
      });
    },
    play() { return a.play(); },
    pause() { a.pause(); },
    get time() { return a.currentTime || 0; }, set time(v) { try { a.currentTime = v; } catch { /* ignore */ } },
    get paused() { return a.paused; },
    get rate() { return rate; }, set rate(v) { rate = v; a.playbackRate = v; a.defaultPlaybackRate = v; },
    get volume() { return a.volume; }, set volume(v) { a.volume = Math.max(0, Math.min(1, v)); },
    on(ev, fn) { (handlers[ev] ||= []).push(fn); },
    destroy() { a.pause(); a.removeAttribute("src"); a.load(); },
  };
}
