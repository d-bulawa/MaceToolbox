// BAN import: read the PDF in the browser, check it for classification markings (quarantine), take only the table
// rows (personal data is never read into the result), show a preview to correct, and save only after the user
// confirmed "Contains no classified information". The PDF itself is never stored or uploaded.
import { h, icon, btn, clear } from "../../ui/dom.js";
import { selectEl } from "../../ui/forms.js";
import { live } from "../../model/kit.js";
import { parseBan, proposeImport, applyImport, BanError } from "../../model/ban.js";
import { detectMarkings } from "../../model/markings.js";
import { newId } from "../../model/ids.js";
import { pdfPages, PdfError } from "../../import/pdf-text.js";
import { t, tn } from "../../i18n.js";

const STATUS = { new: "New", same: "Already There", changed: "Quantity Changed", similar: "Matches Your Item" };
const ACTIONS = { new: [["add", "Add"], ["skip", "Skip"]], same: [["skip", "Skip"], ["update", "Update"]], changed: [["update", "Update Quantity"], ["skip", "Skip"]], similar: [["link", "Link to Your Item"], ["add", "Add as New"], ["skip", "Skip"]] };

export function mountImport(app, root) {
  // everything read from the file lives only here, in memory, and is gone when the page is left
  let S = { step: "pick" };
  const set = (patch) => { S = { ...S, ...patch }; draw(); };
  let pages = null;

  async function read(file) {
    if (!file) return;
    if (file.type && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return set({ step: "error", error: t("This is not a PDF.") });
    set({ step: "reading", fileName: file.name });
    try {
      pages = await pdfPages(await file.arrayBuffer());
      if (!pages.some((p) => p.items.length)) return set({ step: "error", error: t("The PDF has no text (a scan without text). Text recognition is not built in yet.") });
      const m = detectMarkings(pages.map((p) => p.text));
      if (m.hits.length) return set({ step: "quarantine", hits: m.hits });
      parse();
    } catch (err) {
      pages = null;
      set({ step: "error", error: err instanceof PdfError ? t(err.message) : t("The PDF could not be read.") });
    }
  }
  function parse() {
    try {
      const { rows, skipped, label } = parseBan(pages);
      pages = null; // the text with the personal data is dropped right here
      set({ step: "preview", proposal: proposeImport(live(app.kit.items), rows), skipped, label, confirmed: false });
    } catch (err) {
      pages = null;
      set({ step: "error", error: err instanceof BanError ? (err.code === "unknown-layout"
        ? t("The layout of this BAN is not known yet: no table with the columns Bezeichnung and Anzahl was found. Nothing was imported. Send a redacted sample so the import can learn it.")
        : t("The table of the BAN has no readable rows. Nothing was imported.")) : t("The PDF could not be read.") });
    }
  }
  async function save() {
    if (!S.confirmed) return app.toast(t("Confirm that the document contains no classified information."), { error: true });
    const list = applyImport(S.proposal, { makeId: () => newId("i"), hints: app.defaults.categoryHints || {}, label: S.label });
    if (!list.length) { app.toast(t("Nothing to import.")); return set({ step: "pick" }); }
    await app.act(async () => {
      await app.repo.change((k) => { for (const it of list) k.items[it.id] = it; return k; }, `BAN import: ${list.length} items`);
      set({ step: "done", saved: list.length });
    });
  }

  function draw() {
    const back = h("div", { class: "mi-back" }, btn(t("Equipment"), () => app.go("equipment"), { iconName: "left", variant: "ghost" }));
    const head = h("div", { class: "m-pagehead mi-pagehead" }, h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Import BAN")),
      h("span", { class: "mi-meta" }, t("Bekleidungs- und Ausrüstungsnachweis: the issued items become your inventory."))));
    clear(root, h("div", { class: "mi-page mi-import" }, back, head, body()));
  }

  function body() {
    if (S.step === "pick" || S.step === "reading") {
      const file = h("input", { type: "file", accept: "application/pdf,.pdf", hidden: true, "data-fk": "banfile", onchange: (e) => { const f = e.target.files[0]; e.target.value = ""; read(f); } });
      return h("section", { class: "mi-card mi-pane" },
        h("div", { class: "m-notice" }, h("div", {}, h("b", {}, t("Stays on this device. ")), t("The PDF is read in this browser only. It is not uploaded and not stored. Only the item rows are taken; name, rank, personnel number, address and unit are ignored."))),
        h("div", { class: "m-notice", "data-level": "warn" }, h("div", {}, h("b", {}, t("No classified documents. ")), t("Documents with classification markings (VS-NfD, VS-Vertraulich, CUI, FOUO, SECRET, distribution statements other than A …) are held back. This check is a hint, not legal advice."))),
        h("div", { class: "mi-dropbox" },
          S.step === "reading" ? h("p", { role: "status" }, h("span", { class: "mi-spinner", "aria-hidden": "true" }), " ", t("Reading {name}…", { name: S.fileName })) :
            btn(t("Choose BAN (PDF)"), () => file.click(), { iconName: "import", cls: "mi-big" }), file));
    }
    if (S.step === "quarantine") {
      return h("section", { class: "mi-card mi-pane" },
        h("div", { class: "m-notice", "data-level": "error", role: "alert" }, h("div", {}, h("b", {}, t("Held back: classification markings found. ")), t("The document was not stored. If it is classified, do not import it."))),
        h("ul", { class: "mi-list" }, S.hits.map((x) => h("li", { class: "mi-li" }, h("span", { class: "mi-litext" }, h("b", {}, x.label), h("span", { class: "mi-meta" }, t("Page {n}", { n: x.page }), ": … ", x.snippet, " …"))))),
        h("p", { class: "m-hint" }, t("A form or a template may carry such a marking without being classified itself. Only continue if you are sure.")),
        h("div", { class: "mi-endrow" },
          btn(t("It Is Not Classified, Continue"), () => parse(), { variant: "ghost" }),
          btn(t("Discard"), () => { pages = null; set({ step: "pick" }); })));
    }
    if (S.step === "error") {
      return h("section", { class: "mi-card mi-pane" }, h("div", { class: "m-notice", "data-level": "error", role: "alert" }, h("div", {}, S.error)),
        h("div", { class: "mi-endrow" }, btn(t("Try Another File"), () => set({ step: "pick" }))));
    }
    if (S.step === "done") {
      return h("section", { class: "mi-card mi-pane" }, h("div", { class: "m-notice", "data-level": "ok", role: "status" }, h("div", {}, tn(S.saved, "{n} item saved.", "{n} items saved."))),
        h("div", { class: "mi-endrow" }, btn(t("Import Another"), () => set({ step: "pick" }), { variant: "ghost" }), btn(t("To the Equipment"), () => app.go("equipment"))));
    }
    // preview
    const P = S.proposal;
    const count = (st) => P.filter((p) => p.status === st).length;
    const todo = P.filter((p) => p.action !== "skip").length;
    const confirm = h("input", { type: "checkbox", class: "mi-checkbox", id: "mi-noclass", "data-fk": "noclass", checked: S.confirmed || null, onchange: (e) => { S.confirmed = e.target.checked; saveBtn.disabled = !S.confirmed || !todo; } });
    const saveBtn = btn(tn(todo, "Save {n} Item", "Save {n} Items"), save, { iconName: "check", disabled: !S.confirmed || !todo });
    return h("section", { class: "mi-card mi-pane" },
      h("p", { class: "mi-meta" }, tn(P.length, "{n} row read", "{n} rows read"), " · ", tn(count("new"), "{n} new", "{n} new"), " · ", tn(count("same"), "{n} already there", "{n} already there"),
        count("changed") ? ` · ${tn(count("changed"), "{n} with another quantity", "{n} with another quantity")}` : "", count("similar") ? ` · ${tn(count("similar"), "{n} like your own items", "{n} like your own items")}` : ""),
      P.some((p) => p.unsure) ? h("div", { class: "m-notice", "data-level": "warn" }, h("div", {}, tn(P.filter((p) => p.unsure).length, "The quantity of {n} row could not be read (scanned BAN). It is set to 1: please check it.", "The quantity of {n} rows could not be read (scanned BAN). They are set to 1: please check them."))) : null,
      S.skipped ? h("p", { class: "m-hint" }, tn(S.skipped, "{n} line in the table area was not an item row and was left out.", "{n} lines in the table area were not item rows and were left out.")) : null,
      h("div", { class: "mi-itable mi-ptable", role: "table", "aria-label": t("Preview") },
        h("div", { class: "mi-prow mi-ihead", role: "row" }, ["Name", "Quantity", "Status", "Action"].map((c) => h("span", { role: "columnheader" }, t(c)))),
        P.map((p, i) => h("div", { class: "mi-prow", role: "row", "data-skip": p.action === "skip" ? "" : null },
          h("span", { role: "cell" }, h("input", { class: "m-input", value: p.name, "aria-label": t("Name"), "data-fk": `pn-${i}`, oninput: (e) => { p.name = e.target.value; } }),
            p.nsn || p.size ? h("span", { class: "mi-meta" }, [p.nsn ? `${S.label || "VersNr"} ${p.nsn}` : "", p.size ? `${t("Size")} ${p.size}` : ""].filter(Boolean).join(" · ")) : null),
          h("span", { role: "cell" }, h("input", { class: "m-input mi-qtyin", type: "number", min: 1, value: p.qty, "aria-label": t("Quantity"), oninput: (e) => { p.qty = Math.max(1, Math.round(Number(e.target.value) || 1)); } }),
            p.status === "changed" ? h("span", { class: "mi-meta" }, t("was {n}", { n: p.existing.qty })) : null,
            p.unsure ? h("span", { class: "mi-meta mi-unsure" }, t("Not readable, please check")) : null),
          h("span", { role: "cell" }, h("span", { class: "m-tag", "data-accent": p.status === "new" ? "" : null }, t(STATUS[p.status]))),
          h("span", { role: "cell" }, selectEl(ACTIONS[p.status].map(([v, l]) => [v, t(l)]), p.action, { "aria-label": t("Action"), onchange: (e) => { p.action = e.target.value; draw(); } }))))),
      h("label", { class: "mi-confirm", for: "mi-noclass" }, confirm, h("span", {}, h("b", {}, t("Contains no classified information")), h("span", { class: "m-hint" }, t("Required. I checked that this BAN carries no classification marking.")))),
      h("div", { class: "mi-endrow" }, btn(t("Cancel"), () => set({ step: "pick" }), { variant: "ghost" }), saveBtn));
  }

  draw();
  return { destroy() { S = { step: "pick" }; pages = null; } };
}
