#!/usr/bin/env python3
"""Schneidet die runden Tool-Symbole aus einem Bogen (PNG mit transparentem Hintergrund) einzeln aus:

  python3 scripts/build-icons.py color  Icon_Tools_Color.png        images/icons/<slug>.webp (Favoriten, Tool-Übersicht)
  python3 scripts/build-icons.py orange Icon_Tools_Orange.png       images/icons/orange/<slug>.png (Tool-Header, Favicon)
  python3 scripts/build-icons.py color  neu.png garden              Bogen mit nur einem neuen Symbol

(braucht Pillow, numpy, scipy). Die Reihenfolge auf dem Bogen ist zeilenweise von links nach rechts, siehe
SLUGS; für andere Bögen die Namen angeben. Ergebnis: quadratisch, der äußere Ring berührt den Rand.
Favicons sind PNG, weil Safari und der iPhone-Homescreen kein WebP dafür nehmen.
Neues Symbol: zusätzlich den Kartennamen in CONFIG.toolIcons (custom.js) eintragen.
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
OUT = {"color": ("images/icons", "webp", 256), "orange": ("images/icons/orange", "png", 192)}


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
    if len(sys.argv) < 3 or sys.argv[1] not in OUT:
        sys.exit(__doc__)
    folder, ext, size = OUT[sys.argv[1]]
    im = Image.open(sys.argv[2]).convert("RGBA")
    slugs = sys.argv[3:] or SLUGS
    boxes = rings(np.asarray(im)[..., 3])
    if len(boxes) != len(slugs):
        sys.exit(f"{len(boxes)} Symbole auf dem Bogen, aber {len(slugs)} Namen")
    (ROOT / folder).mkdir(parents=True, exist_ok=True)
    for slug, box in zip(slugs, boxes):
        target = ROOT / folder / f"{slug}.{ext}"
        cut(im, box).resize((size, size), Image.LANCZOS).save(target, **({"quality": 90, "method": 6} if ext == "webp" else {"optimize": True}))
        print(target.relative_to(ROOT), target.stat().st_size)


main()
