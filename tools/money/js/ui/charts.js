// Charts as plain SVG, drawn at the real width (ResizeObserver) so text stays readable on phones.
// Colours come from the --chart-* tokens through CSS classes (mn-c1 … mn-c7, mn-cother), never literals.
// Every chart has a table twin (see overview.js); values are never only in the picture. Tooltip, crosshair, picking a
// segment and the small trend graphs come from tools/shared/chart.js.
import { svgEl as s, areaPath, barFill, mark, scrub, sparkline } from "../../../shared/chart.js";
import { t, locale, getLang } from "../i18n.js";
import { monthLabel } from "../model/dates.js";
import { money, date, month } from "./fmt.js";
import { niceTicks } from "../model/stats.js";

export { niceTicks };

/** "1.5K" / "1,5 Tsd." style short axis label for an amount in cents. */
export const axisLabel = (cents) => new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(cents / 100);

/** Calls draw(width, height) now and whenever the box changes its size (it grows with the box beside it); returns the box. */
export function responsive(box, draw) {
  let last = "";
  const run = () => { const w = Math.floor(box.clientWidth), H = Math.max(MIN_H, Math.floor(box.clientHeight)); if (w > 0 && `${w}x${H}` !== last) { last = `${w}x${H}`; draw(w, H); } };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(run).observe(box);
  queueMicrotask(run);
  return box;
}

const MIN_H = 230;   // min-height of .mn-chartbox in mn.css
const AXIS = { left: 46, right: 10, top: 10, bottom: 26 };

function yAxis(svg, ticks, y, w, { zero = true } = {}) {
  for (const v of ticks) {
    svg.append(s("line", { x1: AXIS.left, x2: w - AXIS.right, y1: y(v), y2: y(v), class: v === 0 && zero ? "mn-axis mn-zero" : "mn-grid" }));
    svg.append(s("text", { x: AXIS.left - 6, y: y(v), class: "mn-tick", "text-anchor": "end", "dominant-baseline": "middle" }, axisLabel(v)));
  }
}

/** Grouped bars per month: months [{ ym, income, expenses }]. picked = ym or null, onPick(ym) on a click. */
export function barChart(box, months, { labelIncome, labelExpenses, describe, currency, picked = null, onPick }) {
  return responsive(box, (w, H) => {
    const plotW = w - AXIS.left - AXIS.right, plotH = H - AXIS.top - AXIS.bottom;
    const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
    const ticks = niceTicks(0, max, 4);
    const top = ticks[ticks.length - 1] || 1;
    const y = (v) => AXIS.top + plotH - (v / top) * plotH;
    const svg = s("svg", { viewBox: `0 0 ${w} ${H}`, width: w, height: H, role: "group", "aria-label": describe, class: "mn-svg" });
    yAxis(svg, ticks, y, w);
    const fills = { income: barFill(svg, "var(--chart-2)"), expenses: barFill(svg, "var(--chart-1)") };
    const band = plotW / months.length;
    const bw = Math.max(3, Math.min(22, band * 0.36));
    const every = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(plotW / 72))));
    months.forEach((m, i) => {
      const cx = AXIS.left + band * (i + 0.5);
      const g = s("g", {}, s("rect", { x: cx - band / 2, y: AXIS.top, width: band, height: plotH, class: "m-chart-hit" }));
      for (const [k, v, dx] of [["income", m.income, -bw - 1], ["expenses", m.expenses, 1]]) {
        const hgt = Math.max(v > 0 ? 2 : 0, y(0) - y(v));
        if (hgt) g.append(s("rect", { x: cx + dx, y: y(0) - hgt, width: bw, height: hgt, rx: Math.min(3, bw / 2), fill: fills[k] }));
      }
      const name = monthLabel(m.ym, getLang(), "long");
      mark(g, { key: `month:${m.ym}`, on: picked === m.ym, off: !!picked && picked !== m.ym, pick: onPick ? () => onPick(m.ym) : null,
        label: `${name}: ${labelIncome} ${money(m.income, currency)}, ${labelExpenses} ${money(m.expenses, currency)}`,
        tip: () => ({ title: name, rows: [{ color: "var(--chart-2)", label: labelIncome, value: money(m.income, currency) }, { color: "var(--chart-1)", label: labelExpenses, value: money(m.expenses, currency) }, { label: t("Net"), value: money(m.income - m.expenses, currency, { sign: true }) }] }) });
      svg.append(g);
      if (i % every === 0) svg.append(s("text", { x: cx, y: H - 8, class: "mn-tick", "text-anchor": "middle" }, monthLabel(m.ym, getLang(), "short")));
    });
    box.replaceChildren(svg);
  });
}

/**
 * Line with a gradient area for a balance: points [{ date, balance }]. band { from, to } marks the picked span,
 * dots = dates with a dot (bookings of the picked category), onPick(point) on a click.
 */
export function lineChart(box, points, { describe, currency, band = null, dots = null, onPick }) {
  return responsive(box, (w, H) => {
    const plotW = w - AXIS.left - AXIS.right, plotH = H - AXIS.top - AXIS.bottom;
    const vals = points.map((p) => p.balance);
    const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4);
    const lo = ticks[0], hi = ticks[ticks.length - 1] || 1;
    const y = (v) => AXIS.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
    const t0 = Date.parse(points[0].date), t1 = Date.parse(points[points.length - 1].date);
    const x = (d) => AXIS.left + (t1 === t0 ? plotW / 2 : ((Date.parse(d) - t0) / (t1 - t0)) * plotW);
    const svg = s("svg", { viewBox: `0 0 ${w} ${H}`, width: w, height: H, role: "group", "aria-label": describe, class: "mn-svg m-trend" });
    yAxis(svg, ticks, y, w);
    if (band) {
      const at = (d) => Math.min(w - AXIS.right, Math.max(AXIS.left, x(d))), a = at(band.from), b = Math.max(a + 3, at(band.to));
      svg.append(s("rect", { x: a, y: AXIS.top, width: b - a, height: plotH, rx: 4, class: "m-chart-band" }));
    }
    const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)} ${y(p.balance).toFixed(1)}`).join("");
    if (points.length > 1) {
      const base = y(Math.max(lo, 0)).toFixed(1);
      svg.append(areaPath(svg, `${line}L${x(points[points.length - 1].date).toFixed(1)} ${base}L${x(points[0].date).toFixed(1)} ${base}Z`));
      svg.append(s("path", { d: line, class: "m-chart-line" }));
    }
    for (const p of dots ? points.filter((q) => dots.has(q.date)) : []) svg.append(s("circle", { cx: x(p.date), cy: y(p.balance), r: 3.5, class: "mn-dot mn-dot-cat" }));
    const last = points[points.length - 1];
    svg.append(s("circle", { cx: x(last.date), cy: y(last.balance), r: 4, class: "mn-dot" }));
    // x labels: first of the month on a few evenly spread months
    const months = [...new Set(points.map((p) => p.date.slice(0, 7)))];
    const every = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(plotW / 80))));
    let lastX = -Infinity;     // values on irregular days (assets) can lie close together: no label over another
    months.forEach((ym, i) => { if (i % every) return; const first = points.find((p) => p.date.startsWith(ym)); const lx = Math.min(Math.max(x(first.date), AXIS.left + 12), w - 28); if (lx - lastX < 62) return; lastX = lx; svg.append(s("text", { x: lx, y: H - 8, class: "mn-tick", "text-anchor": "middle" }, monthLabel(ym, getLang(), "short"))); });
    scrub(svg, points.map((p) => ({ x: x(p.date), y: y(p.balance) })), { left: AXIS.left, right: w - AXIS.right, top: AXIS.top, bottom: H - AXIS.bottom }, {
      label: describe, key: "line", pick: onPick ? (i) => onPick(points[i]) : null,
      tip: (i) => ({ title: date(points[i].date), rows: [{ color: "var(--chart-2)", value: money(points[i].balance, currency) }, i ? { label: t("since the point before"), value: money(points[i].balance - points[i - 1].balance, currency, { sign: true }) } : null] }) });
    box.replaceChildren(svg);
  });
}

/**
 * Donut of shares: items [{ cat, total, share }], classes[i] the color class and names[i] the label of each.
 * picked = cat or null, onPick(item) on a click. The list beside it is the keyboard way to the same choice.
 */
export function donut(items, classes, { size = 176, ring = 26, describe, centerTop = "", centerBottom = "", names = [], value = String, picked = null, onPick } = {}) {
  const r = (size - ring) / 2, c = size / 2, C = 2 * Math.PI * r;
  const svg = s("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img", "aria-label": describe, class: "mn-donut" });
  svg.append(s("circle", { cx: c, cy: c, r, fill: "none", class: "mn-donut-track", "stroke-width": ring }));
  let acc = 0;
  items.forEach((it, i) => {
    const len = it.share * C;
    if (len <= 0) return;
    const gap = items.length > 1 ? Math.min(2, len / 3) : 0;
    const arc = s("circle", { cx: c, cy: c, r, fill: "none", class: classes[i], "stroke-width": ring, "stroke-dasharray": `${Math.max(0.1, len - gap)} ${C}`, "stroke-dashoffset": -acc, transform: `rotate(-90 ${c} ${c})` });
    svg.append(mark(arc, { key: `arc:${it.cat}`, focus: false, on: picked === it.cat, off: !!picked && picked !== it.cat, pick: onPick ? () => onPick(it) : null,
      tip: () => ({ title: names[i], rows: [{ color: `var(--chart-${classes[i].slice(4)})`, ...value(it) }] }) }));
    acc += len;
  });
  svg.append(s("text", { x: c, y: c - 2, class: "mn-donut-top", "text-anchor": "middle" }, centerTop));
  svg.append(s("text", { x: c, y: c + 15, class: "mn-donut-sub", "text-anchor": "middle" }, centerBottom));
  return svg;
}

/** Small trend graph of amounts: points [{ date | ym, value }], oldest first; null when there is no history yet. */
export function trend(points, { currency, label = "", tone = null, sel = -1, cls = "" }) {
  const c = tone ? `var(--chart-${tone})` : null;
  return sparkline(points.map((p) => ({ v: p.value, x: Date.parse(p.date || `${p.ym}-01`), title: p.date ? date(p.date) : month(p.ym, "long"), text: money(p.value, currency) })), { label, color: c, sel, cls });
}
