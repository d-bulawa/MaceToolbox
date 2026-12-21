// Shared by every searchable tool: the header search, built like the dashboard's (Mace Design standard).
//
// A round search button in the header actions (left of the avatar) that expands in place into a
// pill with the input; on phones the open pill covers the header row. Typing filters the current
// view live (onQuery) and, when the tool has a preview (results), shows the top hits in a popover
// below: groups in the order the tool returns them, so the current sub-page comes first. Arrow
// keys move through the hits, Enter opens the active one, Escape clears, then closes. On blur the
// search folds back to the round button; a filter that stays active marks it with an accent dot
// (data-filled) and reopens with the query on the next click.
//
// const s = headerSearch({
//   label: "Search Games", placeholder,       accessible name and placeholder (translated by the tool)
//   onQuery(q),                               live filter of the current view (debounced, optional)
//   results(q) → [{ label, items: [{ title, sub, icon: Node, onSelect() }] }],   preview (optional)
//   emptyText,                                shown when results() finds nothing
//   max: 8,                                   hits shown in all
// });
// header.append(s.el); s.setValue(q); s.setPlaceholder(text); s.setLabel(text); s.open(); s.close();
// s.bind({ … }) / s.bind(null): a page of the tool takes the search over (own filter, own preview).

const ICON = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
function svg(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "m-ico");
  s.innerHTML = ICON[name];
  return s;
}
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}

let seq = 0;
const PHONE = "(max-width: 760px)";

export function headerSearch(opts = {}) {
  // the handlers live in cfg so a page can take the search over (bind) and give it back
  const cfg = { label: "Search", placeholder: "", onQuery: null, results: null, emptyText: "", max: 8, clearLabel: "Clear Search", ...opts };
  const { label, placeholder, clearLabel } = cfg;
  const results = (q) => cfg.results?.(q);
  const id = `m-hsearch-${++seq}`;
  const btn = el("button", { type: "button", class: "m-hsearch-btn", "aria-label": label, title: label, "aria-expanded": "false", "aria-controls": `${id}-input` }, svg("search"));
  const input = el("input", { id: `${id}-input`, class: "m-hsearch-input", type: "search", autocomplete: "off", spellcheck: "false", tabindex: "-1",
    placeholder: placeholder || label, "aria-label": label, role: "combobox", "aria-expanded": "false",
    "aria-controls": `${id}-pop`, "aria-autocomplete": "list", enterkeyhint: "search" });
  const clearBtn = el("button", { type: "button", class: "m-hsearch-clear", "aria-label": clearLabel, title: clearLabel, hidden: true, tabindex: "-1" }, svg("x"));
  const box = el("div", { class: "m-hsearch-box" }, btn, input, clearBtn);
  const pop = el("div", { id: `${id}-pop`, class: "m-popover m-hsearch-pop", role: "listbox", "aria-label": label, hidden: true });
  const root = el("div", { class: "m-hsearch" }, box, pop);

  let isOpen = false, rows = [], active = -1, timer = null, last = "";

  function place() {
    if (!isOpen) return;
    if (window.matchMedia(PHONE).matches) {
      const r = root.getBoundingClientRect();
      box.style.top = `${Math.round(r.top + r.height / 2)}px`;
      root.dataset.phone = "";
    } else { box.style.top = ""; delete root.dataset.phone; }
    if (!pop.hidden) {
      const b = box.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = Math.min(Math.max(b.width, 340), vw - 24);
      pop.style.width = `${w}px`;
      pop.style.left = `${Math.max(12, Math.min(b.right - w, vw - w - 12))}px`;
      pop.style.top = `${b.bottom + 8}px`;
    }
  }
  function openSearch(focus = true) {
    if (!isOpen) {
      isOpen = true;
      root.dataset.open = "";
      root.removeAttribute("data-filled");
      document.documentElement.classList.add("m-searching");
      btn.setAttribute("aria-expanded", "true");
      input.tabIndex = 0;
      place();
    }
    if (focus) input.focus({ preventScroll: true });
    render();
  }
  function closeSearch({ clear = true, focusBtn = false } = {}) {
    if (clear && input.value) { input.value = ""; emit(true); }
    hidePop();
    // a filter that stays active folds back to the button, which then carries an accent dot
    root.toggleAttribute("data-filled", !!input.value);
    isOpen = false;
    delete root.dataset.open;
    delete root.dataset.phone;
    box.style.top = "";
    document.documentElement.classList.remove("m-searching");
    btn.setAttribute("aria-expanded", "false");
    input.tabIndex = -1;
    if (focusBtn) btn.focus({ preventScroll: true });
  }
  function hidePop() { pop.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
  function emit(now = false) {
    const q = input.value.trim();
    clearBtn.hidden = !input.value;
    clearTimeout(timer);
    if (q === last) return;
    const run = () => { last = q; cfg.onQuery?.(q); };
    if (now) run(); else timer = setTimeout(run, 120);
  }
  function render() {
    if (!cfg.results) { hidePop(); return; }
    const q = input.value.trim();
    if (!q || document.activeElement !== input) { hidePop(); return; }
    const groups = (results(q) || []).filter((g) => g?.items?.length);
    pop.replaceChildren();
    rows = [];
    let left = cfg.max;
    for (const g of groups) {
      if (left <= 0) break;
      const items = g.items.slice(0, left);
      left -= items.length;
      if (g.label) pop.append(el("div", { class: "m-hsearch-group", role: "presentation", text: g.label }));
      for (const it of items) {
        const i = rows.length;
        const row = el("div", { class: "m-item m-hsearch-hit", role: "option", id: `${id}-o${i}`, "aria-selected": "false",
          onmousedown: (e) => e.preventDefault(), onclick: () => pick(i) },
        it.icon ? el("span", { class: "m-hsearch-ico", "aria-hidden": "true" }, it.icon) : null,
        el("span", { class: "m-hsearch-text" }, el("span", { class: "m-hsearch-name", text: it.title }), it.sub ? el("span", { class: "m-hsearch-sub", text: it.sub }) : null));
        rows.push({ row, it });
        pop.append(row);
      }
    }
    if (!rows.length) {
      if (!cfg.emptyText) { hidePop(); return; }
      pop.append(el("div", { class: "m-hsearch-empty", text: cfg.emptyText }));
    }
    pop.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setActive(rows.length ? 0 : -1);
    place();
  }
  function setActive(i) {
    active = rows.length ? (i + rows.length) % rows.length : -1;
    rows.forEach(({ row }, k) => { row.toggleAttribute("data-active", k === active); row.setAttribute("aria-selected", String(k === active)); });
    if (active >= 0) { input.setAttribute("aria-activedescendant", rows[active].row.id); rows[active].row.scrollIntoView({ block: "nearest" }); }
  }
  function pick(i) {
    const r = rows[i];
    if (!r) return;
    hidePop();
    input.blur();
    r.it.onSelect?.();
  }

  btn.addEventListener("click", () => {
    if (!isOpen) openSearch();
    else if (!input.value.trim()) closeSearch({ focusBtn: true });
    else if (rows.length && !pop.hidden) pick(active);
    else input.focus();
  });
  input.addEventListener("input", () => { emit(); render(); });
  input.addEventListener("focus", () => render());
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && rows.length && !pop.hidden) { e.preventDefault(); setActive(active + 1); }
    else if (e.key === "ArrowUp" && rows.length && !pop.hidden) { e.preventDefault(); setActive(active - 1); }
    else if (e.key === "Enter") { e.preventDefault(); if (rows.length && !pop.hidden) pick(active); else { emit(true); input.blur(); } }
    else if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      if (!pop.hidden && input.value) hidePop();
      else if (input.value) { input.value = ""; emit(true); render(); }
      else closeSearch({ focusBtn: true });
    }
  });
  clearBtn.addEventListener("click", () => { input.value = ""; emit(true); hidePop(); input.focus(); });
  input.addEventListener("blur", () => setTimeout(() => {
    if (root.contains(document.activeElement)) return;
    hidePop();
    closeSearch({ clear: !input.value.trim() });
  }, 120));
  window.addEventListener("resize", place);
  window.addEventListener("scroll", () => { if (!pop.hidden) place(); }, { passive: true });

  return {
    el: root,
    input,
    open: () => openSearch(),
    close: () => closeSearch({ clear: true }),
    get value() { return input.value.trim(); },
    /** Show a query the tool restored (URL, stored view) without firing onQuery. */
    setValue(q) {
      q = q || "";
      if (input.value.trim() === q) return;
      input.value = q; last = q.trim(); clearBtn.hidden = !q;
      root.toggleAttribute("data-filled", !!q && !isOpen);
    },
    setPlaceholder(text) { input.placeholder = text; },
    /**
     * A page takes the search over: bind({ label, placeholder, value, onQuery, results, emptyText }),
     * bind(null) hides it again (call that when the page goes). For tools whose pages search differently.
     */
    bind(page) {
      if (!page) { this.hidden = true; cfg.onQuery = null; cfg.results = null; return; }
      Object.assign(cfg, { onQuery: null, results: null, emptyText: "", ...page });
      this.setLabel(page.label || cfg.label);
      input.placeholder = page.placeholder || page.label || cfg.label;
      root.hidden = false;
      if (document.activeElement !== input) last = (page.value || "").trim();
      // while typing the input is ahead of the page's filter: never overwrite it then
      if (document.activeElement !== input && input.value !== (page.value || "")) input.value = page.value || "";
      clearBtn.hidden = !input.value;
      root.toggleAttribute("data-filled", !!input.value && !isOpen);
    },
    setLabel(text) { btn.setAttribute("aria-label", text); btn.title = text; input.setAttribute("aria-label", text); pop.setAttribute("aria-label", text); },
    refresh: render,
    set hidden(v) { root.hidden = !!v; if (v) closeSearch({ clear: false }); },
    get hidden() { return root.hidden; },
  };
}
