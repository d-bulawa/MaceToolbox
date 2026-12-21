// Page header: brand ("Mace Family" + subtitle), Tree/List/Statistics tabs (own row on phones),
// save status (only while unsaved), the shared header search (filters the list, jumps to a
// person), undo/redo, add person and the avatar with the profile menu (shared order: person,
// dark mode/language, Mace Family section with changes and backups, export, import and the
// connection, account, version).

import { h, icon, iconButton, clear, nextId } from "./dom.js";
import { launcherLogo } from "../../../shared/launcher.js";
import { relationTag } from "../model/kinship.js";
import { confirmInline } from "./dialogs.js";
import { openPopover, closePopover } from "./popover.js";
import { currentUser, rememberUser, paintAvatar } from "../../../shared/account.js";
import { profileMenu } from "../../../shared/profile.js";
import { headerSearch } from "../../../shared/search.js";
import { focusSet } from "../model/focus.js";
import { VERSION } from "../version.js";
import { t, tn, getLang, setLang, setTheme, formatStamp, formatBytes } from "../i18n.js";
import { displayName, searchText } from "../model/model.js";
import { photo, lifeYears } from "./person.js";
import { layoutTree } from "../view/layout.js";


export function mountHeader(app, root) {
  const { store } = app;
  const subtitle = h("div", { class: "m-subtitle fam-subtitle" });
  const logo = h("img", { src: "../../images/logo.png", alt: "" });
  logo.addEventListener("error", () => logo.replaceWith(h("span", { class: "fam-logofallback m-grad", "aria-hidden": "true" })));

  const tabs = h("div", { class: "m-tabs fam-viewtabs", role: "group", "aria-label": t("View") },
    [["tree", "tree", "Tree"], ["list", "list", "List"], ["stats", "chart", "Statistics"]].map(([v, ic, label]) => h("button", { type: "button", class: "m-tab", "data-view": v, onclick: () => store.set({ view: v }) },
      icon(ic), h("span", {}, t(label)))));

  // search: the shared header search (round button that expands like the dashboard's). It filters the
  // list view live and previews people to jump to: people in the current focus first, then everyone else.
  const fold = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const search = headerSearch({
    label: t("Search People"), clearLabel: t("Close Search"), emptyText: t("No One Found"),
    onQuery: (q) => store.set({ q }),
    results: (q) => {
      const tree = app.ctl?.tree;
      if (!tree) return [];
      const words = fold(q).split(/\s+/).filter(Boolean);
      const hits = Object.values(tree.people).filter((p) => { const x = searchText(p); return words.every((w) => x.includes(w)); })
        .sort((a, b) => displayName(a).localeCompare(displayName(b)));
      const s = store.get();
      const center = s.focusId && tree.people[s.focusId] ? s.focusId : tree.meta.homeId;
      const focus = focusSet(app.ctl.ix, center, { scope: s.scope, ext: s.ext, family: s.family });
      const item = (p) => {
        const rel = relationTag(app.ctl.ix, tree.meta.homeId, p.id);
        return { title: displayName(p), sub: [lifeYears(p), rel ? t(rel) : ""].filter(Boolean).join(" · "), icon: photo(app.ctl, p), onSelect: () => app.jumpTo(p.id) };
      };
      if (!focus) return [{ items: hits.map(item) }];
      return [{ label: t("In Focus"), items: hits.filter((p) => focus.has(p.id)).map(item) },
        { label: t("Everyone Else"), items: hits.filter((p) => !focus.has(p.id)).map(item) }];
    },
  });
  const openSearch = () => search.open();

  // undo / redo / save state
  const undoBtn = iconButton("undo", t("Undo"), () => app.undo(), { size: "sm", cls: "fam-undo" });
  const redoBtn = iconButton("redo", t("Redo"), () => app.redo(), { size: "sm", cls: "fam-redo" });
  // save state: only while something is not saved yet, left of the search (the page warns before closing then)
  const save = h("button", { type: "button", class: "m-save fam-save", "aria-live": "polite", hidden: true, onclick: () => onSaveClick() });
  const addBtn = h("button", { type: "button", class: "m-btn fam-addbtn", onclick: () => app.openAdd(store.get().selected, null) }, icon("plus"), h("span", {}, t("Add Person")));

  const avatar = h("button", { type: "button", class: "m-avatar", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: (e) => openProfile(e.currentTarget) });
  function renderAvatar() {
    const u = currentUser({ demo: !!app.mock || (app.local && !!app.config?.demo), user: !app.local ? store.get().user : null });
    if (u && !app.mock && !app.local) rememberUser(u);
    paintAvatar(avatar, u, icon("user", { cls: "" }));
    const base = t("Profile: Dark Mode, Language and Connection");
    avatar.setAttribute("aria-label", u?.name ? `${base} (${u.name})` : base);
    avatar.title = base;
  }

  clear(root,
    h("div", { class: "m-brand" },
      launcherLogo(logo, { current: "Family Tree", dashboardUrl: app.config.dashboardUrl }),
      h("div", { class: "fam-brandtext" }, h("h1", { class: "m-title" }, h("b", {}, "Mace"), " Family"), subtitle)),
    h("div", { class: "m-center" }, tabs),
    h("div", { class: "m-actions" },
      save,
      search.el,
      h("div", { class: "fam-editgroup" }, undoBtn, redoBtn),
      addBtn,
      avatar));

  function renderSubtitle() {
    const s = store.get();
    let text;
    if (s.status === "loading") text = t("Loading…");
    else if (s.status === "offline") text = app.local ? t("Cannot Store Data") : t("Server Unreachable");
    else if (s.status === "auth") text = t("Not Signed In");
    else if (s.status === "unconfigured" || s.status === "insecure") text = t("Not Set Up Yet");
    else {
      const n = Object.keys(app.ctl?.tree?.people || {}).length;
      const gens = n ? layoutGens() : 0;
      text = n ? `${tn(n, "{n} Person", "{n} People")} · ${tn(gens, "{n} Generation", "{n} Generations")}` : t("No People Yet");
      if (app.mock) text = `${text} · ${t("Sample Data")}`;
      if (app.local) text = `${text} · ${t("on this device")}`;
    }
    subtitle.textContent = text;
  }
  let genCache = { rev: -1, n: 0 };
  function layoutGens() {
    const s = store.get();
    if (genCache.rev !== s.rev) genCache = { rev: s.rev, n: layoutTree(app.ctl?.tree, { homeId: app.ctl?.tree.meta.homeId }).rows.length };
    return genCache.n;
  }

  function renderTabs() {
    for (const b of tabs.children) b.setAttribute("aria-current", String(b.dataset.view === store.get().view));
  }
  function renderEdit() {
    const s = store.get();
    undoBtn.disabled = !s.canUndo;
    redoBtn.disabled = !s.canRedo;
    undoBtn.title = s.canUndo ? t("Undo: {what}", { what: s.undoLabel }) : t("Undo");
    redoBtn.title = s.canRedo ? t("Redo: {what}", { what: s.redoLabel }) : t("Redo");
    undoBtn.setAttribute("aria-label", undoBtn.title);
    redoBtn.setAttribute("aria-label", redoBtn.title);
    const st = s.save;
    save.hidden = st === "saved" || app.readOnly;
    save.dataset.state = st === "saved" ? "" : st === "error" ? "error" : "saving";
    save.textContent = st === "saved" ? t("All Changes Saved") : st === "error" ? t("Not Saved") : st === "conflict" ? t("Conflict") : t("Saving…");
    save.title = st === "error" ? t("Not saved: {msg}. Select to try again.", { msg: s.saveError || "" }) : save.textContent;
    const ready = s.status === "ready" || s.status === "empty";
    for (const el of [undoBtn, redoBtn, addBtn]) el.hidden = !ready || app.readOnly;
    if (!ready) save.hidden = true;
    search.hidden = s.status !== "ready";
  }
  function onSaveClick() {
    const s = store.get();
    if (s.save === "error") app.retrySave();
    else if (s.save === "conflict") app.showConflicts();
  }

  function openProfile(anchor) {
    openPopover({
      id: "profile", anchor, label: t("Profile: Dark Mode, Language and Connection"), width: 340,
      content: (close) => {
        const ready = ["ready", "empty"].includes(store.get().status) && !app.readOnly;
        const item = (ic, text, fn) => h("button", { type: "button", class: "m-menu-item fam-menuitem", onclick: () => { close(); fn(); } }, h("span", { class: "fam-mi" }, icon(ic), h("span", {}, text)));
        const u = store.get().user;
        return profileMenu({
          tool: "Mace Family", version: VERSION, demo: !!app.mock || (app.local && !!app.config?.demo),
          user: u?.name && !app.local ? u : null, via: "Home Assistant",
          onTheme: () => app.themeChanged?.(), onLang: () => { closePopover({ restoreFocus: false }); app.remount(); },
          settings: [
            ready ? h("div", { class: "m-menu" },
              item("history", t("Changes and Backups"), () => app.openHistory()),
              item("download", t("Export Archive"), () => app.exportArchive()),
              item("upload", t("Import Archive"), () => app.importArchive())) : null,
            app.mock ? null : [h("div", { class: "m-sep" }),
              h("div", { class: "m-pop-title" }, app.local ? t("This Device") : t("Connection")),
              app.local ? deviceSection(app) : connectionForm(app, () => closePopover({ restoreFocus: false }))]],
          notes: [app.mock ? t("Sample data: nothing is saved and nothing leaves this page.") : null],
        });
      },
    });
  }

  const unsub = store.subscribe((changed) => {
    if (["status", "rev"].some((k) => changed.has(k))) { renderSubtitle(); renderEdit(); }
    if (changed.has("view")) renderTabs();
    if (["canUndo", "canRedo", "save", "saveError", "status", "undoLabel", "redoLabel"].some((k) => changed.has(k))) renderEdit();
    if (changed.has("user")) renderAvatar();
  });
  renderSubtitle(); renderTabs(); renderEdit(); renderAvatar();
  return { destroy: unsub, openProfile: () => openProfile(avatar), openSearch };
}

/** Local mode: your name for the change log, storage use, export/import, delete everything. */
function deviceSection(app) {
  const id = nextId("fam-f");
  const name = h("input", { id, class: "m-input", type: "text", value: app.localName, autocomplete: "name", placeholder: t("e.g. Jonas") });
  name.addEventListener("change", () => app.setLocalName(name.value));
  const usage = h("p", { class: "m-hint fam-usage" }, t("Checking Storage…"));
  app.data?.usage?.().then((u) => {
    const parts = [];
    if (u.used != null) parts.push(u.quota ? t("{used} of {quota} Used", { used: formatBytes(u.used), quota: formatBytes(u.quota) }) : formatBytes(u.used));
    if (u.persisted === true) parts.push(t("kept permanently"));
    else if (u.persisted === false) parts.push(t("the browser may clear it if storage runs low"));
    usage.textContent = parts.join(" · ");
  }).catch(() => { usage.textContent = ""; });
  const last = app.lastExport;
  const wipe = h("button", { type: "button", class: "m-pill fam-wipe" }, icon("trash"), t("Delete All Data on This Device"));
  wipe.addEventListener("click", () => confirmInline(wipe, {
    text: t("Delete the tree, all files and backups from this browser? Export an archive first if you need it. This cannot be undone."),
    confirm: t("Delete Everything"),
    onConfirm: async () => { closePopover({ restoreFocus: false }); await app.wipeDevice(); },
  }));
  return h("div", { class: "fam-device" },
    h("div", { class: "m-field" }, h("label", { class: "m-label", for: id }, t("Your Name")), name,
      h("span", { class: "m-hint" }, t("Shown in the change log."))),
    h("p", { class: "m-hint" }, t("The tree is stored only in this browser on this device. Nothing is sent anywhere.")),
    usage,
    h("p", { class: "m-hint" }, last ? t("Last Export: {date}", { date: formatStamp(last) }) : t("Not exported yet.")),
    h("div", { class: "fam-row2" },
      h("button", { type: "button", class: "m-btn", onclick: () => { closePopover({ restoreFocus: false }); app.exportArchive(); } }, icon("download"), t("Export Archive")),
      h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { closePopover({ restoreFocus: false }); app.importArchive(); } }, icon("upload"), t("Import Archive"))),
    h("div", { class: "m-sep" }),
    wipe);
}

/** Connection form: backend, sign-in (Home Assistant token or password), Immich. Stored only in this browser. */
export function connectionForm(app, done) {
  const c = app.conn;
  const field = (label, value, { type = "url", placeholder = "", hint } = {}) => {
    const id = nextId("fam-f");
    const input = h("input", { id, class: "m-input", type, value: value || "", placeholder, autocomplete: "off", spellcheck: "false" });
    return { input, el: h("div", { class: "m-field" }, h("label", { class: "m-label", for: id }, label), input, hint ? h("span", { class: "m-hint" }, hint) : null) };
  };
  const api = field(t("Family Server"), c.apiUrl, { placeholder: app.defaultApiUrl, hint: t("Leave Empty for {url}", { url: app.defaultApiUrl }) });
  const mode = app.authMode;
  const haUrl = field(t("Home Assistant Address"), c.haUrl, { placeholder: "http://192.168.178.100:8123" });
  const haToken = field(t("Your Home Assistant Token"), c.haToken, { type: "password", hint: t("Home Assistant › Profile › Security › Long-lived access tokens") });
  const pw = field(t("Password"), c.password, { type: "password" });
  const imUrl = field(t("Immich Address"), c.immichUrl, { placeholder: "http://192.168.178.20:2283", hint: t("May stay empty if the family server has FAMILY_IMMICH_URL; then there is no “Open in Immich” link.") });
  const imKey = field(t("Immich API Key"), c.immichKey, { type: "password", hint: t("Permissions: person.read, person.statistics, asset.read, asset.view, server.about") });
  const form = h("form", { class: "fam-connform" },
    api.el,
    mode === "password" ? pw.el : null,
    mode !== "password" && mode !== "none" ? [haUrl.el, haToken.el] : null,
    h("b", { class: "fam-formhead" }, "Immich"), imUrl.el, imKey.el,
    h("p", { class: "m-hint" }, t("Stored only in this browser.")),
    h("div", { class: "fam-formbar" }, h("button", { type: "submit", class: "m-btn" }, t("Save and Connect"))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const clean = (v) => v.value.trim().replace(/\/+$/, "");
    done?.();
    app.saveConnection({ apiUrl: clean(api.input), haUrl: clean(haUrl.input), haToken: haToken.input.value.trim(), password: pw.input.value, immichUrl: clean(imUrl.input), immichKey: imKey.input.value.trim() });
  });
  return form;
}
