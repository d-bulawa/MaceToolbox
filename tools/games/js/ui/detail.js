// Detail dialog of one game: cover, platforms, favorite, KPIs (playtime, last played, release, score),
// guides and maps (own links, online search), the per-store rows of a merged game, genres, themes and the IGDB summary.

import { h, icon } from "./dom.js";
import { closePopover } from "./popover.js";
import { sheetDrag } from "../../../shared/sheet-drag.js";
import { cover, platformBadge, uskBadge, fmtHours, fmtDate, fmtRelease } from "./views.js";
import { guidesSection } from "./guides.js";
import { platformsOf, genresOf, themesOf, isFavorite } from "../model/library.js";
import { t, tg, num } from "../i18n.js";

let open = null;

export function closeDetail() {
  if (!open) return;
  const { root, last, onKey, guides } = open;
  open = null;
  guides.destroy();
  document.removeEventListener("keydown", onKey, true);
  root.remove();
  document.body.classList.remove("gm-modal");
  if (last && document.contains(last)) last.focus({ preventScroll: true });
}

export function openDetail(app, g) {
  closePopover({ restoreFocus: false });
  closeDetail();
  const last = document.activeElement;
  const plats = platformsOf(g);
  const fav = h("button", { type: "button", class: "m-chip gm-detailfav" });
  const paint = () => {
    const on = isFavorite(app.store.get().favs, g);
    fav.setAttribute("aria-pressed", String(on));
    fav.replaceChildren(icon("star", { cls: "gm-chipstar" }), t(on ? "Favorite" : "Add to Favorites"));
  };
  fav.addEventListener("click", () => { app.toggleFav(g); paint(); });
  paint();
  const tags = (list) => h("div", { class: "gm-tags" }, list.map((x) => h("span", { class: "gm-tag", text: tg(x) })));
  const kpi = (value, label) => h("div", { class: "m-kpi" }, h("b", { text: value }), h("span", { text: label }));
  const guides = guidesSection(app, g);
  const closeBtn = h("button", { type: "button", class: "m-circle gm-detailclose", "aria-label": t("Close"), title: t("Close"), onclick: closeDetail }, icon("close", { cls: "" }));
  const dialog = h("div", { class: "m-dialog gm-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "gm-detailtitle", tabindex: "-1" },
    closeBtn,
    h("div", { class: "gm-detailhead" },
      cover(g, { cls: "gm-detailcover" }),
      h("div", { class: "gm-detailinfo" },
        h("h2", { class: "m-dialog-title gm-detailtitle", id: "gm-detailtitle", text: g.title }),
        h("div", { class: "gm-badges gm-detailbadges" }, plats.map((p) => platformBadge(p)), uskBadge(g.age_rating)),
        fav)),
    h("div", { class: "m-kpis gm-detailkpis" },
      kpi(fmtHours(g.playtime_hours), t(plats.length > 1 ? "Total Playtime" : "Playtime")),
      kpi(fmtDate(g.last_played), t("Last Played")),
      kpi(fmtRelease(g), t("Released")),
      kpi(g.rating ? num(g.rating, 1) : "–", t("Score"))),
    guides.el,
    g.entries && g.entries.length > 1 ? h("section", { class: "gm-detailsec" }, h("div", { class: "m-label gm-flabel", text: t("Platforms") }),
      h("div", { class: "gm-plats" }, g.entries.map((e) => h("div", { class: "gm-plat" },
        platformBadge(e.platform), h("span", { class: "gm-plattitle", title: e.title, text: e.title }),
        h("span", { class: "gm-plathours", text: fmtHours(e.playtime_hours) }), h("span", { class: "gm-platlast", text: fmtDate(e.last_played) }))))) : null,
    genresOf(g).length ? h("section", { class: "gm-detailsec" }, h("div", { class: "m-label gm-flabel", text: t("Genres") }), tags(genresOf(g))) : null,
    themesOf(g).length ? h("section", { class: "gm-detailsec" }, h("div", { class: "m-label gm-flabel", text: t("Themes") }), tags(themesOf(g))) : null,
    g.summary ? h("section", { class: "gm-detailsec" }, h("div", { class: "m-label gm-flabel", text: t("Summary") }), h("p", { class: "gm-summary", text: g.summary })) : null);
  const root = h("div", { class: "gm-dialoghost" }, h("div", { class: "m-scrim gm-scrim", onclick: closeDetail }), dialog);
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); if (!guides.cancel(e.target)) closeDetail(); }
    else if (e.key === "Tab") {
      const items = [...dialog.querySelectorAll("button, a[href], input")].filter((el) => !el.disabled && el.offsetParent);
      if (!items.length) return;
      const first = items[0], end = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); }
      else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener("keydown", onKey, true);
  document.body.append(root);
  document.body.classList.add("gm-modal");
  open = { root, last, onKey, guides };
  sheetDrag({ sheet: dialog, backdrop: root.firstChild });   // no grip: only keeps the page behind still
  closeBtn.focus({ preventScroll: true });
}
