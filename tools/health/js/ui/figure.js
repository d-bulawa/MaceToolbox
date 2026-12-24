// Exercise drawings: figures/<slug>.svg holds the poses as symbols "a" (start) and "b" (end) in the same frame
// and scale. They are drawn through <use>, so the lines take the text colour (light and dark) and a file is only
// loaded when its exercise is shown. Source and license (CC BY-SA 4.0): figures/LICENSE.md.
import { h, svgEl } from "./dom.js";
import { VERSION } from "../version.js";

const pose = (slug, id) => {
  const svg = svgEl("svg", { class: "hl-fx", "aria-hidden": "true" });
  svg.append(svgEl("use", { href: `figures/${slug}.svg?v=${VERSION}#${id}` }));
  return svg;
};

/** Drawing of an exercise: one panel per caption (two poses, or one for a hold). */
export function exerciseFigure(slug, captions, label) {
  return h("figure", { class: "hl-exfig", role: "group", "aria-label": label },
    captions.map((text, i) => h("div", { class: "hl-expose" }, pose(slug, "ab"[i]), h("span", { text }))));
}
