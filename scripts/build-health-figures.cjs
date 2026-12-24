// Baut tools/health/figures/<slug>.svg (Übungsbilder von Mace Health) aus zwei offenen Bildsammlungen:
//   Everkinetic   https://github.com/everkinetic/data        (CC BY-SA 4.0)
//   Workout Guide https://github.com/bryllim/workout-guide   (Bryl Lim, CC BY-SA 4.0)
// Aufruf: git clone --depth 1 beider Repos, dann
//   NODE_PATH=$(npm root -g) node scripts/build-health-figures.cjs <everkinetic/data> <workout-guide>
// Je Übung eine Datei mit den Symbolen "a" (Start) und "b" (Ende) im gleichen Ausschnitt und Maßstab.
// Übernommen werden nur die Linien (Farbe = currentColor); Körper und Geometrie bleiben unverändert.
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const [EK, WG] = process.argv.slice(2);
if (!EK || !WG) { console.error("Aufruf: build-health-figures.cjs <everkinetic/data> <workout-guide>"); process.exit(1); }
const OUT = path.join(__dirname, "..", "tools", "health", "figures");

const ek = (id, ...frames) => frames.map((f) => ({ file: path.join(EK, "dist/svg", `${id}-${f}.svg`), stroke: 0 }));
// [Bildnummer, Strichzugabe, Krümel]: Teilpfade kleiner als "Krümel" fallen weg (Fransen der Nachzeichnung);
// manche Bilder sind nur als doppelte Umrisslinie nachgezeichnet, die Zugabe schließt sie.
const wg = (slug, ...frames) => frames.map(([n, stroke, specks = 0]) => ({ file: path.join(WG, "packages/workout-guide/assets", slug, `frame-${n}.svg`), stroke, specks }));
const REST = "relaxation", WORK = "tension";
const FIGURES = {
  "biceps-curl": ek("0224", REST, WORK),
  "hammer-curl": ek("0227", REST, WORK),
  "triceps-dips": ek("0162", WORK, REST),
  "overhead-triceps-extension": ek("0198", WORK, REST),
  "bench-press": ek("0082", WORK, REST),
  "incline-dumbbell-press": ek("0080", REST, WORK),
  "push-ups": ek("0077", WORK, REST),
  "pull-ups": ek("0087", REST, WORK),
  "bent-over-row": wg("dumbbell-bent-over-row", [3, 0], [1, 1]),
  "lat-pulldown": wg("wide-grip-lat-pulldown", [3, 2.2], [2, 1.5]),
  "shoulder-press": wg("standing-dumbbell-press", [3, 0], [1, 1.5]),
  "lateral-raise": ek("0018", REST, WORK),
  "face-pull": wg("face-pull", [3, 1.2, 9], [1, 1.5]),
  "squat": ek("0160", WORK, REST),
  "romanian-deadlift": wg("dumbbell-romanian-deadlift", [3, 1.5], [1, 0]),
  "lunges": ek("0115", REST, WORK),
  "calf-raises": wg("calf-raise", [3, 1.6], [1, 1.8]),
  "plank": wg("plank", [1, 0]),
  "hanging-leg-raise": wg("hanging-leg-raise", [3, 0], [1, 0]),
  "russian-twist": wg("weighted-russian-twist", [1, 1], [3, 0]),
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [slug, frames] of Object.entries(FIGURES)) {
    const parts = await page.evaluate((list) => list.map(({ src, stroke, specks }) => {
      // Teilpfade eines Pfads (nur m/M…z) einzeln messen und die winzigen weglassen.
      const clean = (d) => {
        const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
        document.body.innerHTML = "<svg></svg>"; document.querySelector("svg").append(probe);
        let x = 0, y = 0;
        return d.match(/m[^m]*/gi).map((sub) => {
          const [, cmd, dx, dy, rest] = sub.match(/^(m)\s*(-?\d*\.?\d+)[\s,]*(-?\d*\.?\d+)(.*)$/is);
          if (cmd === "M") { x = +dx; y = +dy; } else { x += +dx; y += +dy; }
          // Weitere Zahlenpaare direkt nach "m" sind relative Linien.
          const abs = `M${x.toFixed(2)} ${y.toFixed(2)}${/^[\s,]*[-\d.]/.test(rest) ? (cmd === "M" ? "L" : "l") : ""}${rest}`;
          probe.setAttribute("d", abs);
          const b = probe.getBBox();
          return Math.max(b.width, b.height) < specks ? "" : abs;
        }).join("");
      };
      const svg = new DOMParser().parseFromString(src, "image/svg+xml").documentElement;
      // Everkinetic: Gruppe #FFF = Fläche/Hintergrund, Gruppe #333 = Linien. Workout Guide: ein weißer Pfad = Linien.
      const lines = svg.querySelectorAll('g[fill="#333"] path');
      const paths = [...(lines.length ? lines : svg.querySelectorAll("path"))].map((p) => {
let d = p.getAttribute("d");
        if (specks) d = clean(d);
        // Koordinaten runden, aber nicht bei Bögen: deren Schalter stehen ohne Trennzeichen vor der nächsten Zahl.
        if (!/a/i.test(d)) d = d.replace(/-?(?:\d+\.?\d*|\.\d+)/g, (n) => ` ${+(+n).toFixed(2)}`).replace(/([a-z]) | (?=-)/gi, "$1");
        return `<path d="${d}"${p.hasAttribute("fill-rule") ? ' fill-rule="evenodd"' : ""}/>`;
      }).join("");
      document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${svg.getAttribute("viewBox")}"><g>${paths}</g></svg>`;
      const b = document.querySelector("g").getBBox();
      return { paths, stroke, box: [b.x, b.y, b.x + b.width, b.y + b.height] };
    }), frames.map((f) => ({ src: fs.readFileSync(f.file, "utf8"), stroke: f.stroke, specks: f.specks || 0 })));
    // Gleiche Höhe (gemeinsamer Boden bzw. gemeinsame Stange) und gleicher Maßstab, waagerecht jede Figur für sich mittig.
    const pad = 3;
    const top = Math.min(...parts.map((p) => p.box[1])) - pad, bottom = Math.max(...parts.map((p) => p.box[3])) + pad;
    const width = Math.max(...parts.map((p) => p.box[2] - p.box[0])) + 2 * pad;
    const symbols = parts.map((p, i) => {
      const x = (p.box[0] + p.box[2] - width) / 2;
      const vb = [x, top, width, bottom - top].map((n) => +n.toFixed(1)).join(" ");
      return `<symbol id="${"ab"[i]}" viewBox="${vb}"><g fill="currentColor"${p.stroke ? ` stroke="currentColor" stroke-width="${p.stroke}"` : ""}>${p.paths}</g></symbol>`;
    });
    const src = frames.map((f) => path.relative(f.file.startsWith(EK) ? EK : WG, f.file)).join(", ");
    fs.writeFileSync(path.join(OUT, `${slug}.svg`), `<svg xmlns="http://www.w3.org/2000/svg"><!-- CC BY-SA 4.0, ${frames[0].file.startsWith(EK) ? "Everkinetic" : "Workout Guide by Bryl Lim, based on Everkinetic"}: ${src}; adapted, see LICENSE.md -->${symbols.join("")}</svg>\n`);
  }
  await browser.close();
})();
