// View tools of one list page (shared/viewbar.js, same as Mace Military): Filter sheet, Sort and Group menus,
// Collapse All and the collapsible groups. Filters live while the page is open; sort, group and closed groups are
// kept per device (gn-sort-<page>, gn-group-<page>, gn-fold-<page>).
//
//   const view = listView("ammo", { filters: { caliber: "" }, sort: [["name", "Name"], …], group: [["caliber", "Caliber"], …, NONE] });
//   view.f.caliber                       current filters
//   view.arrange(rows, { compare: { name: fn }, key: { caliber: (x) => key | [keys] }, order: (a, b) => n | [keys], title: (key) => text })   → groups
//   view.bar(app, redraw, { options, active, groups, searching })   → tool row for the page head
//   view.draw(groups, redraw, { body: (rows) => Node, cls, searching })   → Node[]
// Labels in the sort and group lists are English and translated here (t).
import { h } from "./dom.js";
import { openSheet, closeSheet } from "./sheet.js";
import { viewBar, foldState, foldGroup } from "../../../shared/viewbar.js";
import * as S from "../settings.js";
import { t } from "../i18n.js";

export const NONE = ["none", "No Grouping"];

export function listView(page, { filters = {}, sort = [], group = [] } = {}) {
  const f = { ...filters };
  const fold = foldState(S, `fold-${page}`);
  const chosen = (what, list) => { const v = S.get(`${what}-${page}`, ""); return list.some(([k]) => k === v) ? v : list[0]?.[0] || ""; };
  const pick = (what, list, redraw) => (v) => { S.set(`${what}-${page}`, v === list[0][0] ? "" : v); redraw(); };
  const foldKey = (key) => `${chosen("group", group)}:${key}`;
  const view = {
    f,
    get sort() { return chosen("sort", sort); },
    get group() { return chosen("group", group); },
    /** One active-filter chip that sets the filter back to "off" (default ""). */
    chip: (redraw, name, label, off = "") => (f[name] !== off ? [label, () => { f[name] = off; redraw(); }] : null),
    set: (redraw, name) => (v) => { f[name] = v; redraw(); },

    /** Sorted rows in groups [{ key, title, rows }] ("" last); one group with key null when nothing is grouped. */
    arrange(rows, { compare = {}, key = {}, order = null, title = (k) => k }) {
      const sorted = compare[view.sort] ? [...rows].sort(compare[view.sort]) : rows;
      const by = view.group;
      if (!key[by]) return sorted.length ? [{ key: null, title: "", rows: sorted }] : [];
      const map = new Map();
      for (const x of sorted) for (const k of [key[by](x)].flat()) { if (!map.has(k)) map.set(k, []); map.get(k).push(x); }
      const rank = order?.(by);
      const cmp = Array.isArray(rank) ? (a, b) => (rank.indexOf(a) + 1 || 999) - (rank.indexOf(b) + 1 || 999)
        : rank || ((a, b) => title(a, by).localeCompare(title(b, by), undefined, { numeric: true }));
      return [...map.keys()].sort((a, b) => Number(a === "") - Number(b === "") || cmp(a, b)).map((k) => ({ key: k, title: title(k, by), rows: map.get(k) }));
    },

    bar(redraw, { options, active = [], groups = [], searching = false }) {
      const names = (list) => list.map(([k, l]) => [k, t(l)]);
      return viewBar({
        filter: { count: active.filter(Boolean).length, build: options, onReset: () => { Object.assign(f, filters); redraw(); }, openSheet, closeSheet },
        sort: sort.length ? { options: names(sort), value: view.sort, onPick: pick("sort", sort, redraw) } : null,
        group: group.length ? { options: names(group), value: view.group, onPick: pick("group", group, redraw) } : null,
        collapse: searching ? null : { keys: groups.filter((g) => g.key !== null).map((g) => foldKey(g.key)), fold, onToggle: redraw },
      });
    },

    draw: (groups, redraw, { body, cls = "gn-foldplain", searching = false }) => groups.map((g) => (g.key === null
      ? h("section", { class: cls }, body(g.rows))
      : foldGroup({ key: foldKey(g.key), title: g.title, count: g.rows.length, fold, onToggle: redraw, open: searching, cls, body: () => body(g.rows) }))),
  };
  return view;
}
