// Add documents: several files at once (PDF, text, Markdown), read in this browser with progress and Cancel.
// Every file is checked for classification markings (model/markings.js): a hit holds the file back (quarantine)
// until the user releases it explicitly; scans without text are reported. Nothing is stored before the
// mandatory confirmation "Contains no classified information". Then the file and its text go to the server,
// the text also into the device cache, and the document into the index at once.
import { h, icon, btn, clear } from "../../ui/dom.js";
import { live } from "../../model/kit.js";
import { detectMarkings } from "../../model/markings.js";
import { newId } from "../../model/ids.js";
import { pdfPages, PdfError } from "../../import/pdf-text.js";
import { textPages, guessLang, sections } from "../../search/text.js";
import { t, tn } from "../../i18n.js";
import { kb } from "./kb.js";
import { tagsPicker, categoryPicker } from "./search.js";

const ACCEPT = "application/pdf,.pdf,text/plain,.txt,text/markdown,.md,.markdown";
const kindOf = (f) => (/\.pdf$/i.test(f.name) || f.type === "application/pdf" ? "pdf" : /\.(md|markdown)$/i.test(f.name) ? "md" : /\.txt$/i.test(f.name) || f.type === "text/plain" ? "text" : "");
const titleOf = (name) => name.replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").trim();

export function mountUpload(app, root) {
  // everything read lives only here until it is saved, and is gone when the page is left
  let S = { step: "pick", files: [], confirmed: false, tags: [], category: "" };
  let abort = null;
  const set = (patch) => { if (!S) return; S = { ...S, ...patch }; draw(); };

  async function read(list) {
    const files = [...list];
    if (!files.length) return;
    abort = new AbortController();
    const signal = abort.signal;
    const docs = live(app.kit.docs || {});
    const out = files.map((f) => ({ file: f, name: f.name, kind: kindOf(f), title: titleOf(f.name), status: "waiting", keep: true }));
    set({ step: "reading", files: out, current: 0, page: 0, pages: 0 });
    for (let i = 0; i < out.length; i++) {
      const x = out[i];
      if (signal.aborted) { x.status = "cancelled"; continue; }
      set({ current: i, page: 0, pages: 0 });
      try {
        if (!x.kind) throw new PdfError("type", "Only PDF, text and Markdown files can be added.");
        let pages;
        if (x.kind === "pdf") pages = (await pdfPages(await x.file.arrayBuffer(), { signal, onPage: (n, total) => { S.page = n; S.pages = total; drawProgress(); } })).map((p) => p.text);
        else pages = textPages(await x.file.text());
        const empty = pages.filter((p) => String(p).replace(/\s+/g, "").length < 20).length;
        if (!pages.length || empty === pages.length) throw new PdfError("no-text", "The file has no text (a scan without text). Text recognition is not built in yet.");
        Object.assign(x, { pages, empty, lang: guessLang(pages.join(" ").slice(0, 30000)), marks: detectMarkings(pages).hits });
        const dup = docs.find((d) => d.name === x.name && d.size === x.file.size);
        if (x.marks.length) { x.status = "quarantine"; x.keep = false; x.release = false; }
        else if (dup) { x.status = "duplicate"; x.keep = false; }
        else x.status = "ready";
      } catch (err) {
        x.status = err?.code === "cancelled" ? "cancelled" : "error";
        x.error = err instanceof PdfError ? t(err.message) : t("The file could not be read.");
      }
    }
    abort = null;
    set({ step: "review", files: out });
  }

  async function save() {
    if (!S.confirmed) return app.toast(t("Confirm that the documents contain no classified information."), { error: true });
    const list = S.files.filter((x) => x.keep && x.pages && (x.status !== "quarantine" || x.release));
    if (!list.length) return app.toast(t("Nothing to add."));
    const { tags, category } = S;
    set({ step: "saving", done: 0, total: list.length });
    const base = kb(app);
    let saved = 0;
    for (const x of list) {
      const ok = await app.act(async () => {
        const file = await app.transport.upload(x.file, x.name);
        const text = { v: 1, pages: x.pages };
        const tf = await app.transport.upload(new Blob([JSON.stringify(text)], { type: "text/plain" }), `${x.name}.text.json`);
        const doc = {
          id: newId("d"), title: x.title.trim() || titleOf(x.name), kind: x.kind, name: x.name, size: x.file.size, fileId: file.id, textId: tf.id,
          pages: x.pages.length, sections: sections(x.pages).length, emptyPages: x.empty, lang: x.lang, category, tags, noClassified: true,
          markings: x.status === "quarantine" ? x.marks.map((m) => m.code) : [], addedAt: Date.now(),
        };
        await app.texts.put(tf.id, text).catch(() => {});
        await app.repo.change((k) => { k.docs = { ...(k.docs || {}), [doc.id]: doc }; return k; }, `Document added: ${doc.title}`);
        base.addNow(doc, x.pages);
        return true;
      });
      if (ok) saved++;
      if (!S) return; // left the page: the rest is not saved
      S.done++; draw();
    }
    set({ step: "done", saved, files: [] });
  }

  function drawProgress() {
    if (!S) return;
    const el = root.querySelector(".mi-kprog");
    if (el) el.replaceWith(progress());
  }
  const progress = () => {
    const x = S.files[S.current];
    return h("p", { class: "mi-kprog", role: "status" }, h("span", { class: "mi-spinner", "aria-hidden": "true" }), " ",
      t("File {i} of {n}: {name}", { i: S.current + 1, n: S.files.length, name: x?.name || "" }), S.pages ? ` · ${t("page {p} of {total}", { p: S.page, total: S.pages })}` : "");
  };

  function draw() {
    if (!S) return;
    const back = h("div", { class: "mi-back" }, btn(t("Knowledge"), () => app.go("knowledge"), { iconName: "left", variant: "ghost" }));
    const head = h("div", { class: "m-pagehead mi-pagehead" }, h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Add Documents")),
      h("span", { class: "mi-meta" }, t("PDF, text or Markdown. The text is read in this browser and made searchable."))));
    clear(root, h("div", { class: "mi-page mi-import mi-kupload" }, back, head, body()));
  }

  function body() {
    if (S.step === "pick") {
      const input = h("input", { type: "file", accept: ACCEPT, multiple: true, hidden: true, "data-fk": "kfile", onchange: (e) => { const f = [...e.target.files]; e.target.value = ""; read(f); } });
      return h("section", { class: "mi-card mi-pane" },
        h("div", { class: "m-notice", "data-level": "warn" }, h("div", {}, h("b", {}, t("No classified documents. ")),
          t("Classified documents, also ones found freely on the internet, must not be stored. Every file is checked for markings (VS-NfD, VS-Vertraulich, CUI, FOUO, SECRET, distribution statements other than A …) and held back when one is found. This check is a hint, not legal advice."))),
        h("div", { class: "mi-dropbox" }, btn(t("Choose Files"), () => input.click(), { iconName: "upload", cls: "mi-big" }), input,
          h("p", { class: "m-hint" }, t("Several files at once are fine. Scans without a text layer cannot be searched yet."))));
    }
    if (S.step === "reading") {
      return h("section", { class: "mi-card mi-pane" }, progress(),
        h("div", { class: "mi-endrow" }, btn(t("Cancel"), () => abort?.abort(), { variant: "ghost" })));
    }
    if (S.step === "saving") {
      return h("section", { class: "mi-card mi-pane" }, h("p", { role: "status" }, h("span", { class: "mi-spinner", "aria-hidden": "true" }), " ", t("Saving {done} of {total}…", { done: S.done, total: S.total })));
    }
    if (S.step === "done") {
      return h("section", { class: "mi-card mi-pane" }, h("div", { class: "m-notice", "data-level": "ok", role: "status" }, h("div", {}, tn(S.saved, "{n} document added.", "{n} documents added."))),
        h("div", { class: "mi-endrow" }, btn(t("Add More"), () => set({ step: "pick" }), { variant: "ghost" }), btn(t("To the Search"), () => app.go("knowledge"))));
    }
    // review
    const keepable = S.files.filter((x) => x.keep && (x.status !== "quarantine" || x.release)).length;
    const saveBtn = btn(tn(keepable, "Add {n} Document", "Add {n} Documents"), save, { iconName: "check", disabled: !S.confirmed || !keepable });
    const confirm = h("input", { type: "checkbox", class: "mi-checkbox", id: "mi-knoclass", "data-fk": "knoclass", checked: S.confirmed || null,
      onchange: (e) => { S.confirmed = e.target.checked; saveBtn.disabled = !S.confirmed || !keepable; } });
    return h("section", { class: "mi-card mi-pane" },
      h("ul", { class: "mi-kfiles" }, S.files.map((x, i) => fileRow(x, i))),
      h("div", { class: "mi-field", role: "group", "aria-label": t("Category for these documents") }, h("span", { class: "m-label" }, t("Category for these documents")),
        categoryPicker(app, S.category, (v) => { S.category = v[0] || ""; })),
      h("div", { class: "mi-field", role: "group", "aria-label": t("Tags for these documents") }, h("span", { class: "m-label" }, t("Tags for these documents")),
        tagsPicker(app, S.tags, (v) => { S.tags = v; })),
      h("label", { class: "mi-confirm", for: "mi-knoclass" }, confirm, h("span", {}, h("b", {}, t("Contains no classified information")),
        h("span", { class: "m-hint" }, t("Required. I checked that these documents carry no classification marking and are not classified.")))),
      h("div", { class: "mi-endrow" }, btn(t("Cancel"), () => set({ step: "pick", files: [] }), { variant: "ghost" }), saveBtn));
  }

  function fileRow(x, i) {
    const tag = { ready: ["Ready", "accent"], duplicate: ["Already in the Library", ""], quarantine: ["Held Back", "warn"], error: ["Not Readable", "warn"], cancelled: ["Cancelled", ""] }[x.status] || ["", ""];
    const row = h("li", { class: "mi-kfile", "data-status": x.status },
      h("div", { class: "mi-kfilehead" }, icon(x.kind === "pdf" ? "file" : "book", { cls: "mi-docico" }),
        x.pages ? h("input", { class: "m-input", value: x.title, "aria-label": t("Title"), "data-fk": `kt-${i}`, oninput: (e) => { x.title = e.target.value; } }) : h("b", {}, x.name),
        h("span", { class: `m-tag${tag[1] === "warn" ? " mi-warn" : ""}`, "data-accent": tag[1] === "accent" ? "" : null }, t(tag[0]))),
      x.pages ? h("span", { class: "mi-meta" }, [x.name, tn(x.pages.length, "{n} page", "{n} pages"), x.lang ? t(x.lang === "de" ? "German" : "English") : ""].filter(Boolean).join(" · ")) : null,
      x.empty ? h("span", { class: "mi-meta mi-unsure" }, tn(x.empty, "{n} page without text (scan), not searchable", "{n} pages without text (scan), not searchable")) : null,
      x.error ? h("span", { class: "mi-meta mi-unsure" }, x.error) : null);
    if (x.status === "quarantine") {
      row.append(
        h("div", { class: "m-notice", "data-level": "error", role: "alert" }, h("div", {}, h("b", {}, t("Held back: classification markings found. ")), t("If the document is classified, do not add it."))),
        h("ul", { class: "mi-list" }, x.marks.filter((m, j, all) => all.findIndex((o) => o.label === m.label && o.page === m.page) === j).map((m) => h("li", { class: "mi-li" }, h("span", { class: "mi-litext" }, h("b", {}, m.label), h("span", { class: "mi-meta" }, t("Page {n}", { n: m.page }), ": … ", m.snippet, " …"))))),
        h("label", { class: "mi-confirm" }, h("input", { type: "checkbox", class: "mi-checkbox", "data-fk": `krel-${i}`, checked: x.release || null, onchange: (e) => { x.release = e.target.checked; x.keep = x.release; draw(); } }),
          h("span", {}, h("b", {}, t("It is not classified, add it anyway")), h("span", { class: "m-hint" }, t("For example a public document that only quotes a marking. Only tick this if you are sure.")))));
    } else if (x.status === "duplicate") {
      row.append(h("label", { class: "mi-inline" }, h("input", { type: "checkbox", class: "mi-checkbox", "data-fk": `kdup-${i}`, checked: x.keep || null, onchange: (e) => { x.keep = e.target.checked; draw(); } }), " ", t("Add again anyway")));
    }
    return row;
  }

  draw();
  return { destroy() { abort?.abort(); S = null; } };
}
