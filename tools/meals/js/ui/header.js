// Page header like the dashboard: brand ("Mace Meals" + subtitle), tabs with the
// groupings of the overview (Category, Cuisine, Ingredients, Cooking Time), a search button that
// expands into a field (filters the overview as you type), Plan (week plan and shopping list, with
// the count of open items), "Add Recipe" (the new recipe form also offers the import) and the
// avatar with the profile popover. The save state shows only while something is unsaved. Phones get the views in the
// bottom tab bar (viewTabs) instead.

import { h, icon, clear, nextId } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { currentUser, paintAvatar } from "../../../shared/account.js";
import { openPopover, closePopover } from "./popover.js";
import { profileMenu } from "../../../shared/profile.js";
import { headerSearch } from "../../../shared/search.js";
import { headerAdd } from "../../../shared/header.js";
import { VERSION } from "../version.js";
import { t, tn, formatStamp } from "../i18n.js";
import { GROUP_BY } from "../model/recipe.js";
import { openCount } from "../model/shopping.js";


export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle ml-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "ml-logofallback m-grad", "aria-hidden": "true" })));

  // ── tabs: how the overview is grouped (its values are the second level, in the overview's toolbar) ──
  const GROUP_ICON = { category: "layers", cuisine: "globe", main: "carrot", time: "clock" };
  const tabs = h("nav", { class: "m-tabs ml-tabs", "aria-label": t("Group By") }, Object.entries(GROUP_BY).map(([k, label]) =>
    h("a", { class: "m-tab", href: `#/by/${k}`, "data-group": k }, icon(GROUP_ICON[k], { cls: "" }), h("span", {}, t(label)))));
  const center = h("div", { class: "m-center ml-center" }, tabs);
  function renderTabs() {
    const s = store.get();
    center.hidden = s.status !== "ready";
    for (const a of tabs.children) a.setAttribute("aria-current", String(s.route.page === "list" && a.dataset.group === s.groupBy));
  }
  // sticky parts below the header need its real height (the tabs take a second row on narrow screens)
  const size = new ResizeObserver(() => document.documentElement.style.setProperty("--ml-head", `${root.offsetHeight}px`));
  size.observe(root);

  // ── search: the shared header search; filters the overview live (Enter jumps to the first recipe) ──
  const search = headerSearch({ label: t("Search Recipes and Ingredients"), clearLabel: t("Close Search"), onQuery: (q) => app.setQuery(q) });
  search.input.addEventListener("keydown", (e) => { if (e.key === "Enter") setTimeout(() => document.querySelector(".ml-groups .ml-cardlink")?.focus(), 0); });
  const openSearch = () => search.open();

  // ── edit state ──
  // save state: only while something is not saved yet, left of the search
  const save = h("button", { type: "button", class: "m-save ml-save", "aria-live": "polite", hidden: true, onclick: () => { const s = store.get(); if (s.save === "error") app.retrySave(); else if (s.save === "conflict") app.showConflicts(); } });
  const addBtn = headerAdd({ label: t("Add Recipe"), onClick: () => { location.hash = "#/new"; } }).el;
  addBtn.classList.add("ml-addbtn");
  const viewLink = (href, ic, label, cls) => h("a", { class: `m-circle ml-viewbtn ${cls}`, href, "aria-label": label, title: label }, icon(ic, { cls: "" }));
  const planBtn = viewLink("#/plan", "calendar", t("Plan"), "ml-planbtn");
  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: (e) => openProfile(e.currentTarget) });

  clear(root,
    h("div", { class: "m-brand" },
      launcherLogo(logo, { current: "Meals", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "ml-brandtext" }, h("h1", { class: "m-title" }, h("b", {}, "Mace"), " Meals"), subtitle)),
    center,
    h("div", { class: "m-actions" },
      save,
      search.el,
      planBtn,
      addBtn,
      avatar));

  function renderSubtitle() {
    const s = store.get();
    let text;
    if (s.status === "loading") text = t("Loading…");
    else if (s.status === "offline") text = app.local ? t("Cannot Store Data") : t("Server Unreachable");
    else if (s.status === "auth") text = t("Not Signed In");
    else if (s.status === "unconfigured" || s.status === "insecure" || s.status === "hadown") text = t("Not Set Up Yet");
    else {
      const all = Object.values(app.ctl?.book?.recipes || {});
      const favs = all.filter((r) => r.favorite).length;
      text = all.length ? [tn(all.length, "{n} Recipe", "{n} Recipes"), favs ? tn(favs, "{n} Favorite", "{n} Favorites") : null].filter(Boolean).join(" · ") : t("No Recipes Yet");
      if (app.mock) text = `${text} · ${t("Sample Data")}`;
      if (app.local) text = `${text} · ${t("on this device")}`;
    }
    subtitle.textContent = text;
  }
  function renderEdit() {
    const s = store.get();
    const st = s.save;
    save.dataset.state = st === "saved" ? "" : st === "error" ? "error" : "saving";
    save.textContent = st === "saved" ? t("All Changes Saved") : st === "error" ? t("Not Saved") : st === "conflict" ? t("Conflict") : t("Saving…");
    save.title = st === "error" ? t("Not saved: {msg}. Select to try again.", { msg: s.saveError || "" }) : save.textContent;
    const ready = s.status === "ready" || s.status === "empty";
    for (const el of [addBtn, planBtn]) el.hidden = !ready;
    save.hidden = !ready || st === "saved";
    renderViews();
    search.hidden = s.status !== "ready";
  }
  function renderViews() {
    const page = store.get().route.page;
    planBtn.setAttribute("aria-current", String(page === "plan"));
    setBadge(planBtn, openCount(app.ctl?.book?.shopping), t("Plan"));
  }
  function renderAvatar() {
    const u = store.get().user;
    paintAvatar(avatar, currentUser({ demo: !!app.mock || (app.local && !!app.config?.demo), user: !app.local ? u : null }), icon("user", { cls: "" }));
    const base = t("Profile: Dark Mode, Language, Units and Connection");
    avatar.setAttribute("aria-label", u?.name ? `${base} (${u.name})` : base);
    avatar.title = base;
  }

  function openProfile(anchor) {
    openPopover({ id: "profile", anchor, label: t("Profile: Dark Mode, Language, Units and Connection"), width: 340, content: (close) => {
      const ready = ["ready", "empty"].includes(store.get().status);
      const item = (ic, text, fn) => h("button", { type: "button", class: "m-menu-item ml-menuitem", onclick: () => { close(); fn(); } }, h("span", { class: "ml-mi" }, icon(ic), h("span", {}, text)));
      const units = h("div", { class: "m-seg", role: "group", "aria-label": t("Units") },
        [["metric", "Metric"], ["us", "US"]].map(([k, label]) => h("button", { type: "button", "aria-pressed": String(store.get().units === k),
          onclick: (e) => { for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); store.set({ units: k }); } }, t(label))));
      const u = store.get().user;
      return profileMenu({
        tool: "Mace Meals", version: VERSION, demo: !!app.mock || (app.local && !!app.config?.demo),
        user: u?.name && !app.local ? u : null, via: "Home Assistant",
        onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
        settings: [
          ready ? h("div", { class: "m-menu" },
            item("history", t("Changes and Backups"), () => app.openHistory()),
            item("download", t("Export Archive"), () => app.exportArchive()),
            item("upload", t("Import Archive"), () => app.importArchive())) : null,
          ready ? h("div", { class: "m-sep" }) : null,
          h("div", { class: "m-row" }, h("span", {}, t("Units")), units),
          h("p", { class: "m-hint ml-pophint" }, t("Amounts and oven temperatures; cups stay cups. Recipes keep what was written; tap an amount to see it.")),
          app.mock || app.local ? null : [h("div", { class: "m-sep" }),
            h("div", { class: "m-pop-title" }, t("Connection")),
            connectionForm(app, () => closePopover({ restoreFocus: false }))]],
        wipe: app.local ? {
          text: t("Delete all recipes, photos and backups from this browser? Export an archive first if you need it. This cannot be undone."),
          onConfirm: async () => { closePopover({ restoreFocus: false }); await app.wipeDevice(); },
        } : null,
        notes: [
          app.local ? t("The recipes are stored only in this browser on this device. Nothing is sent anywhere.") : null,
          app.local ? (app.lastExport ? t("Last Export: {date}", { date: formatStamp(app.lastExport) }) : t("Not exported yet.")) : null,
          app.mock ? t("Sample data: nothing is saved and nothing leaves this page.") : null],
      });
    } });
  }

  const unsub = store.subscribe((c) => {
    if (c.has("status") || c.has("rev")) { renderSubtitle(); renderEdit(); }
    if (["save", "saveError"].some((k) => c.has(k))) renderEdit();
    if (c.has("user")) renderAvatar();
    if (c.has("route")) renderViews();
    if (["route", "groupBy", "status"].some((k) => c.has(k))) renderTabs();
  });
  renderSubtitle(); renderEdit(); renderAvatar(); renderTabs();
  return {
    destroy() { unsub(); size.disconnect(); },
    openProfile: () => openProfile(avatar),
    openSearch,
    setSearch(v) { search.setValue(v); },
  };
}

/** Count bubble on a round button (accent, not red: red is for alerts). */
export function setBadge(el, n, label) {
  let b = el.querySelector(".m-badge");
  if (!n) { b?.remove(); el.setAttribute("aria-label", label); el.title = label; return; }
  if (!b) { b = h("span", { class: "m-badge", "aria-hidden": "true" }); el.append(b); }
  b.textContent = n > 99 ? "99+" : String(n);
  const full = `${label}: ${tn(n, "{n} Open Item", "{n} Open Items")}`;
  el.setAttribute("aria-label", full); el.title = full;
}

/** Bottom tab bar on phones: Recipes and Plan. */
export function mountViewTabs(app, root) {
  const { store } = app;
  const tab = (href, ic, label, pages) => ({ pages, el: h("a", { class: "m-tabbar-item", href }, h("span", { class: "m-tabbar-icon" }, icon(ic, { cls: "" })), h("span", {}, label)) });
  const tabs = [tab("#/", "book", t("Recipes"), ["list", "empty", "recipe"]), tab("#/plan", "calendar", t("Plan"), ["plan"])];
  clear(root, h("nav", { class: "m-tabbar", "aria-label": t("Views") }, tabs.map((x) => x.el)));
  function render() {
    const s = store.get();
    const page = document.body.dataset.page;
    root.hidden = !(s.status === "ready" || s.status === "empty") || page === "edit" || page === "cook";
    for (const x of tabs) { if (x.pages.includes(page)) x.el.setAttribute("aria-current", "page"); else x.el.removeAttribute("aria-current"); }
    const planIcon = tabs[1].el.querySelector(".m-tabbar-icon");
    const n = openCount(app.ctl?.book?.shopping);
    let b = planIcon.querySelector(".m-badge");
    if (!n) b?.remove();
    else { if (!b) { b = h("span", { class: "m-badge" }); planIcon.append(b); } b.textContent = n > 99 ? "99+" : String(n); b.setAttribute("aria-label", tn(n, "{n} Open Item", "{n} Open Items")); }
  }
  const unsub = store.subscribe((c) => { if (c.has("status") || c.has("rev") || c.has("route")) requestAnimationFrame(render); });
  render();
  return { destroy: unsub, render };
}

/** Connection form: meals server and sign-in (Home Assistant token or password). Stored only in this browser. */
export function connectionForm(app, done) {
  const c = app.conn;
  const field = (label, value, { type = "url", placeholder = "", hint } = {}) => {
    const id = nextId("ml-f");
    const input = h("input", { id, class: "m-input", type, value: value || "", placeholder, autocomplete: "off", spellcheck: "false" });
    return { input, el: h("div", { class: "m-field" }, h("label", { class: "m-label", for: id }, label), input, hint ? h("span", { class: "m-hint" }, hint) : null) };
  };
  const api = field(t("Meals Server"), c.apiUrl, { placeholder: app.defaultApiUrl, hint: t("Leave Empty for {url}", { url: app.defaultApiUrl }) });
  const mode = app.authMode;
  const haToken = field(t("Your Home Assistant Token"), c.haToken, { type: "password", hint: t("Home Assistant › Profile › Security › Long-lived access tokens") });
  const pw = field(t("Password"), c.password, { type: "password" });
  const form = h("form", { class: "ml-connform" },
    api.el,
    mode === "password" ? pw.el : null,
    mode === "homeassistant" ? haToken.el : null,
    h("p", { class: "m-hint" }, t("Stored only in this browser.")),
    h("div", { class: "ml-formbar" }, h("button", { type: "submit", class: "m-btn" }, t("Save and Connect"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    done?.();
    app.saveConnection({ apiUrl: api.input.value.trim().replace(/\/+$/, ""), haToken: haToken.input.value.trim(), password: pw.input.value });
  });
  return form;
}
