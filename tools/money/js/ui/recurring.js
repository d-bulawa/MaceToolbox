// Recurring costs: contracts and subscriptions found in the bookings (same payee and purpose, steady interval
// and amount), with cost per month and year, the next expected debit and a cancellation hint.
// Display only: nothing is cancelled or changed from here.
import { h, icon, clear } from "./dom.js";
import { t, tn } from "../i18n.js";
import { money, date, pctText } from "./fmt.js";
import { mountFilters } from "./filters.js";
import { trend } from "./charts.js";
import { catNamer } from "./cats.js";
import { buildView } from "../model/view.js";
import { matchesQuery } from "../model/stats.js";
import { detectRecurring, recurringTotals, recurringHistory, upcoming, CANCELLABLE } from "../model/recurring.js";
import { isLarge } from "../model/large.js";

const INTERVAL_LABEL = { weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", yearly: "Yearly" };

export function mountRecurring(app, root) {
  const { store } = app;
  const local = { interval: "all", status: "active" };
  const fbox = h("div");
  const local_ = h("div", { class: "mn-rlocal" });
  const body = h("div", { class: "mn-rbody" });
  clear(root, h("div", { class: "mn-recurring" }, fbox, local_, body));
  const filters = mountFilters(app, fbox, { search: true, period: false });

  const chip = (label, pressed, onclick) => h("button", { type: "button", class: "m-chip", "aria-pressed": String(pressed), onclick }, label);

  function drawLocal() {
    clear(local_,
      h("div", { class: "m-toolbar mn-chiprow", role: "group", "aria-label": t("Interval") },
        chip(t("All Intervals"), local.interval === "all", () => { local.interval = "all"; drawLocal(); drawBody(); }),
        Object.entries(INTERVAL_LABEL).map(([id, l]) => chip(t(l), local.interval === id, () => { local.interval = id; drawLocal(); drawBody(); }))),
      h("div", { class: "m-toolbar mn-chiprow", role: "group", "aria-label": t("Status") },
        [["active", "Active"], ["ended", "Ended"], ["all", "All"]].map(([id, l]) => chip(t(l), local.status === id, () => { local.status = id; drawLocal(); drawBody(); }))));
  }

  function drawBody() {
    const s = store.get();
    const name = catNamer(s.docs);
    clear(body);
    if (!s.accounts.length || !Object.values(s.docs).some((d) => Object.keys(d.txns || {}).length)) {
      return body.append(h("div", { class: "mn-empty" }, icon("repeat", { cls: "mn-emptyico" }), h("b", {}, t("No bookings yet")), h("p", {}, t("Import a statement to find recurring costs.")), h("button", { type: "button", class: "m-btn", onclick: () => app.setTab("import") }, icon("upload", { cls: "" }), h("span", {}, t("Import a Statement")))));
    }
    const v = buildView(s, { ...s.filters, period: "all" });
    const cur = v.currency;
    const anchor = v.all[0]?.date || null;
    const found = detectRecurring(v.all, anchor);
    const cats = s.filters.cats?.length ? new Set(s.filters.cats) : null;
    const shown = found.filter((x) => (!cats || cats.has(x.category)) && matchesQuery(x, s.filters.q)
      && (local.interval === "all" || x.interval === local.interval)
      && (local.status === "all" || (local.status === "active") === x.active));
    if (v.skipped.length) body.append(h("div", { class: "m-notice", role: "status", "data-level": "warn" }, h("span", {}, t("Accounts in another currency are left out: {names}.", { names: v.skipped.map((d) => d.name).join(", ") }))));
    const tot = recurringTotals(shown);
    const next = upcoming(shown, 1)[0];
    const past = recurringHistory(shown, v.all[v.all.length - 1]?.date, anchor);
    const graph = (label, factor) => trend(past.map((p) => ({ ym: p.ym, value: p.perMonth * factor })), { currency: cur, tone: 1, label: t("{name}: trend by month", { name: label }) });
    body.append(h("div", { class: "mn-kpis", role: "group", "aria-label": t("Key Figures") },
      kpi(t("Per Month"), money(tot.perMonth, cur), t("Active contracts, converted to months"), graph(t("Per Month"), 1)),
      kpi(t("Per Year"), money(tot.perYear, cur), tn(tot.count, "{n} active contract", "{n} active contracts"), graph(t("Per Year"), 12)),
      kpi(t("Next Debit"), next ? money(next.amount, cur) : "–", next ? `${date(next.nextDate)} · ${next.payee}` : t("Nothing expected")),
      kpi(t("Found"), String(found.length), tn(found.filter((x) => !x.active).length, "{n} ended", "{n} ended"))));
    if (!shown.length) {
      return body.append(h("div", { class: "mn-empty" }, h("b", {}, found.length ? t("Nothing matches") : t("No recurring costs found")), h("p", {}, found.length ? t("No recurring cost matches the filters.") : t("A cost counts as recurring when the same payee debits a similar amount at a steady interval, at least three times (twice for yearly costs)."))));
    }

    const soon = upcoming(shown, 5);
    if (soon.length) {
      body.append(h("section", { class: "mn-card mn-pane", "aria-label": t("Coming Up") }, h("h2", { class: "mn-h3" }, t("Coming Up")),
        h("ul", { class: "mn-rulelist" }, soon.map((x) => h("li", { class: "mn-rule" }, h("span", { class: "mn-date" }, date(x.nextDate)), h("span", { class: "mn-rulewhat" }, h("b", {}, x.payee)), h("span", { class: "mn-catamt", "data-large": large(x.amount) }, money(x.amount, cur)))))));
    }

    const many = s.accounts.length > 1;
    const table = h("table", { class: "m-table mn-rows mn-rtable" },
      h("thead", {}, h("tr", {}, [t("Payee"), t("Interval"), t("Trend"), t("Amount"), t("Per Month"), t("Last"), t("Next")].map((c, i) => h("th", { scope: "col", class: i >= 3 && i <= 4 ? "m-num" : null }, c)))),
      h("tbody", {}, shown.map((x) => row(x, name, cur, many, s))),
      h("tfoot", {}, h("tr", {}, h("th", { scope: "row", colspan: 4 }, tn(shown.filter((x) => x.active).length, "Total · {n} active contract", "Total · {n} active contracts")), h("td", { class: "m-num", "data-label": t("Per Month") }, money(tot.perMonth, cur)), h("td", { colspan: 2, class: "m-hint" }, `${money(tot.perYear, cur)} / ${t("Year")}`))));
    body.append(table);
  }

  const large = (cents) => (isLarge(cents, store.get().largeFrom) ? "" : null);   // single debits only, not the converted sums
  const kpi = (label, value, sub, graph) => h("div", { class: "mn-kpi" }, h("div", { class: "mn-kpitext" }, h("span", { class: "mn-kpilabel" }, label), h("b", {}, value), sub ? h("span", { class: "mn-kposub m-hint" }, sub) : null), graph);

  function row(x, name, cur, many, s) {
    const hint = [];
    if (x.change) hint.push(x.change.pct > 0
      ? t("The amount went up by {pct} on {date} (from {from} to {to}). Compare it with other offers or ask the provider.", { pct: pctText(x.change.pct).replace("+", ""), date: date(x.change.date), from: money(x.change.from, cur), to: money(x.change.to, cur) })
      : t("The amount went down by {pct} on {date} (from {from} to {to}).", { pct: pctText(x.change.pct).replace("−", ""), date: date(x.change.date), from: money(x.change.from, cur), to: money(x.change.to, cur) }));
    if (CANCELLABLE.has(x.category) && x.active) hint.push(t("Still needed? Look up the notice period in your contract or the provider's account page. Nothing is cancelled from here."));
    if (!x.active) hint.push(t("The last debit was on {date}; nothing newer was found, so this looks ended.", { date: date(x.lastDate) }));
    const details = h("details", { class: "mn-rdet" },
      h("summary", {}, h("b", {}, x.payee), x.change ? h("span", { class: "m-tag mn-rchange", "data-dir": x.change.pct > 0 ? "up" : "down" }, t("Price {pct}", { pct: pctText(x.change.pct) })) : null, !x.active ? h("span", { class: "m-tag" }, t("Ended")) : null),
      h("div", { class: "mn-rdetbody" },
        h("p", { class: "m-hint" }, [name(x.category), x.purpose, many ? s.docs[x.account]?.name : null].filter(Boolean).join(" · ")),
        hint.map((p) => h("p", { class: "mn-rhint" }, p)),
        h("ul", { class: "mn-rhist", "aria-label": t("Bookings") }, [...x.history].reverse().slice(0, 12).map((e) => h("li", {}, h("span", {}, date(e.date)), h("span", { class: "mn-catamt", "data-large": large(e.amount) }, money(e.amount, cur)), e.twice ? h("span", { class: "m-tag" }, t("Debited twice")) : null)))));
    return h("tr", { "data-active": String(x.active) },
      h("td", { "data-label": t("Payee"), class: "mn-rwho" }, details),
      h("td", { "data-label": t("Interval") }, t(INTERVAL_LABEL[x.interval])),
      h("td", { "data-label": t("Trend"), class: "mn-trendcol" }, trend(x.history.map((e) => ({ date: e.date, value: e.amount })), { currency: cur, tone: 1, cls: "mn-rowtrend" }) || "–"),
      h("td", { "data-label": t("Amount"), class: "m-num", "data-large": large(x.amount) }, money(x.amount, cur)),
      h("td", { "data-label": t("Per Month"), class: "m-num mn-amt" }, money(x.perMonth, cur)),
      h("td", { "data-label": t("Last"), class: "mn-date" }, date(x.lastDate)),
      h("td", { "data-label": t("Next"), class: "mn-date" }, x.active ? date(x.nextDate) : "–"));
  }

  drawLocal(); drawBody();
  const unsub = store.subscribe((changed) => { if (changed.has("docs") || changed.has("accounts") || changed.has("filters") || changed.has("largeFrom")) drawBody(); });
  return { destroy() { unsub(); filters.destroy(); } };
}
