// Two small charts: the heartbeat strip (Uptime Kuma) and the speed tests. Both have a tooltip per value, and the time
// picked in one of them (ctx.pickAt) is what every card shows: the strips mark it, the speed card shows the test of then.
import { h } from "./dom.js";
import { sparkline, tipOn } from "../../../shared/chart.js";

export const BEAT_COUNT = 40;
/** Uptime Kuma sends UTC times without a zone. */
export const beatTime = (at) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(at) ? at : `${String(at).replace(" ", "T")}Z`);
/** The newest entry at or before a time, null when the list starts later. */
export const entryAt = (list, time, timeOf) => list.filter((x) => timeOf(x) <= time).pop() || null;

/** One bar per heartbeat, newest right; older slots without data stay empty. data-s: up | slow | down | paused | unknown | none */
export function beatStrip(beats, { at = null, tip, onPick }) {
  const shown = beats.slice(-BEAT_COUNT);
  const sel = at == null ? null : entryAt(shown, at, (b) => beatTime(b.at));
  const bars = [];
  for (let i = 0; i < BEAT_COUNT - shown.length; i++) bars.push(h("i", { dataset: { s: "none" } }));
  for (const b of shown) bars.push(tipOn(h("i", { class: `m-datum${sel === b ? " is-on" : ""}`, "data-pick": "", "data-dim": sel && sel !== b ? "" : null, dataset: { s: b.s }, onclick: () => onPick(sel === b ? null : beatTime(b.at)) }), () => tip(b)));
  return h("span", { class: "st-beats", "aria-hidden": "true" }, bars);
}

/** The speed tests as a line with a gradient area: tests [{ at, down, up, ping }], oldest first. */
export function speedChart(tests, { at = null, label, title, text, unit, onPick }) {
  const sel = at == null ? -1 : tests.indexOf(entryAt(tests, at, (x) => Date.parse(x.at)));
  return sparkline(tests.map((x) => ({ v: x.down, x: Date.parse(x.at), title: title(x), text: text(x), label: unit })), { label, sel, focus: true, key: "speed", cls: "st-spark", pick: (i) => onPick(i === sel ? null : Date.parse(tests[i].at)) });
}
