// Player UI: the mini player fixed at the bottom (always there once a book is loaded) and the full
// player (#/player: cover, chapter, scrubber over the chapter, skip, speed, sleep timer, chapter list).

import { h, icon, clear, cover, iconButton } from "./dom.js";
import { openPopover, closePopover, menuKeys } from "./popover.js";
import { chapterProgress, SPEEDS } from "../logic/playback.js";
import { SLEEP_MINUTES } from "../logic/sleep.js";
import { fmtClock } from "../logic/time.js";
import { SLEEP_LABEL } from "./labels.js";
import { t, num, fmtDur, locale } from "../i18n.js";

const rateText = (r) => `${r.toLocaleString(locale(), { maximumFractionDigits: 2 })}×`;
const chTitle = (pl) => {
  const c = pl.chapters?.[pl.chapterIndex];
  if (!c) return "";
  return c.title || (pl.chapters.length > 1 ? t("Chapter {n}", { n: num(pl.chapterIndex + 1) }) : "");
};
function sleepText(sl) {
  if (!sl) return "";
  const m = Math.ceil(sl.remaining / 60);
  return m >= 1 ? t("{m} min", { m }) : `${Math.ceil(sl.remaining)} s`;
}

export function mountMini(app, root) {
  const { store } = app;
  let built = null;
  function build() {
    const c = h("span", { class: "ab-minicover" });
    const title = h("span", { class: "ab-minititle" });
    const sub = h("span", { class: "ab-minisub" });
    const bar = h("span", { class: "ab-minibar", "aria-hidden": "true" });
    const playBtn = h("button", { type: "button", class: "m-circle ab-miniplay", onclick: () => app.player.toggle() });
    const sleepBadge = h("span", { class: "ab-minisleep", hidden: true }, icon("moon"), h("span"));
    const open = h("button", { type: "button", class: "ab-miniopen", "aria-label": t("Open Player"), onclick: () => app.go("#/player") }, c, h("span", { class: "ab-minitext" }, title, sub));
    clear(root, h("div", { class: "ab-mini", role: "region", "aria-label": t("Player") }, bar, open, sleepBadge,
      iconButton("back15", t("Back 15 Seconds"), () => app.player.skip(-15), { size: "sm", cls: "ab-miniskip" }),
      playBtn,
      iconButton("fwd30", t("Forward 30 Seconds"), () => app.player.skip(30), { size: "sm", cls: "ab-miniskip" })));
    return { c, title, sub, bar, playBtn, sleepBadge, bookId: null };
  }
  function render() {
    const pl = store.get().player;
    const route = store.get().route.name;
    if (!pl?.book || route === "player") { root.hidden = true; document.body.classList.remove("ab-hasmini"); return; }
    root.hidden = false; document.body.classList.add("ab-hasmini");
    if (!built) built = build();
    if (built.bookId !== pl.book.id) { built.bookId = pl.book.id; clear(built.c, cover(app.coverUrl(pl.book), pl.book.title, "ab-minicoverimg")); built.title.textContent = pl.book.title; }
    built.sub.textContent = [chTitle(pl) || pl.book.author, pl.status === "loading" ? t("Loading…") : `${fmtClock(pl.position)} / ${fmtClock(pl.duration)}`].filter(Boolean).join(" · ");
    built.bar.style.setProperty("--p", `${pl.duration ? (pl.position / pl.duration) * 100 : 0}%`);
    clear(built.playBtn, icon(pl.playing ? "pause" : "play", { cls: "" }));
    built.playBtn.setAttribute("aria-label", pl.playing ? t("Pause") : t("Play"));
    built.sleepBadge.hidden = !pl.sleep;
    if (pl.sleep) built.sleepBadge.lastChild.textContent = pl.sleep.mode === "minutes" ? sleepText(pl.sleep) : t(SLEEP_LABEL[pl.sleep.mode]);
  }
  store.subscribe((changed) => { if (changed.has("player") || changed.has("route")) render(); });
  render();
}

export function openFullPlayer(app, host) {
  const { store } = app;
  const root = h("div", { class: "ab-full", role: "dialog", "aria-modal": "true", "data-np-route": "", "aria-label": t("Player"), tabindex: "-1" });
  const coverBox = h("div", { class: "ab-fullcover" });
  const title = h("h2", { class: "ab-fulltitle" });
  const author = h("p", { class: "ab-fullauthor" });
  const chapter = h("p", { class: "ab-fullchapter" });
  const slider = h("input", { type: "range", class: "m-slider ab-scrub", min: "0", max: "1000", step: "1", "aria-label": t("Position in Chapter") });
  const tNow = h("span", { class: "ab-time" }), tLeft = h("span", { class: "ab-time" });
  const total = h("p", { class: "ab-fulltotal" });
  const playBtn = h("button", { type: "button", class: "m-circle ab-bigplay", onclick: () => app.player.toggle() });
  const rateBtn = h("button", { type: "button", class: "m-pill ab-fullpill", "aria-haspopup": "menu", "aria-expanded": "false", title: t("Speed") });
  const sleepBtn = h("button", { type: "button", class: "m-pill ab-fullpill", "aria-haspopup": "menu", "aria-expanded": "false" });
  const chBtn = h("button", { type: "button", class: "m-pill ab-fullpill", "aria-haspopup": "dialog", "aria-expanded": "false" }, icon("list"), t("Chapters"));
  const sleepInfo = h("div", { class: "ab-sleepinfo", hidden: true });
  rateBtn.addEventListener("click", () => openRate(app, rateBtn));
  sleepBtn.addEventListener("click", () => openSleep(app, sleepBtn));
  chBtn.addEventListener("click", () => openChapters(app, chBtn));
  let dragging = false;
  slider.addEventListener("input", () => {
    dragging = true;
    const pl = store.get().player, c = pl.chapters[pl.chapterIndex];
    if (c) tNow.textContent = fmtClock((c.end - c.start) * (slider.value / 1000));
    slider.style.setProperty("--v", `${slider.value / 10}%`);
  });
  slider.addEventListener("change", () => {
    const pl = store.get().player, c = pl.chapters[pl.chapterIndex];
    dragging = false;
    if (c) app.player.seek(c.start + (c.end - c.start) * (slider.value / 1000));
  });

  root.append(
    h("div", { class: "ab-fullbar" }, iconButton("chevronDown", t("Close Player"), () => app.closePlayer(), { size: "sm" }), h("span", { class: "ab-flex" }),
      iconButton("info", t("Audiobook Details"), () => { const b = store.get().player?.book; if (b) app.go(`#/book/${b.id}`, true); }, { size: "sm" })),
    h("div", { class: "ab-fullbody" },
      coverBox,
      h("div", { class: "ab-fullmeta" }, title, author, chapter),
      h("div", { class: "ab-scrubwrap" }, slider, h("div", { class: "ab-times" }, tNow, tLeft)),
      total,
      h("div", { class: "ab-transport" },
        iconButton("prev", t("Previous Chapter"), () => app.player.prevChapter(), { cls: "ab-tbtn" }),
        iconButton("back15", t("Back 15 Seconds"), () => app.player.skip(-15), { cls: "ab-tbtn" }),
        playBtn,
        iconButton("fwd30", t("Forward 30 Seconds"), () => app.player.skip(30), { cls: "ab-tbtn" }),
        iconButton("next", t("Next Chapter"), () => app.player.nextChapter(), { cls: "ab-tbtn" })),
      h("div", { class: "ab-fullpills" }, rateBtn, sleepBtn, chBtn),
      sleepInfo));
  host.append(root);
  document.documentElement.classList.add("ab-noscroll");
  root.focus({ preventScroll: true });
  const onKey = (e) => {
    if (e.target.closest?.("input, textarea") && e.target !== slider) return;
    if (e.key === "Escape" && !document.querySelector(".ab-pop, .ab-sheet")) { e.preventDefault(); app.closePlayer(); }
    else if (e.key === " " && e.target === root) { e.preventDefault(); app.player.toggle(); }
  };
  document.addEventListener("keydown", onKey);

  let bookId = null;
  function render() {
    const pl = store.get().player;
    if (!pl?.book) { app.closePlayer(); return; }
    if (bookId !== pl.book.id) { bookId = pl.book.id; clear(coverBox, cover(app.coverUrl(pl.book), pl.book.title, "ab-fullcoverimg")); title.textContent = pl.book.title; author.textContent = pl.book.author; }
    const c = pl.chapters?.[pl.chapterIndex];
    chapter.textContent = pl.status === "loading" ? t("Loading…") : chTitle(pl) || (pl.chapters?.length > 1 ? "" : t("Whole Book"));
    if (c && !dragging) {
      const fr = chapterProgress(c, pl.position);
      slider.value = String(Math.round(fr * 1000));
      slider.style.setProperty("--v", `${fr * 100}%`);
      tNow.textContent = fmtClock(pl.position - c.start);
      tLeft.textContent = fmtClock(-(c.end - pl.position) / (pl.rate || 1));
    }
    const leftBook = Math.max(0, pl.duration - pl.position) / (pl.rate || 1);
    total.textContent = pl.chapters?.length > 1
      ? t("Chapter {n} of {total} · {time} left in book", { n: num(pl.chapterIndex + 1), total: num(pl.chapters.length), time: fmtDur(leftBook) })
      : t("{time} left in book", { time: fmtDur(leftBook) });
    clear(playBtn, icon(pl.playing ? "pause" : "play", { cls: "" }));
    playBtn.setAttribute("aria-label", pl.playing ? t("Pause") : t("Play"));
    rateBtn.replaceChildren(rateText(pl.rate || 1));
    rateBtn.setAttribute("aria-label", t("Speed: {rate}", { rate: rateText(pl.rate || 1) }));
    sleepBtn.replaceChildren(icon("moon"), pl.sleep ? (pl.sleep.mode === "minutes" ? sleepText(pl.sleep) : t(SLEEP_LABEL[pl.sleep.mode])) : t("Sleep Timer"));
    if (pl.sleep) sleepBtn.dataset.active = ""; else delete sleepBtn.dataset.active;
    sleepInfo.hidden = !pl.sleep;
    if (pl.sleep) clear(sleepInfo, h("span", { text: pl.sleep.mode === "minutes" ? t("Stops in {time}.", { time: fmtClock(pl.sleep.remaining) }) : t("Stops in {time} ({what}).", { time: fmtClock(pl.sleep.remaining), what: t(SLEEP_LABEL[pl.sleep.mode]) }) }),
      pl.sleep.mode === "minutes" ? h("button", { type: "button", class: "ab-link", onclick: () => app.player.extendSleep(5), text: t("+5 min") }) : null,
      h("button", { type: "button", class: "ab-link", onclick: () => app.player.setSleep("off"), text: t("Turn Off") }));
  }
  const unsub = store.subscribe((changed) => { if (changed.has("player")) render(); });
  render();
  return {
    close() { unsub(); document.removeEventListener("keydown", onKey); closePopover({ restoreFocus: false }); root.remove(); document.documentElement.classList.remove("ab-noscroll"); },
  };
}

function openRate(app, anchor) {
  openPopover({ id: "rate", anchor, label: t("Speed"), role: "menu", width: 180, placement: "above", content: (close) => {
    const cur = app.store.get().player?.rate || 1;
    const menu = h("div", { class: "ab-menu", role: "menu" }, SPEEDS.map((r) => h("button", { type: "button", class: "ab-menuitem m-row", role: "menuitem", "aria-current": String(r === cur),
      onclick: () => { app.player.setRate(r); close(); } }, h("span", {}, rateText(r)), r === cur ? icon("check") : null)));
    menuKeys(menu);
    return menu;
  } });
}

export function openSleep(app, anchor) {
  openPopover({ id: "sleep", anchor, label: t("Sleep Timer"), role: "menu", width: 240, placement: "above", content: (close) => {
    const pl = app.store.get().player;
    const cur = pl?.sleep;
    const item = (label, on, fn) => h("button", { type: "button", class: "ab-menuitem m-row", role: "menuitem", "aria-current": String(!!on), onclick: () => { fn(); close(); } }, h("span", {}, label), on ? icon("check") : null);
    const menu = h("div", { class: "ab-menu", role: "menu" },
      h("div", { class: "m-pop-title", text: t("Stop Playback") }),
      SLEEP_MINUTES.map((m) => item(t("In {m} min", { m }), cur?.mode === "minutes" && cur.minutes === m, () => app.player.setSleep("minutes", m))),
      pl?.chapters?.length > 1 ? item(t(SLEEP_LABEL.chapter), cur?.mode === "chapter", () => app.player.setSleep("chapter")) : null,
      item(t(SLEEP_LABEL.title), cur?.mode === "title", () => app.player.setSleep("title")),
      cur ? [h("div", { class: "m-sep" }), item(t("Turn Off"), false, () => app.player.setSleep("off"))] : null);
    menuKeys(menu);
    return menu;
  } });
}

function openChapters(app, anchor) {
  openPopover({ id: "chapters", anchor, label: t("Chapters"), width: 360, placement: "above", content: (close) => {
    const pl = app.store.get().player;
    const list = h("ol", { class: "ab-chapters ab-chpop" }, (pl?.chapters || []).map((c, i) => h("li", {},
      h("button", { type: "button", class: "ab-chapter", "aria-current": String(i === pl.chapterIndex), onclick: () => { app.player.seek(c.start); if (!app.store.get().player.playing) app.player.play(); close(); } },
        h("span", { class: "ab-chno", text: num(i + 1) }),
        h("span", { class: "ab-chtitle", text: c.title || t("Chapter {n}", { n: num(i + 1) }) }),
        h("span", { class: "ab-chlen", text: fmtDur(c.end - c.start) })))));
    setTimeout(() => list.querySelector("[aria-current=true]")?.scrollIntoView({ block: "center" }), 0);
    return h("div", {}, h("div", { class: "m-pop-title", text: t("Chapters") }), list);
  } });
}
