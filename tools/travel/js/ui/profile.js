// Profile popover: dark mode and language (shared rows), the sync state and a way into the settings (people,
// home, connection, Immich). Settings dialog: everything that is not a visit.

import { h, clear, icon, iconButton, personDot } from "./dom.js";
import { openPopover, closePopover, toast } from "./popover.js";
import { openSheet, field, input } from "./sheet.js";
import { profileRows } from "../../../shared/profile.js";
import { placeSearch } from "./place-search.js";
import { peopleOf, metaOf, newId, normPerson, freeColor, COLORS } from "../model/travel.js";
import { countryName } from "../model/geo.js";
import * as S from "../settings.js";
import { t, tn, ago, num, getLang } from "../i18n.js";
import { VERSION } from "../version.js";

export function openProfile(app, anchor) {
  const st = app.repo.state;
  const meta = metaOf(app.repo.map);
  openPopover({
    id: "profile", anchor, label: t("Profile: Settings and Connections"), width: 340,
    content: (close) => h("div", { class: "tv-profile" },
      profileRows({ darkLabel: t("Dark Mode"), langLabel: t("Language"), onLang: () => { closePopover({ restoreFocus: false }); app.remount(); } }),
      h("div", { class: "m-sep" }),
      h("div", { class: "m-row" }, h("span", {}, t("Data")), h("span", { class: "tv-pstate", "data-state": st.sync }, app.mock ? t("Sample data (demo)") : syncText(st))),
      app.immich ? h("div", { class: "m-row" }, h("span", {}, "Immich"), h("span", { class: "tv-pstate" }, meta.lastImmichSync ? t("Synced {when}", { when: ago(meta.lastImmichSync) }) : t("Not synced yet"))) : null,
      h("div", { class: "tv-pbtns" },
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { close(); app.openSettings(); } }, icon("people", { cls: "" }), t("People, Home and Immich")),
        !app.mock && st.sync !== "unconfigured" ? h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { app.repo.sync(); close(); } }, icon("sync", { cls: "" }), t("Sync Now")) : null),
      h("p", { class: "tv-pnote" }, t("Map data: Natural Earth. Country facts: mledoze/countries (ODbL).")),
      h("p", { class: "tv-version" }, `Mace Travel ${VERSION}`)),
  });
}

function syncText(st) {
  if (st.sync === "syncing") return t("Syncing…");
  if (st.sync === "unconfigured") return t("Only on this device");
  if (st.sync === "offline") return st.pending ? t("Offline, {n} waiting", { n: st.pending }) : t("Offline");
  if (st.sync === "auth") return t("Not signed in");
  if (st.sync === "error") return t("Sync failed");
  return st.lastSync ? t("Synced {when}", { when: ago(st.lastSync) }) : t("Synced");
}

// ── settings dialog ──

export function openSettings(app, focus = "") {
  openSheet({
    title: t("Settings"), wide: true,
    body: () => {
      const root = h("div", { class: "tv-settings" });
      const draw = () => clear(root, peopleSection(app, draw), homeSection(app, draw), app.mock ? null : connectionSection(app), immichSection(app, draw));
      draw();
      if (focus === "people") setTimeout(() => root.querySelector(".tv-prow input, .tv-addperson")?.focus(), 30);
      return root;
    },
  });
}

const section = (title, ...children) => h("section", { class: "tv-ssection" }, h("h3", { class: "m-section-title" }, title), ...children);

function peopleSection(app, redraw) {
  const people = peopleOf(app.repo.map);
  const rows = people.map((p) => {
    const name = input(p.name, { "aria-label": t("Name"), maxlength: 60 });
    name.addEventListener("change", () => { const v = name.value.trim(); if (v && v !== p.name) app.repo.change((m) => { m.people[p.id] = { ...m.people[p.id], name: v }; return m; }, "Person renamed"); });
    const sw = h("button", { type: "button", class: "tv-colorbtn", title: t("Change Colour"), "aria-label": t("Change Colour of {name}", { name: p.name }),
      onclick: async () => { await app.repo.change((m) => { m.people[p.id] = { ...m.people[p.id], color: (p.color % COLORS) + 1 }; return m; }, "Colour changed"); redraw(); } }, personDot(p, "tv-pdot tv-pdotbig"));
    const link = h("div", { class: "tv-immichlink" });
    const drawLink = () => {
      if (p.immichId) clear(link, h("span", { class: "m-tag", "data-accent": "" }, icon("photo"), p.immichName || t("Linked")), h("button", { type: "button", class: "tv-linkx", title: t("Unlink"), "aria-label": t("Unlink"), onclick: async () => { await app.repo.change((m) => { m.people[p.id] = { ...m.people[p.id], immichId: "", immichName: "" }; return m; }, "Immich person unlinked"); redraw(); } }, icon("close")));
      else if (app.immich) clear(link, h("button", { type: "button", class: "m-chip", onclick: () => pickImmichPerson(app, p, link, redraw) }, icon("photo"), t("Link Immich Person")));
      else clear(link);
    };
    drawLink();
    let confirm = false;
    const del = iconButton("trash", t("Remove {name}", { name: p.name }), async () => {
      if (!confirm) { confirm = true; del.dataset.confirm = ""; del.title = t("Click again to remove {name} and their layer", { name: p.name }); toast(t("Click again to remove {name}. Visits stay.", { name: p.name })); return; }
      await app.repo.remove("people", [p.id], "Person removed");
      redraw(); app.refresh();
    }, { cls: "tv-pdel" });
    return h("div", { class: "tv-prow" }, sw, name, link, del);
  });
  const add = h("button", { type: "button", class: "m-btn tv-addperson", "data-variant": "ghost", onclick: async () => {
    const id = newId("p");
    await app.repo.change((m) => { m.people[id] = normPerson({ id, name: t("New Person"), color: freeColor(m), order: Object.keys(m.people).length }); return m; }, "Person added");
    app.showLayer(id);
    redraw();
    setTimeout(() => [...document.querySelectorAll(".tv-prow input")].pop()?.select(), 30);
  } }, icon("plus", { cls: "" }), t("Add Person"));
  return section(t("People"), h("p", { class: "m-hint" }, t("Each person is a layer on the map. The colour button changes the colour.")), h("div", { class: "tv-prows" }, rows), add);
}

async function pickImmichPerson(app, p, host, redraw) {
  const q = input(p.name, { type: "search", "aria-label": t("Search Immich People") });
  const list = h("div", { class: "tv-results" });
  const run = async () => {
    const hits = await app.immich.searchPeople(q.value.trim()).catch((err) => { toast(t("Immich: {msg}", { msg: err.message }), { error: true }); return []; });
    clear(list, hits.slice(0, 8).map((x) => {
      const img = h("span", { class: "tv-face" });
      app.immich.personThumb(x.id).then((u) => { img.style.backgroundImage = `url("${u}")`; }).catch(() => {});
      return h("button", { type: "button", class: "tv-result", onclick: async () => { await app.repo.change((m) => { m.people[p.id] = { ...m.people[p.id], immichId: x.id, immichName: x.name }; return m; }, "Immich person linked"); redraw(); } }, img, h("span", { class: "tv-resulttext" }, h("b", {}, x.name || t("Unnamed"))));
    }), hits.length ? null : h("p", { class: "tv-muted" }, t("No one found in Immich.")));
  };
  let timer = 0;
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  clear(host, q, list);
  q.focus();
  run();
}

function homeSection(app, redraw) {
  const meta = metaOf(app.repo.map);
  const lang = getLang();
  const holder = h("div", {});
  const save = async (patch) => { await app.repo.change((m) => { m.meta.main = { ...metaOf(m), ...patch }; return m; }, "Home changed"); redraw(); app.refresh(); };
  const radius = input(String(meta.homeRadiusKm), { type: "number", min: 0, max: 500, step: 5, "aria-label": t("Home Radius in km"), class: "m-input tv-narrow" });
  radius.addEventListener("change", () => save({ homeRadiusKm: Math.max(0, Math.min(500, Number(radius.value) || 0)) }));
  if (meta.home) clear(holder, h("div", { class: "tv-placecard" }, h("span", { class: "tv-placeicon" }, icon("home")),
    h("div", { class: "tv-placetext" }, h("b", {}, meta.home.name), h("span", { class: "m-hint" }, countryName(app.geo.countries, meta.home.country, lang))),
    h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => clear(holder, placeSearch({ autofocus: true, kinds: ["city"], onPick: (place) => save({ home: place }) })) }, t("Change"))));
  else clear(holder, placeSearch({ kinds: ["city"], placeholder: "Your home town", onPick: (place) => save({ home: place }) }));
  return section(t("Home"), h("p", { class: "m-hint" }, t("Start and end of every trip: used for the distance flown and the farthest place. Photos near home are not imported.")), holder,
    field(t("Ignore Photos Within (km)"), radius));
}

function connectionSection(app) {
  const url = input(S.get("server") || app.config.serverUrl || "/travel-api", { type: "text", placeholder: "/travel-api", "aria-label": t("Server Address") });
  const token = input(S.get("token") || "", { type: "password", placeholder: t("Long-lived access token"), "aria-label": t("Home Assistant Token") });
  const form = h("form", { class: "tv-form" },
    field(t("Server Address"), url, t("travel-api on the NAS, through the gateway: /travel-api")),
    field(t("Home Assistant Token"), token, t("Your own long-lived token (HA profile, Security). Stored only in this browser.")),
    h("div", { class: "tv-endrow" }, h("button", { type: "submit", class: "m-btn" }, t("Save and Connect"))));
  form.addEventListener("submit", (e) => { e.preventDefault(); S.set("server", url.value.trim().replace(/\/+$/, "")); S.set("token", token.value.trim()); app.reconnect(); toast(t("Connecting…")); });
  return section(t("Connection"), h("p", { class: "m-hint" }, t("Without a server the map stays on this device only.")), form);
}

function immichSection(app, redraw) {
  const meta = metaOf(app.repo.map);
  const linked = peopleOf(app.repo.map).filter((p) => p.immichId).length;
  const progress = h("p", { class: "m-hint tv-syncprog", "aria-live": "polite" });
  const syncBtn = h("button", { type: "button", class: "m-btn", disabled: !app.immich || !linked }, icon("sync", { cls: "" }), t("Sync Now"));
  syncBtn.addEventListener("click", async () => {
    syncBtn.disabled = true;
    try {
      const r = await app.runImmichSync((p) => { progress.textContent = t("{name}: {n} photos read ({step}/{of})", { name: p.person, n: num(p.photos), step: p.step, of: p.of }); });
      progress.textContent = t("{a} new, {u} updated, {n} photos read.", { a: r.added.length, u: r.updated.length, n: num(r.photos || 0) });
    } catch (err) { progress.textContent = t("Immich: {msg}", { msg: err.message }); }
    syncBtn.disabled = false;
  });
  const auto = h("button", { type: "button", class: "m-switch", role: "switch", "aria-checked": String(S.get("immich-auto", "1") === "1"), "aria-label": t("Sync Once a Day") });
  auto.addEventListener("click", () => { const on = auto.getAttribute("aria-checked") !== "true"; auto.setAttribute("aria-checked", String(on)); S.set("immich-auto", on ? "1" : "0"); });
  const parts = [
    h("p", { class: "m-hint" }, t("Places of photos where a linked person is recognised become visits automatically; albums holding those photos are linked. Deleted ones do not come back.")),
  ];
  if (!app.mock) {
    const url = input(S.get("immich-url") || app.config.immichUrl || "", { type: "url", placeholder: "http://192.168.178.20:2283", "aria-label": t("Immich Address") });
    const key = input(S.get("immich-key") || "", { type: "password", placeholder: t("API key"), "aria-label": t("Immich API Key") });
    const form = h("form", { class: "tv-form" },
      h("div", { class: "tv-two" }, field(t("Immich Address"), url), field(t("API Key"), key, t("Immich, Account Settings, API Keys: read rights for people, assets and albums. Stored only in this browser."))),
      h("div", { class: "tv-endrow" }, h("button", { type: "submit", class: "m-btn", "data-variant": "ghost" }, t("Save"))));
    form.addEventListener("submit", (e) => { e.preventDefault(); S.set("immich-url", url.value.trim().replace(/\/+$/, "")); S.set("immich-key", key.value.trim()); app.setupImmich(); redraw(); toast(t("Immich saved.")); });
    parts.push(form);
  }
  parts.push(
    h("div", { class: "m-row tv-srow" }, h("span", {}, t("Sync Once a Day")), auto),
    h("div", { class: "tv-endrow tv-syncrow" },
      h("span", { class: "m-hint" }, !app.immich ? t("Enter the address and API key first.") : !linked ? t("Link at least one person to an Immich person above.") : meta.lastImmichSync ? t("Last sync {when}", { when: ago(meta.lastImmichSync) }) : t("Not synced yet")),
      h("span", { class: "tv-grow" }), syncBtn),
    progress);
  return section("Immich", ...parts);
}
