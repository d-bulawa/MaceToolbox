// Photos of accessories and ammunition (guns keep their own photo block in ui/guns.js): a thumbnail for cards
// and graph nodes, and a photo section with add, remove and "profile picture" (= first photo). Same rules as
// gun photos: made small on the device (ui/photos.js), uploaded to guns-api, at most 8 per item.
import { h, icon, iconButton } from "./dom.js";
import { shrinkPhoto } from "./photos.js";
import { backdropOf } from "../model/backdrop.js";
import { t } from "../i18n.js";

const cache = new Map();          // hash → object URL (or null)
export async function photoUrl(app, hash) {
  if (!hash) return null;
  if (cache.has(hash)) return cache.get(hash);
  const p = app.backend.photoUrl(hash).catch(() => null);
  cache.set(hash, p);
  const url = await p;
  cache.set(hash, url);
  return url;
}

const backdrops = new Map();      // url → Promise of a CSS colour (or null)
/** The photo's plain background colour (model/backdrop.js), null when it has none or cannot be read. */
export function photoBackdrop(url) {
  if (!backdrops.has(url)) backdrops.set(url, readBackdrop(url).catch(() => null));
  return backdrops.get(url);
}
async function readBackdrop(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale)), height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, width, height);
  const c = backdropOf(ctx.getImageData(0, 0, width, height));
  return c && `rgb(${c.join(" ")})`;
}

/** Puts a photo into its box (.gn-photofit): always shown whole, the rest of the box in the photo's own background colour. */
export function fitPhoto(box, url, alt = "") {
  box.classList.add("gn-photofit");
  box.prepend(h("img", { src: url, alt }));
  photoBackdrop(url).then((back) => { if (back) box.style.background = back; });
}

/** Thumbnail span: the first photo, else the icon. */
export function thumb(app, item, iconName, cls = "gn-cardthumb") {
  const el = h("span", { class: cls, "aria-hidden": "true" }, icon(iconName, { cls: "gn-thumbico" }));
  if (item.photos?.[0]) photoUrl(app, item.photos[0]).then((url) => { if (url) { el.replaceChildren(); fitPhoto(el, url); } });
  return el;
}

/** Photo section for book[section][id] (accessories | ammo). */
export function photoSection(app, section, item, name) {
  const photos = item.photos || [];
  const canAdd = app.writable && photos.length < 8;
  const fileIn = canAdd ? h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/heic", hidden: true, onchange: () => { const f = fileIn.files?.[0]; fileIn.value = ""; if (f) add(f); } }) : null;
  const add = (file) => app.act(async () => {
    app.toast(t("Preparing photo…"));
    const blob = await shrinkPhoto(file);
    const hash = await app.backend.uploadPhoto(blob);
    await app.update((d) => { const x = d[section][item.id]; if (!x) return; x.photos = x.photos || []; if (!x.photos.includes(hash) && x.photos.length < 8) x.photos.push(hash); }, "Photo added");
    app.toast(t("Photo added"));
  });
  const grid = h("div", { class: "gn-photos" });
  photos.forEach((hash, i) => {
    const cell = h("div", { class: "gn-photo" });
    photoUrl(app, hash).then((url) => { if (url) fitPhoto(cell, url, t("Photo of {name}", { name })); });
    if (i === 0 && photos.length > 1) cell.append(h("span", { class: "m-tag gn-profiletag" }, icon("star", { cls: "" }), t("Profile Picture")));
    if (app.writable && i > 0) cell.append(iconButton("star", t("Use as Profile Picture"), () => app.act(async () => {
      await app.update((d) => { const p = d[section][item.id].photos; d[section][item.id].photos = [hash, ...p.filter((x) => x !== hash)]; }, "Profile picture changed");
      app.toast(t("Profile picture changed"));
    }), { cls: "gn-photostar" }));
    if (app.writable) cell.append(iconButton("trash", t("Remove Photo"), () => app.act(async () => {
      await app.update((d) => { d[section][item.id].photos = (d[section][item.id].photos || []).filter((x) => x !== hash); }, "Photo removed");
      app.toast(t("Photo removed"));
    }), { cls: "gn-photodel" }));
    grid.append(cell);
  });
  if (canAdd) grid.append(h("button", { type: "button", class: "gn-photo gn-photoadd", onclick: () => fileIn.click() }, icon("camera", { cls: "" }), h("span", {}, t("Add Photo"))), fileIn);
  return h("section", { class: "gn-card gn-pane" }, h("h3", { class: "m-section-title" }, t("Photos")),
    photos.length || app.writable ? grid : h("p", { class: "m-hint" }, t("No photos")),
    app.writable ? h("p", { class: "m-hint" }, t("Photos are made small on this device and lose their location and camera data before upload.")) : null);
}
