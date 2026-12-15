// Silent stand-in for <audio> in the mock and the Pages demo: same interface as engine.js's
// htmlEngine, the clock advances with the playback rate. No audio files are shipped.

export function fakeEngine() {
  let time = 0, duration = 0, rate = 1, volume = 1, playing = false, timer = null, last = 0;
  const handlers = {};
  const emit = (ev) => handlers[ev]?.forEach((fn) => fn());
  const tick = () => {
    const now = performance.now();
    time = Math.min(duration, time + ((now - last) / 1000) * rate);
    last = now;
    emit("time");
    if (time >= duration) { stop(); emit("ended"); }
  };
  const stop = () => { playing = false; clearInterval(timer); timer = null; emit("pause"); };
  return {
    fake: true,
    load(url, { duration: d = 0, offset = 0 } = {}) { duration = d; time = offset; emit("time"); return Promise.resolve(); },
    play() { if (playing) return Promise.resolve(); playing = true; last = performance.now(); timer = setInterval(tick, 250); emit("play"); return Promise.resolve(); },
    pause() { if (playing) stop(); },
    get time() { return time; }, set time(v) { time = Math.max(0, Math.min(duration, v)); emit("time"); },
    get paused() { return !playing; },
    get rate() { return rate; }, set rate(v) { rate = v; },
    get volume() { return volume; }, set volume(v) { volume = v; },
    on(ev, fn) { (handlers[ev] ||= []).push(fn); },
    destroy() { clearInterval(timer); },
  };
}
