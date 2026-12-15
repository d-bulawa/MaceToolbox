// Book page (#/book/<id>): cover, facts, Play/Resume, finished toggle, tags with suggestions from
// the categorizer, description and the chapter list (tap a chapter to play from there).

import { h, icon, clear, cover, iconButton } from "./dom.js";
import { effectiveChapters, chapterIndexAt } from "../logic/playback.js";
import { suggestTags } from "../logic/categorize.js";
import { statusOf } from "../logic/catalog.js";
import { fmtClock } from "../logic/time.js";
import { t, fmtDur, fmtDate, num } from "../i18n.js";

export function mountBook(app, root, id) {
  const { store } = app;
  let book = app.bookById(id) || null, full = null, failed = false;
  const host = h("article", { class: "ab-book" });
  clear(root, host);

  (async () => {
    try { full = await (await app.whenOnline()).item(id); book = full; app.updateBook(full); }
    catch { failed = !book; }
    render();
  })();

  function render() {
    if (!book) {
      clear(host, failed ? h("div", { class: "m-empty ab-empty" }, h("b", { text: t("Audiobook Not Found") }), h("button", { type: "button", class: "m-btn", "data-variant": "ghost", text: t("Back to Library"), onclick: () => app.go("#/") }))
        : h("div", { class: "ab-bookskel", "aria-hidden": "true" }, h("span", { class: "m-skel ab-skelbig" }), h("span", { class: "m-skel ab-skelline" })));
      return;
    }
    const s = store.get();
    const p = app.progressOf(book.id);
    const st = statusOf(p);
    const pl = s.player;
    const isCurrent = pl?.book?.id === book.id;
    const pos = isCurrent ? pl.position : p?.currentTime || 0;
    const chapters = isCurrent && pl.chapters?.length > 1 ? pl.chapters : effectiveChapters(book.chapters, [], book.duration);
    const curCh = st === "new" && !isCurrent ? -1 : chapterIndexAt(chapters, pos);
    const playing = isCurrent && pl.playing;
    const left = Math.max(0, book.duration - pos);

    const playBtn = h("button", { type: "button", class: "m-btn ab-playbtn", onclick: () => (isCurrent ? app.player.toggle() : app.playBook(book)) },
      icon(playing ? "pause" : "play"), playing ? t("Pause") : st === "started" ? t("Resume") : st === "finished" ? t("Listen Again") : t("Play"));
    const finBtn = h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => app.setFinished(book, st !== "finished") },
      icon(st === "finished" ? "refresh" : "done"), st === "finished" ? t("Mark as Not Finished") : t("Mark as Finished"));

    const facts = [
      book.narrator ? [t("Narrator"), book.narrator] : null,
      book.series ? [t("Series"), book.seriesSeq != null ? `${book.series} · ${num(book.seriesSeq)}` : book.series] : null,
      [t("Length"), fmtDur(book.duration)],
      chapters.length > 1 ? [t("Chapters"), num(chapters.length)] : null,
      book.year ? [t("Published"), String(book.year)] : null,
      book.publisher ? [t("Publisher"), book.publisher] : null,
      book.addedAt ? [t("Added"), fmtDate(new Date(book.addedAt).toISOString())] : null,
      book.numAudioFiles > 1 ? [t("Files"), num(book.numAudioFiles)] : null,
    ].filter(Boolean);

    clear(host,
      h("div", { class: "ab-bookbar" }, iconButton("back", t("Back"), () => app.back(), { size: "sm" })),
      h("div", { class: "ab-bookhead" },
        cover(app.coverUrl(book), book.title, "ab-bookcover"),
        h("div", { class: "ab-bookinfo" },
          h("h2", { class: "ab-booktitle", text: book.title }),
          book.subtitle ? h("p", { class: "ab-booksub", text: book.subtitle }) : null,
          h("p", { class: "ab-bookauthor", text: book.author }),
          st === "started" || isCurrent ? h("div", { class: "ab-bookprog" },
            h("span", { class: "m-meter ab-meter" }, h("span", { style: { width: `${book.duration ? Math.min(100, (pos / book.duration) * 100) : 0}%` } })),
            h("span", { text: t("{time} left", { time: fmtDur(left) }) })) : null,
          st === "finished" ? h("span", { class: "m-tag", "data-accent": "", text: t("Finished") }) : null,
          h("div", { class: "ab-bookactions" }, playBtn, finBtn),
          h("dl", { class: "ab-facts" }, facts.map(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })])))),
      tagsSection(app, book),
      book.description ? h("section", { class: "ab-section" }, h("h3", { class: "ab-h3", text: t("About This Audiobook") }), h("p", { class: "ab-desc", text: book.description })) : null,
      h("section", { class: "ab-section" },
        h("h3", { class: "ab-h3", text: t("Chapters") }),
        h("ol", { class: "ab-chapters" }, chapters.map((c, i) => h("li", {},
          h("button", { type: "button", class: "ab-chapter", "aria-current": String(i === curCh), onclick: () => app.playBook(book, c.start) },
            h("span", { class: "ab-chno", text: num(i + 1) }),
            h("span", { class: "ab-chtitle", text: c.title || t("Chapter {n}", { n: num(i + 1) }) }),
            h("span", { class: "ab-chtime", text: fmtClock(c.start) }),
            h("span", { class: "ab-chlen", text: fmtDur(c.end - c.start) })))))));
  }

  const unsub = store.subscribe((changed) => {
    if (changed.has("progress") || changed.has("books") || changed.has("user")) { book = app.bookById(id) ? { ...app.bookById(id), chapters: full?.chapters || app.bookById(id).chapters } : book; render(); }
    else if (changed.has("player")) {
      const pl = store.get().player;
      // re-render only on state changes that the page shows (not every position tick)
      const key = `${pl?.book?.id}|${pl?.playing}|${pl?.chapterIndex}|${pl?.chapters?.length}|${Math.floor((pl?.position || 0) / 60)}`;
      if (key !== lastKey) { lastKey = key; render(); }
    }
  });
  let lastKey = "";
  render();
  return { destroy: unsub };
}

function tagsSection(app, book) {
  const can = app.canEdit();
  const sugg = can ? suggestTags(book, app.rules()) : [];
  if (!book.tags.length && !sugg.length && !can) return null;
  const input = h("input", { class: "m-input ab-taginput", placeholder: t("New tag"), "aria-label": t("New tag"), maxlength: "40" });
  const add = (tag) => { const v = String(tag || "").trim(); if (v && !book.tags.includes(v)) app.setTags(book, [...book.tags, v]); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(input.value); input.value = ""; } });
  return h("section", { class: "ab-section" },
    h("h3", { class: "ab-h3", text: t("Tags") }),
    h("div", { class: "ab-taglist" },
      book.tags.map((tag) => can
        ? h("button", { type: "button", class: "m-chip", "data-removable": "", "aria-label": t("Remove tag {tag}", { tag }), onclick: () => app.setTags(book, book.tags.filter((x) => x !== tag)) }, icon("tag"), tag)
        : h("span", { class: "m-tag", text: tag })),
      !book.tags.length ? h("span", { class: "ab-muted", text: t("No tags yet.") }) : null),
    sugg.length ? h("div", { class: "ab-taglist ab-suggest" },
      h("span", { class: "ab-muted", text: t("Suggested:") }),
      sugg.map((s) => h("button", { type: "button", class: "m-chip", title: s.why.join(", "), onclick: () => add(s.tag) }, icon("sparkle"), s.tag))) : null,
    can ? h("div", { class: "ab-tagadd" }, input, h("button", { type: "button", class: "m-btn", "data-variant": "ghost", onclick: () => { add(input.value); input.value = ""; } }, t("Add"))) : null);
}
