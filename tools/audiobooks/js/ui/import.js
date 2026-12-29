// Import view (#/import): NAS folder + scan, upload (files or a whole folder, grouped into books),
// merging multi-file books into one m4b (Audiobookshelf's M4B encoder, one at a time), automatic
// categorization (tag suggestions, metadata match) and what is possible with Audible, Spotify and Apple.

import { h, icon, clear, switchRow } from "./dom.js";
import { groupFiles, mergeCandidates, fmtSize, AUDIO_EXT, EXTRA_EXT } from "../logic/import.js";
import { planTagging, parseRules } from "../logic/categorize.js";
import { SKIP_REASON } from "./labels.js";
import { toast } from "./popover.js";
import * as S from "../settings.js";
import { t, tn, num, locale, fmtDur } from "../i18n.js";

const panel = (iconName, title, ...body) => h("section", { class: "m-card ab-panel" },
  h("h2", { class: "ab-panelhead" }, h("span", { class: "ab-panelico" }, icon(iconName)), title), ...body);
const note = (text) => h("p", { class: "ab-note", text });

export function mountImport(app, root) {
  const { store } = app;
  const host = h("div", { class: "ab-import" });
  clear(root, host);
  const up = { jobs: [], skipped: [], running: false, done: new Set(), failed: new Map() };
  const merge = { picked: new Set(), queue: [], running: null };
  const cat = { onlyUntagged: true, dropped: new Map(), running: false };

  function render() {
    const s = store.get();
    if (s.conn.status !== "online") { clear(host, h("div", { class: "m-empty ab-empty" }, h("b", { text: t("Not Connected") }))); return; }
    if (!app.canImport()) { clear(host, h("div", { class: "m-empty ab-empty" }, h("b", { text: t("No Permission") }), h("span", { text: t("This Audiobookshelf user may not upload or change audiobooks.") }))); return; }
    clear(host,
      h("div", { class: "ab-importgrid m-cols" },
        h("div", { class: "ab-importcol m-col" }, folderPanel(), uploadPanel(), mergePanel()),
        h("div", { class: "ab-importcol m-col" }, categorizePanel(), sourcesPanel())));
  }

  // ── NAS folder ──
  function folderPanel() {
    const lib = app.library();
    const admin = s().user?.isAdmin;
    return panel("folder", t("From the NAS Folder"),
      note(t("Copy audiobooks into the library folder on the NAS, one folder per book: Author / Series / Title. Single m4b files with chapters work best; mp3 folders work too.")),
      lib ? h("p", { class: "ab-path" }, icon("folder"), h("code", { text: lib.folders.map((f) => f.path).join(", ") || "–" })) : null,
      note(t("Audiobookshelf notices new folders by itself. If something is missing, scan the library.")),
      h("div", { class: "ab-actions" },
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", disabled: !admin || null, onclick: async () => {
          await app.act(() => app.client.scan(lib.id), t("Scan started. New audiobooks appear in a moment."));
          setTimeout(() => app.reload(), app.mock ? 800 : 6000);
        } }, icon("refresh"), t("Scan Library")),
        !admin ? h("span", { class: "ab-muted", text: t("Scanning needs an admin user.") }) : null));
  }

  // ── upload ──
  function uploadPanel() {
    const accept = [...AUDIO_EXT, ...EXTRA_EXT].map((e) => `.${e}`).join(",");
    const filesIn = h("input", { type: "file", multiple: true, accept, hidden: true });
    const dirIn = h("input", { type: "file", multiple: true, hidden: true, webkitdirectory: true });
    const take = (list) => {
      const files = [...list].map((f) => ({ name: f.name, size: f.size, path: f.webkitRelativePath || f.relPath || f.name, file: f }));
      const g = groupFiles(files);
      up.jobs = g.jobs; up.skipped = g.skipped; up.done = new Set(); up.failed = new Map();
      render();
    };
    filesIn.addEventListener("change", () => take(filesIn.files));
    dirIn.addEventListener("change", () => take(dirIn.files));
    const zone = h("div", { class: "m-dropzone ab-drop" }, icon("upload"),
      h("b", { text: t("Drop audiobook files or folders here") }),
      h("span", { text: t("m4b, m4a, mp3, flac, ogg and covers (jpg, png)") }),
      h("div", { class: "ab-actions" },
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => filesIn.click() }, t("Choose Files")),
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => dirIn.click() }, t("Choose Folder"))),
      filesIn, dirIn);
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.dataset.over = ""; });
    zone.addEventListener("dragleave", () => delete zone.dataset.over);
    zone.addEventListener("drop", async (e) => { e.preventDefault(); delete zone.dataset.over; take(await droppedFiles(e.dataTransfer)); });

    const lib = app.library();
    const pending = up.jobs.filter((j, i) => !up.done.has(i));
    return panel("upload", t("Upload"),
      note(t("Uploads go into the same library folder on the NAS. Each book becomes its own folder.")),
      zone,
      up.jobs.length ? h("div", { class: "ab-jobs" },
        h("p", { class: "ab-count", text: `${tn(up.jobs.length, "{n} Audiobook", "{n} Audiobooks")} · ${fmtSize(up.jobs.reduce((x, j) => x + j.size, 0), locale())}` }),
        up.jobs.map((j, i) => jobRow(j, i))) : null,
      up.skipped.length ? h("details", { class: "ab-skipped" },
        h("summary", { text: tn(up.skipped.length, "{n} file skipped", "{n} files skipped") }),
        h("ul", {}, up.skipped.slice(0, 50).map((x) => h("li", {}, h("code", { text: x.name }), ` · ${t(SKIP_REASON[x.reason])}`)))) : null,
      up.skipped.some((x) => x.reason === "drm") ? h("p", { class: "m-notice", "data-level": "warn", text: t("Copy-protected files (Audible aax/aaxc, Apple m4p) cannot be played by Audiobookshelf and were left out.") }) : null,
      up.jobs.length ? h("div", { class: "ab-actions" },
        h("button", { type: "button", class: "m-btn", disabled: up.running || !pending.length || !lib || null, onclick: () => runUpload(lib) },
          icon("upload"), up.running ? t("Uploading…") : tn(pending.length, "Upload {n} Audiobook", "Upload {n} Audiobooks")),
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", disabled: up.running || null, onclick: () => { up.jobs = []; up.skipped = []; render(); } }, t("Clear"))) : null);
  }
  function jobRow(j, i) {
    const field = (key, label) => {
      const inp = h("input", { class: "m-input ab-jobinput", value: j[key], "aria-label": label, placeholder: label, disabled: up.running || up.done.has(i) || null });
      inp.addEventListener("input", () => { j[key] = inp.value; });
      return inp;
    };
    const status = up.done.has(i) ? h("span", { class: "m-tag", "data-accent": "", text: t("Uploaded") })
      : up.failed.has(i) ? h("span", { class: "ab-errtext", text: up.failed.get(i) })
      : up.running === i ? h("span", { class: "m-tag", text: t("Uploading…") }) : null;
    return h("div", { class: "ab-job" },
      h("div", { class: "ab-jobfields" }, field("title", t("Title")), field("author", t("Author")), field("series", t("Series"))),
      h("div", { class: "ab-jobmeta" },
        h("span", { text: `${tn(j.files.length, "{n} file", "{n} files")} · ${fmtSize(j.size, locale())} · ${j.formats.join(", ")}` }),
        j.merge ? h("span", { class: "m-tag", text: t("Merge into m4b afterwards") }) : null,
        status));
  }
  async function runUpload(lib) {
    const folder = lib.folders[0];
    for (let i = 0; i < up.jobs.length; i++) {
      if (up.done.has(i)) continue;
      const j = up.jobs[i];
      if (!j.title.trim()) { up.failed.set(i, t("Title is missing.")); continue; }
      up.running = i; up.failed.delete(i); render();
      try { await app.client.upload({ libraryId: lib.id, folderId: folder.id, title: j.title.trim(), author: j.author.trim(), series: j.series.trim(), files: j.files.map((f) => f.file || f) }); up.done.add(i); }
      catch (err) { up.failed.set(i, err.status === 409 ? t("This book folder already exists on the NAS.") : err.message || String(err)); }
    }
    up.running = false;
    render();
    toast(tn(up.done.size, "{n} audiobook uploaded.", "{n} audiobooks uploaded."));
    // Audiobookshelf adds uploads a few seconds later (its scanner): reload until they are in
    const titles = up.jobs.filter((j, i) => up.done.has(i)).map((j) => j.title.trim());
    for (let k = 0; k < 10 && titles.length; k++) {
      await new Promise((r) => setTimeout(r, app.mock ? 300 : 3000));
      await app.reload({ autotag: true });
      // match by folder: Audiobookshelf may take the title from the files' tags instead
      if (titles.every((x) => app.visibleBooks(true).some((b) => b.path.split("/").pop() === x || b.title === x))) break;
    }
  }

  // ── merge into m4b ──
  function mergePanel() {
    const admin = s().user?.isAdmin;
    const list = mergeCandidates(app.visibleBooks(true));
    const busy = (id) => merge.running === id || merge.queue.includes(id);
    return panel("merge", t("Merge Into One M4B"),
      note(t("Books made of many files (one mp3 per chapter or CD track) become a single m4b with chapters. Audiobookshelf does the work on the NAS, one book at a time; the original files stay in its cache folder until the cache is purged.")),
      !admin ? h("p", { class: "m-notice", "data-level": "warn", text: t("Merging needs an admin user.") }) : null,
      list.length ? h("div", { class: "ab-checklist", role: "group", "aria-label": t("Books to merge") }, list.slice(0, 60).map((b) => {
        const on = merge.picked.has(b.id);
        return h("button", { type: "button", class: "m-checkrow ab-checkrow", role: "checkbox", "aria-checked": String(on || busy(b.id)), disabled: busy(b.id) || !admin || null,
          onclick: () => { if (on) merge.picked.delete(b.id); else merge.picked.add(b.id); render(); } },
          h("span", { class: "m-check" }, icon("check", { cls: "" })),
          h("span", { class: "ab-checktext" }, h("b", { text: b.title }), h("span", { text: `${b.author} · ${tn(b.numAudioFiles, "{n} file", "{n} files")} · ${fmtDur(b.duration)}` })),
          merge.running === b.id ? h("span", { class: "m-tag", "data-accent": "", text: t("Merging…") }) : merge.queue.includes(b.id) ? h("span", { class: "m-tag", text: t("Waiting") }) : null);
      })) : h("p", { class: "ab-muted", text: t("Every audiobook is already a single file.") }),
      list.length && admin ? h("div", { class: "ab-actions" },
        h("button", { type: "button", class: "ab-link", onclick: () => { list.forEach((b) => merge.picked.add(b.id)); render(); }, text: t("Select All") }),
        h("button", { type: "button", class: "m-btn", disabled: !merge.picked.size || null, onclick: () => { merge.queue.push(...[...merge.picked].filter((id) => !busy(id))); merge.picked.clear(); runMerge(); render(); } },
          icon("merge"), merge.picked.size ? tn(merge.picked.size, "Merge {n} Book", "Merge {n} Books") : t("Merge Selected"))) : null);
  }
  async function runMerge() {
    if (merge.running) return;
    while (merge.queue.length) {
      const id = merge.queue.shift();
      merge.running = id; render();
      try {
        await app.client.mergeM4b(id);
        // the task disappears from /api/tasks when it is done
        for (let i = 0; i < 2400; i++) {
          await new Promise((r) => setTimeout(r, app.mock ? 700 : 4000));
          if (!(await app.client.tasks()).some((x) => x.action === "encode-m4b" && x.itemId === id)) break;
        }
        // then Audiobookshelf rescans the folder; wait until the item shows one file
        let fresh = await app.client.item(id);
        for (let k = 0; k < 8 && fresh.numAudioFiles > 1; k++) {
          await new Promise((r) => setTimeout(r, app.mock ? 300 : 3000));
          fresh = await app.client.item(id);
        }
        app.updateBook(fresh);
        if (fresh.numAudioFiles > 1) toast(t("Merging {title} did not finish. See Audiobookshelf › Settings › Logs.", { title: fresh.title }), { error: true });
      } catch (err) { toast(t("Merging failed: {msg}", { msg: err.message || String(err) }), { error: true }); }
    }
    merge.running = null; render();
    toast(t("Merging finished."));
  }

  // ── categorize ──
  function categorizePanel() {
    const can = app.canEdit();
    const books = app.visibleBooks(true);
    const plan = planTagging(books, app.rules(), { onlyUntagged: cat.onlyUntagged })
      .map((p) => ({ ...p, add: p.add.filter((tag) => !(cat.dropped.get(p.id) || new Set()).has(tag)) })).filter((p) => p.add.length);
    const rulesBox = h("textarea", { class: "m-textarea ab-rules", rows: "4", spellcheck: "false", "aria-label": t("Own Rules"), placeholder: "Kinder: Gute-Nacht, Einschlaf\nPodcast-Krimi: True Crime" });
    rulesBox.value = S.get("rules") || "";
    const err = h("p", { class: "ab-errtext", hidden: true });
    return panel("tag", t("Categorize"),
      note(t("Suggests tags from genre, folder, title, series, publisher and description. Tags are written into Audiobookshelf, so the iOS app and filters there see them too.")),
      switchRow(t("Tag New Audiobooks Automatically"), S.get("autotag") === "1", (on) => { S.set("autotag", on ? "1" : ""); if (on) S.set("autotag-since", String(Date.now())); }),
      switchRow(t("Only Books Without Tags"), cat.onlyUntagged, (on) => { cat.onlyUntagged = on; render(); }),
      plan.length ? h("div", { class: "ab-plan" }, plan.slice(0, 80).map((p) => h("div", { class: "ab-planrow" },
        h("span", { class: "ab-plantitle", text: p.title, title: p.why.join(", ") }),
        h("span", { class: "ab-taglist" }, p.add.map((tag) => h("button", { type: "button", class: "m-chip", "data-removable": "", "aria-label": t("Do not add {tag}", { tag }),
          onclick: () => { const d = cat.dropped.get(p.id) || new Set(); d.add(tag); cat.dropped.set(p.id, d); render(); } }, tag)))))) : h("p", { class: "ab-muted", text: t("No new suggestions.") }),
      plan.length > 80 ? note(t("And {n} more.", { n: num(plan.length - 80) })) : null,
      h("div", { class: "ab-actions" },
        h("button", { type: "button", class: "m-btn", disabled: !can || !plan.length || cat.running || null, onclick: async () => {
          cat.running = true; render();
          const n = await app.applyTags(plan);
          cat.running = false; cat.dropped.clear(); render();
          toast(tn(n, "Tagged {n} audiobook.", "Tagged {n} audiobooks."));
        } }, icon("sparkle"), cat.running ? t("Saving…") : tn(plan.length, "Apply to {n} Audiobook", "Apply to {n} Audiobooks")),
        h("button", { type: "button", class: "m-btn", "data-variant": "ghost", disabled: !can || cat.running || null, title: t("Fetches genres, description and series from Audible (Germany) for books without a description."), onclick: () => runMatch(books) },
          icon("refresh"), t("Fetch Metadata"))),
      !can ? note(t("Changing tags needs the update permission in Audiobookshelf.")) : null,
      h("details", { class: "ab-rulesbox" },
        h("summary", { text: t("Own Rules") }),
        note(t("One line per tag: Tag: keyword, keyword. Adds to the built-in rules. Stored in this browser.")),
        rulesBox, err,
        h("div", { class: "ab-actions" }, h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => {
          const r = parseRules(rulesBox.value);
          err.hidden = !r.errors.length;
          err.textContent = r.errors.length ? t("Lines {lines} are not “Tag: keyword, keyword”.", { lines: r.errors.join(", ") }) : "";
          if (!r.errors.length) { S.set("rules", rulesBox.value.trim()); toast(t("Rules saved.")); render(); }
        } }, t("Save Rules")))));
  }
  async function runMatch(books) {
    const todo = books.filter((b) => !b.description).slice(0, 50);
    if (!todo.length) { toast(t("Every audiobook already has a description.")); return; }
    cat.running = true; render();
    let updated = 0;
    for (const b of todo) {
      try { const r = await app.client.match(b.id, "audible.de"); if (r.book) { app.updateBook(r.book); updated++; } } catch { /* next */ }
    }
    cat.running = false; render();
    toast(t("Metadata updated for {n} of {total}.", { n: num(updated), total: num(todo.length) }));
  }

  // ── other sources ──
  function sourcesPanel() {
    return panel("info", t("Audible, Spotify and Apple Books"),
      h("dl", { class: "ab-sources" },
        h("dt", { text: "Audible" }),
        h("dd", { text: t("Audible files are copy-protected (aax, aaxc). Removing the protection is not allowed in Germany (§ 95a UrhG), so Mace does not do it. Audible stays the shop and app; here it is the metadata source for covers, descriptions, genres and series (Fetch Metadata).") }),
        h("dt", { text: "Spotify" }),
        h("dd", { text: t("Spotify audiobooks only stream inside the Spotify app. There is no download or export, so they cannot be imported.") }),
        h("dt", { text: "Apple Books" }),
        h("dd", { text: t("Audiobooks bought in Apple Books are usually copy-protected. m4b files without protection (own CDs, DRM-free shops, free classics) work like any other file.") })));
  }

  const s = () => store.get();
  const unsub = store.subscribe((changed) => { if (["books", "conn", "user", "libraryId"].some((k) => changed.has(k)) && !up.running) render(); });
  render();
  return { destroy: unsub };
}

/** Files from a drop, including whole folders (webkitGetAsEntry), with their relative paths. */
async function droppedFiles(dt) {
  const entries = [...(dt.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dt.files];
  const out = [];
  const walk = async (entry, prefix) => {
    if (entry.isFile) { const f = await new Promise((res, rej) => entry.file(res, rej)); f.relPath = prefix + f.name; out.push(f); return; }
    const reader = entry.createReader();
    let batch;
    do { batch = await new Promise((res, rej) => reader.readEntries(res, rej)); for (const e of batch) await walk(e, `${prefix}${entry.name}/`); } while (batch.length);
  };
  for (const e of entries) await walk(e, "");
  return out;
}
