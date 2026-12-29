// Assets: everything of value that is not a bank account, digital and physical. List by type with collapsible
// groups, totals, allocation and value curve; add, edit and delete in place. The data lives in a document of
// kind "assets" (one per person, made with the first asset) with the same rights and sharing as an account.
import { h, icon, btn, select, seg, clear } from "./dom.js";
import { t, tn, getLang, num } from "../i18n.js";
import { money, date, month, pctText } from "./fmt.js";
import { lineChart, donut, trend } from "./charts.js";
import { CHART_ORDER, crossFilter, mark } from "../../../shared/chart.js";
import { colorSlots } from "../model/colors.js";
import { ownerField } from "./owners.js";
import { openShareDialog, loadUsers } from "./sharing.js";
import * as S from "../settings.js";
import { viewBar, foldState, foldGroup, filterChips } from "../../../shared/viewbar.js";
import { parseAmount, amountToInput } from "../model/money.js";
import { todayIso } from "../model/dates.js";
import { mainCurrency, monthEndBalances, topN } from "../model/stats.js";
import { ASSET_TYPES, UNITS, assetType, assetSeries, assetSteps, byType, change, gainSeries, valueAt, listAssets, parseQuantity, quantityToInput, totalOf, withValue } from "../model/assets.js";

const colorClass = CHART_ORDER.map((n) => `mn-c${n}`);
const GROUPS = [["all", "All"], ["digital", "Digital"], ["physical", "Physical"]];
const SORTS = [["value", "Value"], ["change", "Change"], ["name", "Name"], ["date", "Last Update"]];
const NO_OWNER = "__none";
const ownerKey = (a) => (a.owners?.length ? a.owners.slice().sort((x, y) => x.localeCompare(y)).join(", ") : NO_OWNER);
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function mountAssets(app, root) {
  const { store } = app;
  let form = null;                 // null | "new" | asset id
  let q = "", users = [];
  const mode = { split: "chart", curve: "chart" };
  const fold = foldState(S, "assets-fold");
  const xf = crossFilter(() => draw());       // a type picked in the allocation, a day picked on the curve
  const wrap = h("div", { class: "m-subnavwrap mn-assets" });
  clear(root, wrap);
  loadUsers(app).then((u) => { users = u; });

  const vaults = () => Object.values(store.get().vaults);
  const own = () => vaults().find((v) => v.role === "owner");
  const vaultName = (v) => (v.role === "owner" ? t("My Assets") : t("Assets of {name}", { name: v.ownerName || "?" }));
  /** Where a new asset can go: the own document (made when needed) and those shared for editing. */
  const targets = () => [["own", t("My Assets")], ...vaults().filter((v) => v.role === "edit").map((v) => [v.id, vaultName(v)])];
  const currency = () => own()?.currency || mainCurrency(Object.values(store.get().docs)).currency;
  const close = () => { form = null; draw(); };
  const open = (id) => { form = id; draw(); wrap.querySelector("[data-assetform]")?.scrollIntoView({ block: "nearest" }); wrap.querySelector("[data-assetform] input")?.focus({ preventScroll: true }); };

  function draw() {
    const s = store.get();
    const nav = seg(GROUPS.map(([v, l]) => [v, t(l)]), s.assetGroup, (v) => { form = null; store.set({ assetGroup: v }); }, t("Assets"));
    nav.classList.add("m-subnav");
    const every = listAssets(s.vaults);
    const cur = mainCurrency(vaults().filter((v) => Object.keys(v.assets || {}).length)).currency;
    const usable = every.filter((a) => s.vaults[a.vault].currency === cur);
    const list = usable.filter((a) => s.assetGroup === "all" || a.group === s.assetGroup);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = list.filter((a) => words.every((w) => `${a.name} ${a.note} ${(a.owners || []).join(" ")} ${t(assetType(a.type).label)}`.toLowerCase().includes(w)));
    const sort = SORTS.some(([v]) => v === S.get("assets-sort")) ? S.get("assets-sort") : "value";
    const all = byType(list), top = topN(all, 7);
    if (xf.get("type") && !top.some((c) => c.cat === xf.get("type"))) xf.drop("type");
    if (xf.get("day") && !assetSeries(list).some((p) => p.date === xf.get("day"))) xf.drop("day");
    const pickedTypes = xf.get("type") ? new Set(xf.get("type") === "__rest" ? all.slice(6).map((c) => c.cat) : [xf.get("type")]) : null;
    const inType = (a) => !pickedTypes || pickedTypes.has(a.type);
    // one color per type in every tab: the rank among all assets decides, not the rank in this tab
    const slots = colorSlots(byType(usable).map((c) => c.cat), top.filter((c) => c.cat !== "__rest").map((c) => c.cat));
    const byOwner = S.get("assets-group") === "owner" && list.some((a) => a.owners?.length);
    const keyOf = (a) => (byOwner ? ownerKey(a) : a.type);
    const found = hits.filter(inType);
    const groups = byOwner ? [...new Set(found.map(ownerKey))].map((cat) => ({ cat, total: found.filter((a) => ownerKey(a) === cat).reduce((n, a) => n + a.value, 0) })).sort((a, b) => (a.cat === NO_OWNER) - (b.cat === NO_OWNER) || b.total - a.total) : byType(found);
    const mine = own();
    const shareBtn = mine ? btn(t("Share"), (e) => openShareDialog(app, mine.id, e.currentTarget, users), { variant: "ghost", iconName: "share" }) : null;
    shareBtn?.setAttribute("aria-haspopup", "dialog");
    clear(wrap, nav, h("div", { class: "mn-assetpage" },
      h("div", { class: "m-pagehead" }, h("h2", { class: "mn-h2" }, t("Assets")),
        viewBar({
          left: [shareBtn].filter(Boolean),
          sort: list.length > 1 ? { options: SORTS.map(([v, l]) => [v, t(l)]), value: sort, onPick: (v) => { S.set("assets-sort", v); draw(); } } : null,
          group: list.some((a) => a.owners?.length) ? { options: [["type", t("Type")], ["owner", t("Owner")]], value: byOwner ? "owner" : "type", onPick: (v) => { S.set("assets-group", v); draw(); } } : null,
          collapse: { keys: groups.map((g) => g.cat), fold, onToggle: draw },
        })),
      form === "new" ? assetForm(null) : null,
      every.length > usable.length ? h("div", { class: "m-notice", role: "status", "data-level": "warn" }, h("span", {}, t("Assets in another currency are left out: {names}.", { names: [...new Set(every.filter((a) => !usable.includes(a)).map((a) => a.name))].join(", ") }))) : null,
      xf.size ? h("div", { class: "m-xf", role: "status" }, filterChips(xf.chips())) : null,
      list.length ? [summary(list.filter(inType), cur, xf.get("day")), words.length ? null : charts(list, cur, all, top, inType, slots)] : null,
      groups.length ? groups.map((g) => foldGroup({
        key: g.cat, title: byOwner ? (g.cat === NO_OWNER ? t("No Owner") : g.cat) : t(assetType(g.cat).label), count: money(g.total, cur), fold, onToggle: draw, open: words.length > 0 || hits.some((a) => a.id === form && keyOf(a) === g.cat),
        body: () => h("div", { class: "mn-assetlist" }, sorted(found.filter((a) => keyOf(a) === g.cat), sort).map((a) => (a.id === form ? assetForm(a) : row(a, cur)))),
      })) : form === "new" ? null : empty(list.length > 0)));
  }

  const empty = (searching) => (searching
    ? h("div", { class: "mn-empty" }, h("b", {}, t("Nothing found")), h("p", {}, t("No asset matches the search.")))
    : h("div", { class: "mn-empty" }, icon("gem", { cls: "mn-emptyico" }), h("b", {}, t("No assets yet")),
      h("p", {}, t("Add what you own besides your bank accounts: stocks, crypto or NFTs, but also real estate, land, gold or jewelry.")),
      btn(t("Add Asset"), () => open("new"), { iconName: "plus" })));

  function sorted(list, by) {
    const name = (a, b) => a.name.localeCompare(b.name, getLang());
    const gain = (a) => change(a)?.diff ?? -Infinity;
    const cmp = { name, value: (a, b) => b.value - a.value || name(a, b), date: (a, b) => b.asOf.localeCompare(a.asOf) || name(a, b), change: (a, b) => (gain(a) === gain(b) ? name(a, b) : gain(b) - gain(a)) }[by];
    return list.slice().sort(cmp);
  }

  function summary(list, cur, day) {
    const total = list.reduce((s, a) => s + (day ? valueAt(a, day) : a.value), 0);
    const paid = list.filter((a) => a.cost != null);
    const gains = gainSeries(paid), series = assetSeries(list);
    const cost = paid.reduce((s, a) => s + (!day || assetSteps(a)[0].date <= day ? a.cost : 0), 0);
    const diff = day ? gains.filter((p) => p.date <= day).pop()?.balance || 0 : paid.reduce((s, a) => s + a.value, 0) - cost;
    const oldest = list.reduce((m, a) => (a.asOf < m.asOf ? a : m), list[0]);
    const kpi = (label, value, sub, tone, graph) => h("div", { class: "mn-kpi", "data-tone": tone || null }, h("div", { class: "mn-kpitext" }, h("span", { class: "mn-kpilabel" }, label), h("b", {}, value), h("span", { class: "mn-kposub m-hint" }, sub)), graph);
    const graph = (points, label) => trend(points.map((p) => ({ date: p.date, value: p.balance })), { currency: cur, sel: day ? points.findIndex((p) => p.date === day) : -1, label: t("{name}: trend over time", { name: label }) });
    return h("div", { class: "mn-kpis mn-kpis3", role: "group", "aria-label": t("Key Figures") },
      kpi(t("Total Value"), money(total, cur), day ? t("As of {date}", { date: date(day) }) : tn(list.length, "{n} asset", "{n} assets"), null, graph(series, t("Total Value"))),
      kpi(t("Gain or Loss"), paid.length ? money(diff, cur, { sign: true }) : "–", paid.length ? `${cost ? `${pctText(diff / cost)} · ` : ""}${tn(paid.length, "{n} asset with a purchase price", "{n} assets with a purchase price")}` : t("Enter purchase prices to see this"), paid.length && diff > 0 ? "in" : null, graph(gains, t("Gain or Loss"))),
      kpi(t("Oldest Value"), date(oldest.asOf), oldest.name));
  }

  function charts(list, cur, all, top, inType, slots) {
    const day = xf.get("day"), type = xf.get("type");
    const table = (head, rows) => h("div", { class: "mn-tablebox" }, h("table", { class: "m-table mn-datatable" },
      h("thead", {}, h("tr", {}, head.map((c, i) => h("th", { scope: "col", class: i ? "m-num" : null }, c)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => h("td", { "data-label": head[i], class: i ? "m-num" : null }, c)))))));
    const card = (key, title, content) => h("section", { class: "mn-card mn-chartcard", "aria-label": title },
      h("div", { class: "mn-charthead" }, h("h3", { class: "mn-h3" }, title), seg([["chart", t("Chart")], ["table", t("Table")]], mode[key], (v) => { mode[key] = v; draw(); }, t("Show {name} as", { name: title }))), content);
    const pct = (x) => `${num(x * 100, x > 0 && x < 0.1 ? 1 : 0)} %`;

    const label = (c) => (c.cat === "__rest" ? t("{n} More Types", { n: c.count }) : t(assetType(c.cat).label));
    const cls = top.map((c) => (c.cat === "__rest" ? "mn-cother" : colorClass[slots.get(c.cat)]));
    // a picked day shows the allocation of that day; colors and order stay those of today
    const now = day ? byType(list.map((a) => ({ ...a, value: valueAt(a, day) })).filter((a) => a.value)) : all;
    const typesOf = (c) => new Set(c.cat === "__rest" ? all.slice(6).map((x) => x.cat) : [c.cat]);
    const sumOf = (keys) => now.filter((c) => keys.has(c.cat)).reduce((a, c) => ({ total: a.total + c.total, share: a.share + c.share }), { total: 0, share: 0 });
    const shown = top.map((c) => ({ ...c, ...sumOf(typesOf(c)) }));
    const pick = (c) => xf.toggle("type", c.cat, label(c));
    const split = mode.split === "table" ? table([t("Type"), t("Value"), t("Share %")], now.map((c) => [label(c), money(c.total, cur), pct(c.share)]))
      : h("div", { class: "mn-catbody" },
        h("div", { class: "mn-donutbox" }, donut(shown, cls, { names: top.map(label), picked: type, onPick: pick, value: (c) => ({ value: money(c.total, cur), label: pct(c.share) }), describe: t("Value by type, {n} types. Use the table view for the values.", { n: all.length }), centerTop: money(Math.round(now.reduce((s, c) => s + c.total, 0) / 100) * 100, cur).replace(/[.,]00(?=\D*$)/, ""), centerBottom: day ? date(day) : t("Total") })),
        h("ul", { class: "mn-catlist" }, shown.map((c, i) => h("li", {}, mark(h("button", { type: "button", class: "mn-catbtn", "aria-pressed": String(type === c.cat), title: t("Filter the other charts") },
          h("span", { class: "mn-catrow" }, h("i", { class: `mn-sw mn-bg-${cls[i].slice(3)}` }), h("span", { class: "mn-catname" }, label(c)),
            trend(assetSeries(list.filter((a) => typesOf(c).has(a.type))).map((p) => ({ date: p.date, value: p.balance })), { currency: cur, tone: cls[i].slice(4), cls: "mn-cattrend" }) || h("i"),
            h("span", { class: "mn-catamt" }, money(c.total, cur)), h("span", { class: "mn-catpct m-hint" }, pct(c.share)))), { key: `type:${c.cat}`, focus: false, on: type === c.cat, off: !!type && type !== c.cat, pick: () => pick(c) })))));

    const points = assetSeries(list.filter(inType));
    let curve;
    if (points.length < 2) curve = h("p", { class: "m-hint mn-pad" }, t("The curve appears once an asset has values from two different days."));
    else if (mode.curve === "table") curve = table([t("Month"), t("Value")], monthEndBalances(points).map((m) => [month(m.ym, "long"), money(m.balance, cur)]));
    else { curve = h("div", { class: "mn-chartbox" }); lineChart(curve, points, { currency: cur, band: day ? { from: day, to: day } : null, onPick: (p) => xf.toggle("day", p.date, t("As of {date}", { date: date(p.date) })), describe: t("Value over time, {n} data points. Use the table view for the values.", { n: points.length }) }); }
    return h("div", { class: "mn-ovgrid m-cols" }, card("split", t("Allocation"), split), card("curve", t("Value over Time"), curve));
  }

  const quantity = (a) => (a.qty == null ? null : `${num(a.qty, 8).replace(/([.,]\d*?)0+$/, "$1").replace(/[.,]$/, "")} ${t(a.unit || "pieces")}`);

  function row(a, cur) {
    const v = store.get().vaults[a.vault], edit = app.can(v.role, "write"), c = change(a);
    const inner = [
      h("span", { class: "mn-asseticon" }, icon(assetType(a.type).icon)),
      h("span", { class: "mn-assetwhat" }, h("b", {}, a.name), h("span", { class: "m-hint" }, [quantity(a), t("As of {date}", { date: date(a.asOf) }), a.owners?.join(", "), vaults().length > 1 ? vaultName(v) : null].filter(Boolean).join(" · ")), a.note ? h("span", { class: "m-hint mn-assetnote" }, a.note) : null),
      trend(assetSteps(a), { currency: cur, cls: "mn-rowtrend" }),
      h("span", { class: "mn-assetval" }, h("b", {}, money(a.value, cur)), c ? h("span", { class: "m-hint", "data-up": c.diff > 0 ? "" : null }, `${money(c.diff, cur, { sign: true })}${c.ratio != null ? ` (${pctText(c.ratio)})` : ""}`) : null),
    ];
    return edit ? h("button", { type: "button", class: "mn-card mn-assetrow", "data-asset": a.id, title: t("Edit"), onclick: () => open(a.id) }, inner, icon("edit", { cls: "mn-ico mn-assetedit" }))
      : h("div", { class: "mn-card mn-assetrow", "data-asset": a.id }, inner);
  }

  function assetForm(a) {
    const lang = getLang(), dec = { decimal: lang === "de" ? "," : "." };
    const cur = a ? store.get().vaults[a.vault].currency : currency();
    let values = a ? a.values.slice() : [];
    let touched = !a, dateTouched = false;
    const text = (value, label, opts = {}) => h("input", { class: "m-input", type: "text", value, maxlength: 80, autocomplete: "off", "aria-label": label, ...opts });
    const group = store.get().assetGroup;
    const firstType = a?.type || ASSET_TYPES.find((x) => group === "all" || x.group === group).id;
    const name = text(a?.name || "", t("Name"), { "data-autofocus": "", required: true });
    const type = h("select", { class: "m-select", "aria-label": t("Type"), onchange: () => { if (!unitTouched) setUnit(assetType(type.value).unit); hints(); } },
      ASSET_TYPES.map((x) => h("option", { value: x.id, selected: x.id === firstType }, t(x.label))));
    let unitTouched = !!a;
    const unit = select([...new Set([...UNITS, a?.unit || ""])].map((u) => [u, u ? t(u) : t("No Unit")]), a ? a.unit : assetType(firstType).unit, () => { unitTouched = true; hints(); }, t("Unit"));
    const setUnit = (u) => { unit.value = u; unit.dispatchEvent(new Event("change", { bubbles: true })); unitTouched = false; };
    const qty = text(quantityToInput(a?.qty, lang), t("Quantity"), { inputmode: "decimal", placeholder: t("Optional") });
    const price = text("", t("Price per Unit"), { inputmode: "decimal", placeholder: t("Optional") });
    const total = text(a ? amountToInput(a.value, lang) : "", t("Current Value"), { inputmode: "decimal", required: true });
    const asOf = h("input", { class: "m-input", type: "date", value: a?.asOf || todayIso(), max: todayIso(), "aria-label": t("Value As Of") });
    const cost = text(a?.cost != null ? amountToInput(a.cost, lang) : "", t("Purchase Price"), { inputmode: "decimal", placeholder: t("Optional") });
    const bought = h("input", { class: "m-input", type: "date", value: a?.bought || "", max: todayIso(), "aria-label": t("Purchase Date") });
    const note = text(a?.note || "", t("Note"), { maxlength: 300, placeholder: t("Optional") });
    const owner = ownerField(app, a?.owners);
    const places = targets();
    let target = "own";
    const hint = h("p", { class: "m-hint mn-assethint", hidden: true });
    const err = h("div", { class: "m-notice", "data-level": "error", role: "alert", hidden: true });

    // quantity × price fills the value; typing the value itself recalculates the price
    const showPrice = () => { const n = parseQuantity(qty.value, lang), v = parseAmount(total.value, dec); price.value = n && v != null ? quantityToInput(v / 100 / n, lang, v / n < 100 ? 8 : 2) : ""; };
    const changed = () => { touched = true; if (!dateTouched && asOf.value !== todayIso()) { asOf.value = todayIso(); asOf.dispatchEvent(new Event("change", { bubbles: true })); dateTouched = false; } };
    const fromPrice = () => { const n = parseQuantity(qty.value, lang), p = parseQuantity(price.value, lang); if (n && p != null) { const v = amountToInput(totalOf(n, p), lang); if (v !== total.value) { total.value = v; changed(); } } else if (n && !price.value) showPrice(); };
    qty.addEventListener("input", fromPrice); price.addEventListener("input", fromPrice);
    total.addEventListener("input", () => { changed(); showPrice(); });
    asOf.addEventListener("change", () => { dateTouched = true; });
    showPrice();
    const hints = () => {
      const depot = Object.values(store.get().docs).some((d) => d.kind === "depot") && ["stock", "fund", "bond"].includes(type.value);
      hint.hidden = !depot;
      hint.textContent = depot ? t("You also have a securities account in Mace Money. Enter here only what its balance does not already contain, otherwise it counts twice.") : "";
    };
    hints();

    const history = h("div");
    const drawHistory = () => {
      clear(history, values.length > 1 ? h("details", { class: "mn-hist", open: history.firstChild?.open }, h("summary", {}, t("{n} stored values", { n: values.length })),
        h("ul", { class: "mn-rulelist" }, values.slice().reverse().map((v) => h("li", { class: "mn-rule" }, h("span", { class: "mn-rulewhat" }, date(v.date)), h("b", {}, money(v.value, cur)),
          h("button", { type: "button", class: "m-circle mn-rulerm", "aria-label": t("Remove the value of {date}", { date: date(v.date) }), title: t("Remove"), onclick: () => {
            values = values.filter((x) => x !== v);
            if (!touched) { const l = values[values.length - 1]; total.value = amountToInput(l.value, lang); asOf.value = l.date; asOf.dispatchEvent(new Event("change", { bubbles: true })); dateTouched = false; showPrice(); }
            drawHistory();
          } }, icon("trash", { cls: "" })))))) : null);
    };
    drawHistory();

    const f = (label, input, cls = "") => h("label", { class: `m-field ${cls}`.trim() }, h("span", { class: "m-label" }, label), input);
    // the question before deleting only shows and hides, so typed changes survive a Cancel
    const ask = (on) => { confirm.hidden = !on; delBtn.hidden = on; (on ? confirm.querySelector("button") : delBtn).focus(); };
    const delBtn = a ? btn(t("Delete"), () => ask(true), { variant: "ghost", iconName: "trash", cls: "mn-assetdel" }) : null;
    const confirm = a ? h("div", { class: "m-notice", "data-level": "warn", role: "alertdialog", "aria-label": t("Confirm delete"), hidden: true }, h("span", {}, t("Delete {name} with all its values?", { name: a.name })),
      h("div", { class: "mn-problemacts" }, btn(t("Delete Asset"), () => remove(a), { cls: "mn-small", iconName: "trash" }), btn(t("Cancel"), () => ask(false), { variant: "ghost", cls: "mn-small" }))) : null;
    const save = h("button", { type: "submit", class: "m-btn", text: t("Save") });
    const el = h("form", { class: "mn-card mn-form", "data-assetform": "", novalidate: true }, h("h3", { class: "mn-h3" }, a ? t("Edit Asset") : t("New Asset")),
      h("div", { class: "mn-formgrid" }, f(t("Name"), name), f(t("Type"), type), owner.el, !a && places.length > 1 ? f(t("Save In"), select(places, target, (v) => { target = v; }, t("Save In"))) : null),
      h("div", { class: "mn-formgrid" }, f(t("Quantity"), qty), f(t("Unit"), unit), f(`${t("Price per Unit")} (${cur})`, price)),
      h("div", { class: "mn-formgrid" }, f(`${t("Current Value")} (${cur})`, total), f(t("Value As Of"), asOf), f(`${t("Purchase Price")} (${cur})`, cost), f(t("Purchase Date"), bought)),
      f(t("Note"), note), hint, history, err,
      confirm,
      h("div", { class: "mn-endrow" }, delBtn, btn(t("Cancel"), close, { variant: "ghost" }), save));

    el.addEventListener("input", () => { err.hidden = true; });
    el.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fail = (msg, input) => { err.hidden = false; err.textContent = msg; input.focus(); };
      const money0 = (input) => { const v = parseAmount(input.value, dec); return v != null && v >= 0 ? v : null; };
      if (!name.value.trim()) return fail(t("The asset needs a name."), name);
      const n = qty.value.trim() ? parseQuantity(qty.value, lang) : null;
      if (qty.value.trim() && !n) return fail(t("The quantity is not a number above zero."), qty);
      const v = money0(total);
      if (v == null) return fail(t("Enter the current value as an amount, for example {example}.", { example: amountToInput(123450, lang) }), total);
      if (cost.value.trim() && money0(cost) == null) return fail(t("The purchase price is not an amount."), cost);
      if (!asOf.value || asOf.value > todayIso()) return fail(t("The date of the value must not be in the future."), asOf);
      if (bought.value > todayIso()) return fail(t("The purchase date must not be in the future."), bought);
      const next = { id: a?.id || newId(), type: type.value, name: name.value.trim(), qty: n, unit: n ? unit.value : "", cost: cost.value.trim() ? money0(cost) : null, bought: bought.value || null, note: note.value.trim(), owners: owner.value(),
        values: touched || dateTouched ? withValue(values, asOf.value, v) : values };
      save.disabled = true;
      const ok = await app.act(async () => {
        const id = a ? a.vault : target !== "own" ? target : (own() || await app.createAccount({ name: "Assets", kind: "assets", bank: "", iban: "", currency: cur })).id;
        await app.update(id, (d) => { d.assets = { ...d.assets, [next.id]: next }; }, a ? "Asset changed" : "Asset added");
        return true;
      });
      save.disabled = false;
      if (ok) { form = null; draw(); app.toast(t("Saved")); }
    });
    return el;
  }

  async function remove(a) {
    const ok = await app.act(async () => { await app.update(a.vault, (d) => { delete d.assets[a.id]; }, "Asset deleted"); return true; });
    if (ok) { close(); app.toast(t("{name} deleted", { name: a.name })); }
  }

  app.headAdd?.bind({ label: t("Add Asset"), onClick: () => { if (form === "new") return close(); app.hero.toStart(); open("new"); } });
  app.search?.bind({ label: t("Search assets"), placeholder: t("Search name, type or note"), value: q, onQuery: (x) => { q = x; draw(); } });
  if (store.get().assetForm) { store.set({ assetForm: false }); open("new"); } else draw();
  const unsub = store.subscribe((changed) => { if (changed.has("vaults") ? !form : changed.has("assetGroup")) draw(); });
  return { destroy: unsub };
}
