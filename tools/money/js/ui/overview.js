// Overview: income and spending for the chosen period, by month, by category, and the balance curve.
// Every chart has a table twin (Chart | Table switch) so the values are readable without the picture.
// The charts filter each other (crossFilter): a picked month narrows the categories and key figures and marks its days
// in the balance, a picked category narrows the months and key figures and dots its bookings on the balance.
import { h, icon, seg, clear } from "./dom.js";
import { t, tn, num } from "../i18n.js";
import { money, month, date } from "./fmt.js";
import { mountFilters } from "./filters.js";
import { barChart, lineChart, donut, trend } from "./charts.js";
import { CHART_ORDER, crossFilter, mark } from "../../../shared/chart.js";
import { filterChips } from "../../../shared/viewbar.js";
import { catNamer } from "./cats.js";
import { alertLine } from "./alerts.js";
import { colorSlots } from "../model/colors.js";
import { buildView, DEFAULT_FILTERS } from "../model/view.js";
import { wealth, wealthHistory } from "../model/assets.js";
import { totals, byMonth, byCategory, filterRows, topN, balanceSeries, monthEndBalances } from "../model/stats.js";
import { addDays, addMonths, monthOf } from "../model/dates.js";

const colorClass = CHART_ORDER.map((n) => `mn-c${n}`);
const pct = (x) => `${num(x * 100, x > 0 && x < 0.1 ? 1 : 0)} %`;

export function mountOverview(app, root) {
  const { store } = app;
  const mode = { months: "chart", cats: "chart", balance: "chart" };
  const xf = crossFilter(() => draw());
  const abox = h("div", { class: "mn-alertbox" });
  const wbox = h("div");
  const fbox = h("div");
  const body = h("div", { class: "mn-ovbody" });
  clear(root, h("div", { class: "mn-overview" }, abox, wbox, fbox, body));
  const filters = mountFilters(app, fbox, { search: false });

  const card = (key, title, hint, content, redraw, { wide = false } = {}) => {
    const sw = seg([["chart", t("Chart")], ["table", t("Table")]], mode[key], (v) => { mode[key] = v; redraw(); }, t("Show {name} as", { name: title }));
    return h("section", { class: `mn-card mn-chartcard${wide ? " mn-span2" : ""}`, "aria-label": title },
      h("div", { class: "mn-charthead" }, h("div", {}, h("h2", { class: "mn-h3" }, title), hint ? h("p", { class: "m-hint mn-charthint" }, hint) : null), sw),
      content);
  };

  function kpi(label, value, sub, { tone, graph } = {}) {
    return h("div", { class: "mn-kpi", "data-tone": tone || null }, h("div", { class: "mn-kpitext" }, h("span", { class: "mn-kpilabel" }, label), h("b", {}, value), sub ? h("span", { class: "mn-kposub m-hint" }, sub) : null), graph);
  }

  /** Everything owned today: accounts plus digital and physical assets. Not touched by the filters below. */
  function drawWealth() {
    const s = store.get(), w = wealth(s.docs, s.vaults);
    clear(wbox);
    if (!w.accountCount && !w.digitalCount && !w.physicalCount) return;
    const parts = [
      ["accounts", t("Bank Accounts"), w.accounts, tn(w.accountCount, "{n} account", "{n} accounts"), "c3", () => app.setTab("accounts")],
      ["digital", t("Digital Assets"), w.digital, tn(w.digitalCount, "{n} asset", "{n} assets"), "c1", () => openAssets("digital")],
      ["physical", t("Physical Assets"), w.physical, tn(w.physicalCount, "{n} asset", "{n} assets"), "c2", () => openAssets("physical")]];
    const openAssets = (group) => { store.set({ assetGroup: group }); app.setTab("assets"); };
    const plus = parts.reduce((a, p) => a + Math.max(0, p[2]), 0);
    const past = wealthHistory(s.docs, s.vaults);
    const graph = (key, label, cls, tone) => trend(past.map((p) => ({ ym: p.ym, value: p[key] })), { currency: w.currency, label: label ? t("{name}: trend by month", { name: label }) : "", cls, tone });
    const hints = [w.estimated ? t("Some accounts have no statement balance yet, so their part is only an estimate.") : "", w.skipped.length ? t("Other currencies are left out: {names}.", { names: w.skipped.map((d) => (d.kind === "assets" ? t("Assets") : d.name)).join(", ") }) : ""].filter(Boolean);
    wbox.append(h("section", { class: "mn-card mn-wealth", "aria-label": t("Total Wealth") },
      h("div", { class: "mn-wealthhead" }, h("div", {}, h("h2", { class: "mn-kpilabel" }, t("Total Wealth")), h("b", { class: "mn-wealthsum" }, money(w.total, w.currency))),
        graph("total", t("Total Wealth"), "mn-wealthtrend"),
        w.digitalCount || w.physicalCount ? null : h("button", { type: "button", class: "m-btn mn-small", "data-variant": "ghost", onclick: () => { store.set({ assetGroup: "all", assetForm: true }); app.setTab("assets"); } }, icon("plus", { cls: "" }), h("span", {}, t("Add Asset")))),
      plus ? h("div", { class: "mn-wealthbar", "aria-hidden": "true" }, parts.filter((p) => p[2] > 0).map((p) => h("i", { class: `mn-bg-${p[4]}`, style: { flexGrow: String(p[2] / plus) } }))) : null,
      h("div", { class: "mn-wealthparts" }, parts.map(([key, label, value, sub, color, go]) => h("button", { type: "button", class: "mn-wealthpart", "data-part": key, onclick: go },
        h("span", { class: "mn-wealthtext" }, h("span", { class: "mn-wealthname" }, h("i", { class: `mn-sw mn-bg-${color}` }), label), h("b", {}, money(value, w.currency)), h("span", { class: "m-hint" }, sub)),
        past.some((p) => p[key]) ? graph(key, "", "", color.slice(1)) : null))),
      hints.length ? h("p", { class: "m-hint mn-wealthhint" }, hints.join(" ")) : null));
  }

  function table(head, rows, numCols = []) {
    return h("div", { class: "mn-tablebox" }, h("table", { class: "m-table mn-datatable" },
      h("thead", {}, h("tr", {}, head.map((c, i) => h("th", { scope: "col", class: numCols.includes(i) ? "m-num" : null }, c)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => h("td", { "data-label": head[i], class: numCols.includes(i) ? "m-num" : null }, c)))))));
  }

  function draw() {
    const s = store.get();
    const name = catNamer(s.docs);
    clear(body);
    if (!s.accounts.length || !Object.values(s.docs).some((d) => Object.keys(d.txns || {}).length)) {
      return body.append(h("div", { class: "mn-empty" }, icon("chart", { cls: "mn-emptyico" }), h("b", {}, t("No bookings yet")), h("p", {}, t("Import a statement to see your overview here.")), h("button", { type: "button", class: "m-btn", onclick: () => app.setTab("import") }, icon("upload", { cls: "" }), h("span", {}, t("Import a Statement")))));
    }
    const v = buildView(s, s.filters);
    const cur = v.currency;
    if (v.skipped.length) body.append(h("div", { class: "m-notice", role: "status", "data-level": "warn" }, h("span", {}, t("Accounts in another currency are left out: {names}.", { names: v.skipped.map((d) => d.name).join(", ") }))));
    // what is picked in the charts; a pick that the filters above no longer contain is dropped
    const months = byMonth(v.rows, v.range.from, v.range.to);
    const catsAll = byCategory(v.periodRows, "out"), catsTop = topN(catsAll, 7);
    if (xf.get("month") && !months.some((m) => m.ym === xf.get("month"))) xf.drop("month");
    if (xf.get("cat") && !catsTop.some((c) => c.cat === xf.get("cat"))) xf.drop("cat");
    const ym = xf.get("month"), cat = xf.get("cat");
    const restOf = catsAll.slice(6).map((c) => c.cat);
    const catSet = cat ? new Set(cat === "__rest" ? restOf : [cat]) : null;
    const inMonth = (r) => !ym || monthOf(r.date) === ym, inCat = (r) => !catSet || catSet.has(r.category);
    const rows = v.rows.filter((r) => inMonth(r) && inCat(r));
    const monthEnd = ym ? addDays(addMonths(`${ym}-01`, 1), -1) : null;
    const pickMonth = (m) => xf.toggle("month", m, month(m, "long"));

    const tot = totals(rows);
    const series = balanceSeries(v.docs, v.range);
    const lastBal = series.points.filter((p) => !monthEnd || p.date <= monthEnd).pop();
    // trend of the key figures: the months shown, for a short period the twelve months up to it
    const monthly = v.rows.filter(inCat);
    const shownMonths = catSet && months.length ? byMonth(monthly, months[0].ym, months[months.length - 1].ym) : months;
    let past = shownMonths;
    if (months.length < 3 && v.all.length) {
      const to = v.range.to || v.all[0].date, oldest = v.all[v.all.length - 1].date, year = addMonths(`${monthOf(to)}-01`, -11);
      const from = oldest > year ? oldest : year;
      past = byMonth(filterRows(v.all, { from, to, q: s.filters.q, cats: s.filters.cats?.length ? new Set(s.filters.cats) : null }).filter(inCat), from, to);
    }
    const sel = ym ? past.findIndex((m) => m.ym === ym) : -1;
    const graph = (label, value, tone) => (past.some((m) => value(m)) ? trend(past.map((m) => ({ ym: m.ym, value: value(m) })), { currency: cur, tone, sel, label: t("{name}: trend by month", { name: label }) }) : null);
    const balPast = monthEndBalances(balanceSeries(v.docs, { to: v.range.to, from: past.length ? `${past[0].ym}-01` : null }).points);
    const count = (sign) => tn(rows.filter((r) => r.category !== "transfer" && r.amount * sign > 0).length, "{n} booking", "{n} bookings");
    if (xf.size) {
      body.append(h("div", { class: "m-xf", role: "status" }, filterChips(xf.chips()),
        h("button", { type: "button", class: "m-btn mn-small", "data-variant": "ghost", onclick: () => app.jumpTo("transactions", { ...(catSet ? { cats: [...catSet] } : {}), ...(ym ? { period: "custom", from: `${ym}-01`, to: monthEnd } : {}) }) }, icon("list", { cls: "" }), h("span", {}, t("Show Bookings")))));
    }
    body.append(h("div", { class: "mn-kpis", role: "group", "aria-label": t("Key Figures") },
      kpi(t("Income"), money(tot.income, cur), count(1), { tone: "in", graph: graph(t("Income"), (m) => m.income) }),
      kpi(t("Expenses"), money(tot.expenses, cur), count(-1), { graph: graph(t("Expenses"), (m) => m.expenses, 1) }),
      kpi(t("Net"), money(tot.net, cur, { sign: true }), tot.net >= 0 ? t("Left over in this period") : t("Spent more than earned"), { graph: graph(t("Net"), (m) => m.income - m.expenses, 3) }),
      kpi(t("Balance"), lastBal ? money(lastBal.balance, cur) : "–", lastBal ? t("As of {date}", { date: date(lastBal.date) }) : t("Not enough data"),
        { graph: trend(balPast.map((p) => ({ ym: p.ym, value: p.balance })), { currency: cur, sel: ym ? balPast.findIndex((p) => p.ym === ym) : -1, label: t("{name}: trend by month", { name: t("Balance") }) }) })));
    if (!v.rows.length) {
      return body.append(h("div", { class: "mn-empty" }, h("b", {}, t("Nothing in this period")), h("p", {}, t("No bookings match the filters. Choose another period or reset the filters."))));
    }

    const grid = h("div", { class: "mn-ovgrid m-cols" });
    body.append(grid);

    // 1) months
    const monthsCard = () => {
      const months = shownMonths;
      const best = months.reduce((m, x) => (x.expenses > m.expenses ? x : m), months[0]);
      const hint = months.length > 1 && best.expenses ? t("Highest spending: {month} with {amount}", { month: month(best.ym, "long"), amount: money(best.expenses, cur) }) : "";
      let content;
      if (mode.months === "table") {
        content = table([t("Month"), t("Income"), t("Expenses"), t("Net")], months.map((m) => [month(m.ym, "long"), money(m.income, cur), money(m.expenses, cur), money(m.income - m.expenses, cur, { sign: true })]), [1, 2, 3]);
      } else {
        const box = h("div", { class: "mn-chartbox" });
        barChart(box, months, { labelIncome: t("Income"), labelExpenses: t("Expenses"), currency: cur, picked: ym, onPick: pickMonth, describe: t("Income and expenses per month, {n} months. Use the table view for the values.", { n: months.length }) });
        content = h("div", {}, h("ul", { class: "mn-legend", "aria-hidden": "true" }, h("li", {}, h("i", { class: "mn-sw mn-bg-c2" }), t("Income")), h("li", {}, h("i", { class: "mn-sw mn-bg-c1" }), t("Expenses"))), box);
      }
      return card("months", t("Income and Expenses by Month"), hint, content, () => { const n = monthsCard(); monthsEl.replaceWith(n); monthsEl = n; }, { wide: true });
    };
    let monthsEl = monthsCard();
    grid.append(monthsEl);

    // 2) categories
    // colors and order belong to the category: they come from the whole period and stay when a month is picked
    const catsNow = ym ? byCategory(v.periodRows.filter(inMonth), "out") : catsAll;
    const nowOf = (keys) => catsNow.filter((c) => keys.has(c.cat)).reduce((a, c) => ({ total: a.total + c.total, share: a.share + c.share }), { total: 0, share: 0 });
    const catsShown = ym ? catsTop.map((c) => ({ ...c, ...nowOf(new Set(c.cat === "__rest" ? restOf : [c.cat])) })) : catsTop;
    // one color per category whatever the period and accounts: the rank among all bookings decides
    const slots = colorSlots(byCategory(buildView(s, { ...DEFAULT_FILTERS, period: "all" }).all, "out").map((c) => c.cat), catsTop.filter((c) => c.cat !== "__rest").map((c) => c.cat));
    const catRows = v.periodRows.filter((r) => r.amount < 0);
    const catTrend = (c, tone) => {
      const keys = new Set(c.cat === "__rest" ? restOf : [c.cat]);
      return months.length > 1 ? trend(byMonth(catRows.filter((r) => keys.has(r.category)), `${months[0].ym}-01`, `${months[months.length - 1].ym}-01`).map((m) => ({ ym: m.ym, value: m.expenses })), { currency: cur, tone, cls: "mn-cattrend", sel: ym ? months.findIndex((m) => m.ym === ym) : -1 }) : null;
    };
    const catsCard = () => {
      const label = (c) => (c.cat === "__rest" ? t("{n} More Categories", { n: c.count }) : name(c.cat));
      const total = catsNow.reduce((a, c) => a + c.total, 0);
      const picked = new Set(s.filters.cats || []);
      let content;
      if (!catsTop.length) content = h("p", { class: "m-hint mn-pad" }, t("No expenses in this period."));
      else if (mode.cats === "table") {
        content = table([t("Category"), t("Amount"), t("Share %")], catsNow.map((c) => [name(c.cat), money(c.total, cur), pct(c.share)]), [1, 2]);
      } else {
        const pickCat = (c) => xf.toggle("cat", c.cat, label(c));
        const cls = catsTop.map((c) => (c.cat === "__rest" ? "mn-cother" : colorClass[slots.get(c.cat)]));
        const ring = donut(catsShown, cls, { names: catsTop.map(label), picked: cat, onPick: pickCat, value: (c) => ({ value: money(c.total, cur), label: pct(c.share) }), describe: t("Spending by category, {n} categories. Use the table view for the values.", { n: catsAll.length }), centerTop: money(total, cur), centerBottom: t("Spent") });
        const list = h("ul", { class: "mn-catlist" }, catsShown.map((c, i) => {
          const row = h("span", { class: "mn-catrow" }, h("i", { class: `mn-sw mn-bg-${cls[i].slice(3)}` }), h("span", { class: "mn-catname" }, label(c)), catTrend(c, cls[i].slice(4)) || h("i"), h("span", { class: "mn-catamt" }, money(c.total, cur)), h("span", { class: "mn-catpct m-hint" }, pct(c.share)));
          return h("li", {}, mark(h("button", { type: "button", class: "mn-catbtn", "aria-pressed": String(cat === c.cat || picked.has(c.cat)), title: t("Filter the other charts") }, row), { key: `cat:${c.cat}`, focus: false, on: cat === c.cat, off: !!cat && cat !== c.cat, pick: () => pickCat(c) }));
        }));
        content = h("div", { class: "mn-catbody" }, h("div", { class: "mn-donutbox" }, ring), list);
      }
      return card("cats", t("Spending by Category"), catsNow.length ? t("Biggest item: {name} with {share}", { name: name(catsNow[0].cat), share: pct(catsNow[0].share) }) : "", content, () => { const n = catsCard(); catsEl.replaceWith(n); catsEl = n; });
    };
    let catsEl = catsCard();
    grid.append(catsEl);

    // 3) balance
    const balCard = () => {
      let content;
      if (!series.points.length) content = h("p", { class: "m-hint mn-pad" }, t("Not enough data for a balance curve."));
      else if (mode.balance === "table") {
        content = table([t("Month"), t("Balance at Month End")], monthEndBalances(series.points).map((m) => [month(m.ym, "long"), money(m.balance, cur)]), [1]);
      } else {
        const box = h("div", { class: "mn-chartbox" });
        lineChart(box, series.points, { currency: cur, band: ym ? { from: `${ym}-01`, to: monthEnd } : null, dots: catSet ? new Set(rows.map((r) => r.date)) : null, onPick: (p) => pickMonth(monthOf(p.date)), describe: t("Balance over time, {n} data points. Use the table view for the values.", { n: series.points.length }) });
        content = box;
      }
      const hint = series.estimated ? t("Some accounts have no statement balance yet, so this curve shows changes only.") : "";
      return card("balance", t("Balance"), hint, content, () => { const n = balCard(); balEl.replaceWith(n); balEl = n; });
    };
    let balEl = balCard();
    grid.append(balEl);
  }

  const drawAlerts = () => clear(abox, alertLine(app));

  drawAlerts();
  drawWealth();
  draw();
  const unsub = store.subscribe((changed) => { if (changed.has("docs")) drawAlerts(); if (changed.has("docs") || changed.has("vaults")) drawWealth(); if (changed.has("docs") || changed.has("accounts") || changed.has("filters")) draw(); });
  return { destroy() { unsub(); filters.destroy(); } };
}
