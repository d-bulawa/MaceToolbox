#!/usr/bin/env python3
"""Schneidet die runden Tool-Symbole aus einem Bogen (PNG mit transparentem Hintergrund) einzeln aus:

  python3 scripts/build-icons.py Icon_Tools_Orange.png       images/icons/<slug>.png
  python3 scripts/build-icons.py neu.png garden              Bogen mit nur einem neuen Symbol

(braucht Pillow, numpy, scipy). Verwendet in Favoriten, Tool-Übersicht, Tool-Header und als Favicon. Die
Reihenfolge auf dem Bogen ist zeilenweise von links nach rechts, siehe SLUGS; für andere Bögen die Namen angeben.
Ergebnis: quadratisch, der äußere Ring berührt den Rand. PNG, weil Safari und der iPhone-Homescreen für
Favicons kein WebP nehmen. Neues Symbol: zusätzlich den Kartennamen in CONFIG.toolIcons (custom.js) eintragen.
"""
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
SLUGS = [
    "family-tree", "audiobooks", "status", "meals", "smart-home", "military", "money", "library", "health",
    "internet", "smart-home-code", "travel", "remote-access", "games", "pdf-editor", "guns", "music-player",
]
FOLDER = ROOT / "images/icons"
SIZE = 192


def rings(alpha):
    """Äußere Ringe als (x0, y0, x1, y1), zeilenweise sortiert. Teile innerhalb eines Rings fallen weg."""
    labels, _ = ndi.label(alpha > 128)
    boxes = [(s[1].start, s[0].start, s[1].stop, s[0].stop) for s in ndi.find_objects(labels)]
    biggest = max(b[2] - b[0] for b in boxes)
    boxes = [b for b in boxes if b[2] - b[0] > 0.9 * biggest]
    boxes.sort(key=lambda b: b[1])
    rows = []
    for b in boxes:
        if rows and b[1] - rows[-1][0][1] < biggest / 2:
            rows[-1].append(b)
        else:
            rows.append([b])
    return [b for row in rows for b in sorted(row)]


def cut(im, box):
    side = max(box[2] - box[0], box[3] - box[1])
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    x0, y0 = round(cx - side / 2), round(cy - side / 2)
    icon = np.array(im.crop((x0, y0, x0 + side, y0 + side)))
    # weicher Schein außerhalb des Rings weg: kreisrunde Kante, 1 px geglättet
    yy, xx = np.mgrid[:side, :side] + 0.5
    edge = np.clip(side / 2 - np.hypot(xx - side / 2, yy - side / 2), 0, 1)
    icon[..., 3] = (icon[..., 3] * edge).round()
    return Image.fromarray(icon, "RGBA")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    im = Image.open(sys.argv[1]).convert("RGBA")
    slugs = sys.argv[2:] or SLUGS
    boxes = rings(np.asarray(im)[..., 3])
    if len(boxes) != len(slugs):
        sys.exit(f"{len(boxes)} Symbole auf dem Bogen, aber {len(slugs)} Namen")
    FOLDER.mkdir(parents=True, exist_ok=True)
    for slug, box in zip(slugs, boxes):
        target = FOLDER / f"{slug}.png"
        cut(im, box).resize((SIZE, SIZE), Image.LANCZOS).save(target, optimize=True)
        print(target.relative_to(ROOT), target.stat().st_size)


main()
