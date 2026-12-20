// Par timer for drills: random start delay (2–4 s), start beep, running clock, a second beep at the par time.
// Tones come from Web Audio (created on the Start tap, so the browser allows sound); nothing is recorded.
import { h, btn } from "./dom.js";
import { startDelay } from "../model/drills.js";
import { t, num } from "../i18n.js";

export function parTimer(par0) {
  let ctx = null, timer = 0, raf = 0, t0 = 0, state = "idle", parBeeped = false;
  const clock = h("output", { class: "gn-parclock", "aria-live": "off" }, "0.00");
  const status = h("p", { class: "gn-parstatus", "aria-live": "polite" }, t("Ready"));
  const par = h("input", { class: "m-input gn-parin", type: "text", inputmode: "decimal", value: par0 ? num(par0, par0 % 1 ? 1 : 0) : "", "aria-label": t("Par Time in Seconds"), placeholder: t("none") });
  const parValue = () => { const v = Number(String(par.value).replace(",", ".")); return v > 0 && v < 600 ? v : 0; };
  const go = btn(t("Start"), () => (state === "idle" ? start() : stop()), { iconName: "target", cls: "gn-parbtn" });
  const label = go.querySelector("span");

  function beep(freq = 2200, ms = 180) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + ms / 1000 + 0.02);
  }
  const fmt = (s) => num(s, 2);
  function tick() {
    const s = (performance.now() - t0) / 1000;
    clock.textContent = fmt(s);
    const p = parValue();
    if (p && !parBeeped && s >= p) { parBeeped = true; beep(1500, 260); clock.dataset.over = "true"; status.textContent = t("Par time reached"); }
    raf = requestAnimationFrame(tick);
  }
  function start() {
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.(); } catch { ctx = null; }
    state = "wait"; parBeeped = false; delete clock.dataset.over;
    clock.textContent = fmt(0); status.textContent = t("Stand by…"); label.textContent = t("Stop");
    timer = setTimeout(() => { state = "run"; t0 = performance.now(); beep(); status.textContent = t("Go"); tick(); }, startDelay());
  }
  function stop() {
    clearTimeout(timer); cancelAnimationFrame(raf);
    if (state === "run") { const s = (performance.now() - t0) / 1000; clock.textContent = fmt(s); status.textContent = t("Stopped at {s} s", { s: fmt(s) }); }
    else status.textContent = t("Ready");
    state = "idle"; label.textContent = t("Start");
  }
  const el = h("div", { class: "gn-par" },
    h("div", { class: "gn-parrow" }, clock, h("label", { class: "gn-parlabel" }, h("span", { class: "m-label" }, t("Par (s)")), par), go),
    status,
    h("p", { class: "m-hint" }, t("Random start after 2–4 s, a second beep at the par time. Tap Stop after your last shot (or let a partner do it).")));
  return { el, destroy() { stop(); try { ctx?.close(); } catch { /* ignore */ } ctx = null; } };
}
