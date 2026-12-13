// Storage places: own list with stable ids (rooms, cabinets, boxes, backpacks …), nested (Box 3 in the cellar).
// A place can point to a Mace Home storage pin (storageRef { kind: "home-pin", id, name }): pick a pin, or create a
// new one that Mace Home then shows as "waiting to be placed". The link is only shown when set.
import { h, icon, btn, clear } from "../../ui/dom.js";
import { openSheet, closeSheet, field, input } from "../../ui/sheet.js";
import { selectEl, armedButton, keepFocus } from "../../ui/forms.js";
import { live, PLACE_KINDS } from "../../model/kit.js";
import { placeTree, itemsIn, wouldLoop } from "../../model/items.js";
import { newId } from "../../model/ids.js";
import { t, tn } from "../../i18n.js";
import { placeOptions } from "./item-form.js";

export function mountPlaces(app, root) {
  const draw = () => keepFocus(root, () => render(app, root));
  draw();
  const unsub = app.repo.subscribe(draw);
  return { destroy: unsub, route: draw };
}

const homeUrl = "../home/index.html";

function render(app, root) {
  const kit = app.kit;
  const tree = placeTree(kit);
  clear(root, h("div", { class: "mi-page" },
    h("div", { class: "mi-back" }, btn(t("Equipment"), () => app.go("equipment"), { iconName: "left", variant: "ghost" })),
    h("div", { class: "mi-pagehead" },
      h("div", { class: "mi-titleblock" }, h("h2", { class: "mi-h1" }, t("Storage Places")), h("span", { class: "mi-meta" }, tn(tree.length, "{n} place", "{n} places"))),
      h("div", { class: "mi-acts" }, btn(t("Add Place"), () => openPlace(app, null), { iconName: "plus" }))),
    tree.length
      ? h("section", { class: "mi-card mi-pane" }, h("ul", { class: "mi-list mi-tree" }, tree.map(({ place, depth }) => {
        const n = itemsIn(kit, place.id).length;
        return h("li", { class: "mi-li", style: { paddingLeft: `${depth * 22}px` } },
          icon(depth ? "box" : "pin", { cls: "mi-ico mi-treeico" }),
          h("button", { type: "button", class: "mi-litext mi-lirow", "data-fk": `pl-${place.id}`, onclick: () => openPlace(app, place.id) },
            h("b", {}, place.name), h("span", { class: "mi-meta" }, t(PLACE_KINDS.find(([k]) => k === place.kind)?.[1] || "Other"), " · ", tn(n, "{n} item", "{n} items"))),
          place.storageRef ? h("a", { class: "m-tag mi-homechip", href: homeUrl, title: t("Open Mace Home") }, icon("home", { cls: "mi-inline" }), place.storageRef.name || t("Mace Home")) : null);
      })))
      : h("div", { class: "mi-empty" }, icon("pin", { cls: "mi-emptyico" }), h("b", {}, t("No storage places yet")),
        h("p", {}, t("Add the places where your equipment is kept: a cabinet, boxes, a backpack. Each item can then say where it is.")))));
}

/** Add or edit a storage place. */
export function openPlace(app, id) {
  const cur = id ? app.kit.places[id] : null;
  const p = cur ? structuredClone(cur) : { name: "", kind: "box", parentId: "", storageRef: null };
  const name = input(p.name, { required: true, "data-autofocus": "", maxlength: 120 });
  const kind = selectEl(PLACE_KINDS.map(([v, l]) => [v, t(l)]), p.kind);
  const parent = selectEl(placeOptions(app, { none: t("None (Top Level)"), exclude: id || "" }).filter(([v]) => !id || !v || !wouldLoop(app.kit, id, v)), p.parentId);
  let ref = p.storageRef;
  const refBox = h("div", { class: "mi-refbox" });
  const drawRef = (state = {}) => {
    refBox.replaceChildren(
      ref ? h("p", { class: "mi-refline" }, icon("home", { cls: "mi-inline" }), t("Linked to {name}", { name: ref.name || ref.id }), state.created ? ` · ${t("waiting to be placed in Mace Home")}` : "") : h("p", { class: "m-hint" }, t("Not linked to Mace Home.")),
      h("div", { class: "mi-acts" },
        btn(t("Pick Pin"), () => loadPins(), { variant: "ghost", cls: "mi-small", iconName: "pin" }),
        btn(t("Create Pin in Mace Home"), () => createPin(), { variant: "ghost", cls: "mi-small", iconName: "plus" }),
        ref ? btn(t("Remove Link"), () => { ref = null; drawRef(); }, { variant: "ghost", cls: "mi-small" }) : null),
      state.list || null, state.msg ? h("p", { class: "m-hint", role: "status" }, state.msg) : null);
  };
  const homeError = (err) => t({ offline: "Mace Home cannot be reached.", auth: "Mace Home did not accept the token.", unconfigured: "Mace Home has no address yet (profile menu).", insecure: "Mace Home needs an https address here." }[err?.code] || "Mace Home answered with an error.");
  async function loadPins() {
    drawRef({ msg: t("Loading…") });
    try {
      const pins = await app.homeLink.list();
      if (!pins.length) return drawRef({ msg: t("Mace Home has no storage pins yet.") });
      drawRef({ list: h("ul", { class: "mi-list mi-pinlist" }, pins.map((pin) => h("li", {},
        h("button", { type: "button", class: "mi-lirow", "aria-pressed": String(ref?.id === pin.id), onclick: () => { ref = { kind: "home-pin", id: pin.id, name: pin.name }; drawRef(); } },
          h("b", {}, pin.name || pin.id), h("span", { class: "mi-meta" }, pin.placed ? t("On the plan") : t("Waiting to be placed")))))) });
    } catch (err) { drawRef({ msg: homeError(err) }); }
  }
  async function createPin() {
    const nm = name.value.trim();
    if (!nm) { name.focus(); return drawRef({ msg: t("Enter a name first; the pin gets the same name.") }); }
    drawRef({ msg: t("Creating…") });
    try { const r = await app.homeLink.create({ name: nm, kind: kind.value }); ref = { kind: "home-pin", id: r.id, name: r.name }; drawRef({ created: true, msg: t("Created. Place it in Mace Home: Place Pins, Storage.") }); }
    catch (err) { drawRef({ msg: homeError(err) }); }
  }
  drawRef();
  const n = id ? itemsIn(app.kit, id).length : 0;
  openSheet({
    title: cur ? t("Edit Storage Place") : t("Add Storage Place"),
    body: () => {
      const form = h("form", { class: "mi-form" },
        field(t("Name"), name),
        h("div", { class: "mi-formgrid" }, field(t("Kind"), kind), field(t("Inside"), parent)),
        h("div", { class: "m-field mi-field" }, h("span", { class: "m-label" }, t("Mace Home Storage")), refBox),
        h("div", { class: "mi-endrow" },
          cur ? armedButton(t("Delete"), n ? t("Delete? {n} items move up. Tap Again", { n }) : t("Delete? Tap Again"), () => { closeSheet(); deletePlace(app, id); }, { cls: "mi-left" }) : null,
          btn(t("Cancel"), () => closeSheet(), { variant: "ghost" }),
          h("button", { type: "submit", class: "m-btn" }, t("Save"))));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const nm = name.value.trim();
        if (!nm) { name.focus(); return; }
        const next = { ...p, id: cur?.id || newId("pl"), name: nm, kind: kind.value, parentId: parent.value, storageRef: ref };
        closeSheet();
        app.act(() => app.repo.change((k) => { k.places[next.id] = next; return k; }, cur ? "Storage place changed" : "Storage place added"));
      });
      return form;
    },
  });
}

/** Delete a place: its items and inner places move to its parent. Undo puts everything back. */
async function deletePlace(app, id) {
  const kit = app.kit;
  const pl = kit.places[id];
  if (!pl) return;
  const before = [["places", structuredClone(pl)],
    ...live(kit.items).filter((x) => x.placeId === id).map((x) => ["items", structuredClone(x)]),
    ...live(kit.places).filter((x) => x.parentId === id).map((x) => ["places", structuredClone(x)])];
  await app.act(() => app.repo.change((k) => {
    for (const x of live(k.items)) if (x.placeId === id) k.items[x.id] = { ...x, placeId: pl.parentId };
    for (const x of live(k.places)) if (x.parentId === id) k.places[x.id] = { ...x, parentId: pl.parentId };
    k.places[id] = { id, deleted: true };
    return k;
  }, "Storage place deleted"));
  app.snack(t("Storage place deleted"), { action: t("Undo"), onAction: () => app.repo.restore(before, "Storage place deleted undone") });
}
