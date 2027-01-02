// Section "Guides and Maps" of the game details: online search with the game's title as context, and the
// person's own links (add, edit, delete), stored in games-api.
import { h, icon, iconButton } from "./dom.js";
import { normalizeUrl, linkHost, linksOf, searchUrl } from "../model/links.js";
import { errorText } from "./profile.js";
import { t } from "../i18n.js";

/** → { el, cancel(target): closes the link form if target is in it, destroy() } */
export function guidesSection(app, g) {
  const words = h("input", { class: "m-input", type: "text", name: "q", enterkeyhint: "search", autocomplete: "off", maxlength: "200",
    placeholder: t("Search guides, maps, bosses …"), "aria-label": t("Search Online for {title}", { title: g.title }) });
  const search = h("form", { class: "gm-websearch", role: "search", onsubmit: (e) => {
    e.preventDefault();
    if (!words.value.trim()) return words.focus();
    window.open(searchUrl(g, words.value), "_blank", "noopener,noreferrer");
  } }, words, h("button", { type: "submit", class: "m-btn", title: t("Search Online") }, icon("search", { cls: "" }), h("span", { text: t("Search Online") })));

  const add = h("button", { type: "button", class: "m-btn gm-addlink", "data-variant": "ghost", onclick: () => openForm(null) }, icon("plus", { cls: "" }), t("Add Link"));
  const list = h("div", { class: "gm-links" });
  const formHost = h("div", { hidden: true });
  let form = null;

  function row(l) {
    const host = linkHost(l.url), name = l.label || host;
    return h("div", { class: "gm-link" },
      h("a", { class: "gm-linkopen", href: l.url, target: "_blank", rel: "noopener noreferrer", title: l.url },
        icon("external"), h("b", { text: name }), l.label ? h("span", { text: host }) : null),
      iconButton("pencil", t("Edit {name}", { name }), () => openForm(l), { cls: "gm-linkedit" }));
  }
  function paint() {
    const { links, linksFailed } = app.store.get();
    const own = linksOf(links, g);
    add.disabled = !links;
    list.replaceChildren(...(own.length ? own.map(row)
      : [h("p", { class: "gm-linknote", text: links ? t("No links yet. Add your favorite guide or an interactive map.")
        : linksFailed ? t("The links could not be loaded.") : t("Loading…") })]));
  }

  function closeForm() {
    form = null;
    formHost.replaceChildren();
    formHost.hidden = true;
    add.hidden = list.hidden = false;
    add.focus({ preventScroll: true });
  }
  function openForm(l) {
    const url = h("input", { class: "m-input", type: "text", inputmode: "url", autocapitalize: "off", autocomplete: "off", spellcheck: "false", maxlength: "2000", placeholder: "https://" });
    const label = h("input", { class: "m-input", type: "text", autocomplete: "off", maxlength: "100", placeholder: t("e.g. Interactive Map") });
    if (l) { url.value = l.url; label.value = l.label || ""; }
    const note = h("p", { class: "gm-linknote", role: "alert", hidden: true });
    const say = (text) => { note.textContent = text; note.hidden = false; };
    const button = (text, variant, onclick, cls = "") => h("button", { type: onclick ? "button" : "submit", class: `m-btn ${cls}`.trim(), ...(variant ? { "data-variant": variant } : {}), ...(onclick ? { onclick } : {}), text });
    const buttons = [l ? button(t("Delete"), "ghost", () => run(() => app.deleteLink(l.id), "The link could not be deleted: {msg}"), "gm-linkdel") : null,
      button(t("Cancel"), "ghost", closeForm), button(t("Save"))].filter(Boolean);
    async function run(fn, failed) {
      const mine = form;
      for (const b of buttons) b.disabled = true;
      try { await fn(); if (form === mine) closeForm(); }
      catch (e) { say(t(failed, { msg: errorText(e) })); for (const b of buttons) b.disabled = false; }
    }
    form = h("form", { class: "gm-linkform", "aria-label": t(l ? "Edit Link" : "Add Link"), onsubmit: (e) => {
      e.preventDefault();
      if (buttons[0].disabled) return;
      const address = normalizeUrl(url.value);
      if (!address) { say(t("Enter a complete web address, for example https://mapgenie.io.")); return url.focus(); }
      run(() => app.saveLink({ ...(l ? { id: l.id } : { game: g.title }), url: address, label: label.value.trim() }), "The link could not be saved: {msg}");
    } },
      h("label", { class: "m-field" }, h("span", { class: "m-label", text: t("Web Address") }), url),
      h("label", { class: "m-field" }, h("span", { class: "m-label", text: t("Name (optional)") }), label),
      note, h("div", { class: "gm-linkbtns" }, buttons));
    if (!l) form.querySelector(".gm-linkbtns").style.justifyContent = "flex-end";
    formHost.replaceChildren(form);
    formHost.hidden = false;
    add.hidden = list.hidden = true;
    url.focus();
  }

  paint();
  const off = app.store.subscribe((changed) => { if (changed.has("links") || changed.has("linksFailed")) paint(); });
  const el = h("section", { class: "gm-detailsec" },
    h("div", { class: "gm-guidehead" }, h("div", { class: "m-label gm-flabel", text: t("Guides and Maps") }), add),
    search, list, formHost);
  return { el, destroy: off, cancel: (target) => !!form && form.contains(target) && (closeForm(), true) };
}
