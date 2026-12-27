// Keeps the screen on while something is read or followed with full hands. Usage:
//   const stop = keepAwake();   // when the view opens, best inside the tap that opens it
//   stop();                     // when it closes
// The browser may refuse the lock without a tap (Safari) or take it back (battery, another app in front), so it is asked
// for again with every tap and whenever the page is in front again. Where there is no lock (plain http in the home
// network, older browsers) or it does nothing (home screen apps on older iPads, WebKit bug 254545), a tiny silent video
// runs instead: a playing video with sound keeps the screen on. awake.mp4 is our own (black, 12 s, silent).

export function keepAwake() {
  const home = navigator.standalone === true;   // opened from the home screen of an iPad or iPhone
  let lock = null, asking = false, gone = false, refused = !navigator.wakeLock, video = null;

  async function ask() {
    if (gone || lock || asking || refused || document.hidden) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (gone) got.release().catch(() => {});
      else { lock = got; got.addEventListener("release", () => { if (lock === got) lock = null; }); if (!home) hush(); }
    } catch { if (navigator.userActivation?.isActive !== false) refused = !document.hidden; }
    asking = false;
  }
  const hush = () => { video?.pause(); video?.remove(); video = null; };
  function play() {
    if (gone || document.hidden || !(refused || home)) return;
    if (!video) {
      video = document.createElement("video");
      Object.assign(video, { src: new URL("./awake.mp4", import.meta.url).href, playsInline: true, disableRemotePlayback: true, tabIndex: -1 });
      video.setAttribute("aria-hidden", "true");
      video.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none";
      // not `loop`: Safari lets the screen go dark during looped videos
      video.addEventListener("timeupdate", () => { if (video && video.currentTime > 8) video.currentTime = Math.random(); });
      document.body.append(video);
    }
    if (video.paused) video.play().catch(() => { /* needs a tap: the next one tries again */ });
  }
  const again = () => { ask(); play(); };
  const seen = () => { if (!document.hidden) again(); };
  const taps = ["pointerup", "touchend", "click", "keydown"];
  for (const type of taps) document.addEventListener(type, again, true);
  document.addEventListener("visibilitychange", seen);
  again();

  return () => {
    gone = true;
    for (const type of taps) document.removeEventListener(type, again, true);
    document.removeEventListener("visibilitychange", seen);
    lock?.release().catch(() => {}); lock = null;
    hush();
  };
}
