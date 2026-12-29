// Anomaly alerts: computed from the bookings, summed up in one line at the top of the
// Overview, with their details in a dialog that this line and the bell in the header open.
// "In Order" dismisses an alert: for accounts you can edit it is saved in the account (everyone with access
// sees it), for read-only accounts only in this browser (mn-dismissed). The dashboard's own bell cannot show
// tool alerts, so they live here only.
import { h, icon, iconButton, clear, isPhone } from "./dom.js";
import { t, tn } from "../i18n.js";
import { closePopover } from "./popover.js";
import { sheetGrip, sheetDrag } from "../../../shared/sheet-drag.js";
import * as S from "../settings.js";
import { money, date } from "./fmt.js";
import { catNamer } from "./cats.js";
import { buildView, DEFAULT_FILTERS } from "../model/view.js";
import { detectAnomalies, dismissedIds, splitDismissed } from "../model/anomalies.js";
import { can } from "../model/access.js";
import { todayIso } from "../model/dates.js";
import { pctText } from "./fmt.js";

const LOCAL = "dismissed";
const localIds = () => { try { return JSON.parse(S.get(LOCAL, "[]")).slice(-500); } catch { return []; } };

/** { open, dismissed } for the chosen accounts (null = all). */
export function computeAlerts(state, accountIds = null) {
  const v = buildView(state, { ...DEFAULT_FILTERS, period: "all", accountIds });
  const alerts = detectAnomalies(v.all, v.docs);
  return { ...splitDismissed(alerts, dismissedIds(v.docs, localIds())), currency: v.currency };
}

const EVERY = { weekly: "every week", monthly: "every month", quarterly: "every quarter", yearly: "every year" };

/** { title, text, why } of one alert, in the interface language. */
export function describeAlert(a, { docs, name, cur }) {
  const m = (c) => money(c, cur);
  const account = docs[a.account]?.name || "";
  switch (a.kind) {
    case "high": return { title: t("Unusually High Booking"), text: t("{payee} charged {amount} ({category}). Bookings in this category are usually around {typical}.", { payee: a.payee, amount: m(a.amount), category: name(a.category), typical: m(a.typical) }), why: t("Flagged because it is far above the usual range of its category.") };
    case "double": return { title: t("Possible Double Charge"), text: t("{payee} debited {amount} {count} times within two days (latest {date}).", { payee: a.payee, amount: m(a.amount), count: a.count, date: date(a.date) }), why: t("Flagged because the same payee took the same amount twice in a row. Check your statement; if it was a mistake, ask the payee for a refund.") };
    case "fee": return a.recurring
      ? { title: t("Recurring Fee"), text: t("{payee} charges {amount} {interval}, about {perYear} a year.", { payee: a.payee, amount: m(a.amount), interval: t(EVERY[a.interval]), perYear: m(a.perYear) }), why: t("Flagged because bank fees add up. Check whether another account model is cheaper.") }
      : { title: t("Bank Fee"), text: t("{payee} charged a fee of {amount}{purpose}.", { payee: a.payee, amount: m(a.amount), purpose: a.purpose ? ` (${a.purpose})` : "" }), why: t("Flagged because bank fees are worth knowing about.") };
    case "price": return { title: t("Price Increase"), text: t("{payee} now costs {to} instead of {from} ({pct}) since {date}, about {more} more per year.", { payee: a.payee, to: m(a.to), from: m(a.from), pct: pctText(a.pct), date: date(a.date), more: m(a.perYearMore) }), why: t("Flagged because a recurring cost went up. Compare it with other offers or ask the provider.") };
    case "new": return { title: t("New Recurring Cost"), text: t("{payee} looks like a new recurring cost: {amount} {interval}, about {perMonth} a month.", { payee: a.payee, amount: m(a.amount), interval: t(EVERY[a.interval]), perMonth: m(a.perMonth) }), why: t("Flagged because it started recently and has come back more than once.") };
    case "overdraft": return { title: t("Account Overdrawn"), text: t("{account} went below zero on {date} (down to −{amount}).", { account, date: date(a.date), amount: m(a.amount) }), why: t("Flagged because an overdraft usually costs interest.") };
    case "low": return { title: t("Low Balance"), text: t("{account} has {amount}, less than the fixed costs of one month ({fixed}).", { account, amount: m(a.amount), fixed: m(a.fixed) }), why: t("Flagged because the next recurring debits may not be covered.") };
    default: return { title: a.kind, text: "", why: "" };
  }
}

export async function dismiss(app, alert) {
  const doc = app.store.get().docs[alert.account];
  if (doc && can(doc.role, "write")) await app.act(() => app.update(doc.id, (d) => { (d.dismissed ||= {})[alert.id] = todayIso(); }, "Alert marked in order"));
  else { S.set(LOCAL, JSON.stringify([...new Set([...localIds(), alert.id])])); app.store.set({ docs: { ...app.store.get().docs } }); }
}

export async function restore(app, alert) {
  const doc = app.store.get().docs[alert.account];
  const ids = localIds();
  if (ids.includes(alert.id)) { S.set(LOCAL, JSON.stringify(ids.filter((x) => x !== alert.id))); app.store.set({ docs: { ...app.store.get().docs } }); }
  if (doc && can(doc.role, "write") && doc.dismissed?.[alert.id]) await app.act(() => app.update(doc.id, (d) => { delete (d.dismissed || {})[alert.id]; }, "Alert restored"));
}

function jump(app, a) {
  const f = { cats: null, accountIds: a.account ? [a.account] : null };
  if (a.kind === "price" || a.kind === "new") app.jumpTo("recurring", { ...f, q: a.payee });
  else if (a.txnIds?.length) app.jumpTo("transactions", { ...f, q: a.payee, period: "all" });
}

/** What the summary line counts, in this order; everything that is only worth knowing is a notification. */
const COUNTS = [
  ["overdraft", "Overdrawn Account", "{n} Overdrawn Accounts"], ["low", "Low Balance", "{n} Low Balances"],
  ["high", "High Booking", "{n} High Bookings"], ["double", "Double Booking", "{n} Double Bookings"],
  ["price", "Price Increase", "{n} Price Increases"], ["info", "Notification", "{n} Notifications"]];

/** "2 High Bookings, Price Increase, Notification": the number only when there is more than one (Dennis 2026-12-29). */
export function alertSummary(open) {
  const kindOf = (a) => (a.level !== "info" && COUNTS.some(([k]) => k === a.kind) ? a.kind : "info");
  return COUNTS.map(([k, one, many]) => [open.filter((a) => kindOf(a) === k).length, one, many]).filter(([n]) => n).map(([n, one, many]) => tn(n, one, many)).join(", ");
}

/** The one line at the top of the Overview, null while nothing is open. A click opens the details. */
export function alertLine(app) {
  const s = app.store.get();
  const { open } = s.accounts.length ? computeAlerts(s) : { open: [] };
  if (!open.length) return null;
  return h("button", { type: "button", class: "mn-card mn-alertline", "aria-haspopup": "dialog", title: t("Show alerts"), "data-level": open.some((a) => a.level === "error") ? "error" : null, onclick: () => openAlerts(app) },
    icon("bell"), h("span", {}, alertSummary(open)), icon("right"));
}

let shown = null;
/** The alerts with their details in a dialog (bottom sheet on phones), opened by the bell and by the summary line. */
export function openAlerts(app) {
  if (shown) return;
  closePopover({ restoreFocus: false });
  const opener = document.activeElement;
  const body = h("div", { class: "mn-dialogbody m-scrollend" });
  const count = h("span", { class: "mn-badge" });
  const dialog = h("div", { class: "m-dialog mn-dialog mn-alerts", role: "dialog", "aria-modal": "true", "aria-label": t("Alerts"), tabindex: "-1" }, sheetGrip(),
    h("div", { class: "mn-dialoghead" }, h("h2", { class: "m-dialog-title" }, t("Alerts"), count), iconButton("close", t("Close"), () => close())), body);
  const scrim = h("div", { class: "m-scrim mn-scrim", onclick: () => close() });
  const wrap = shown = h("div", { class: "mn-modal" }, scrim, dialog);
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.remove(); shown = null; unsub();
    document.removeEventListener("keydown", onKey, true);
    document.body.classList.remove("mn-noscroll");
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const items = [...dialog.querySelectorAll("button, summary")].filter((x) => x.offsetParent), first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const draw = () => {
    const s = app.store.get(), { open, dismissed, currency } = computeAlerts(s);
    const ctx = { docs: s.docs, name: catNamer(s.docs), cur: currency };
    const folded = !body.querySelector(".mn-hist")?.open, at = body.scrollTop;
    count.hidden = open.length < 2; count.textContent = String(open.length); count.setAttribute("aria-label", t("{n} open", { n: open.length }));
    clear(body,
      open.length ? h("ul", { class: "mn-alertlist" }, open.map((a) => {
        const d = describeAlert(a, ctx), contract = a.kind === "price" || a.kind === "new";
        return h("li", { class: "m-notice mn-alert", "data-level": a.level === "info" ? null : a.level },
          h("div", { class: "mn-alerttext" }, h("b", {}, d.title), h("span", {}, d.text), h("span", { class: "m-hint" }, d.why)),
          h("div", { class: "mn-alertacts" },
            contract || a.txnIds?.length ? h("button", { type: "button", class: "m-btn mn-small", "data-variant": "ghost", onclick: () => { close(); jump(app, a); } }, h("span", {}, contract ? t("Show Contract") : t("Show Bookings"))) : null,
            h("button", { type: "button", class: "m-btn mn-small", title: t("Mark as in order: it will not be shown again"), onclick: async () => { await dismiss(app, a); if (wrap.isConnected) dialog.focus(); } }, icon("check", { cls: "" }), h("span", {}, t("In Order")))));
      })) : h("p", { class: "m-hint" }, dismissed.length ? t("Nothing needs a look. Dismissed alerts are listed below.") : t("Nothing unusual found in your bookings.")),
      dismissed.length ? h("details", { class: "mn-hist", open: !folded }, h("summary", {}, t("Dismissed ({n})", { n: dismissed.length })),
        h("ul", { class: "mn-histlist" }, dismissed.map((a) => { const d = describeAlert(a, ctx); return h("li", {}, h("span", {}, `${d.title}: ${d.text}`), h("button", { type: "button", class: "m-btn mn-small", "data-variant": "ghost", onclick: () => restore(app, a) }, h("span", {}, t("Restore")))); }))) : null);
    body.scrollTop = at;
  };
  draw();
  const unsub = app.store.subscribe((changed) => { if (changed.has("docs")) draw(); });
  sheetDrag({ sheet: dialog, backdrop: scrim, close, handle: ".mn-dialoghead", anywhere: true, when: isPhone });
  document.addEventListener("keydown", onKey, true);
  document.body.append(wrap);
  document.body.classList.add("mn-noscroll");
  dialog.focus({ preventScroll: true });
}
