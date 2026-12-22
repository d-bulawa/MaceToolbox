#!/usr/bin/env python3
"""Schneidet die Neon-Symbole aus den Kartenbildern (images/tiles/*.webp) frei: images/icons/<slug>.webp,
quadratisch mit transparentem Hintergrund, für die Tool-Übersicht (Klick aufs Logo).

  python3 scripts/build-icons.py [slug …]      (braucht Pillow, numpy, scipy)

Prinzip: Die Symbole leuchten auf dunklem Grund, die Helligkeit ergibt also die Deckkraft. Die Farbe
halbtransparenter Ränder kommt vom nächsten voll deckenden Pixel, damit kein dunkler Saum bleibt.
SHAPES begrenzt das Symbol im Bild (1280 × 640) und lässt Hilfslinien und Titel weg.
Neues Kartenbild mit eingebautem Titel: Form hier eintragen und den Namen in CONFIG.toolIcons (custom.js).
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZE = 192

# (Mitte x, Mitte y, Radius) oder Polygon; optional Schwellen (dunkel → transparent, hell → deckend)
SHAPES = {
    "audiobooks": (254, 240, 129),
    "family-tree": (226, 266, 144),
    "games": [(60, 140), (430, 140), (450, 380), (50, 380)],
    "guns": (256, 240, 130),
    "health": [(113, 170), (113, 120), (150, 92), (200, 88), (257, 118), (310, 88), (365, 92), (406, 130), (406, 180), (370, 250), (257, 346), (150, 262)],
    "internet": (251, 246, 130),
    "library": (253, 244, 149),
    "meals": (226, 266, 140),
    "military": (256, 242, 127),
    "money": [(70, 100), (380, 100), (380, 405), (70, 405)],
    "music-player": (253, 241, 129),
    "pdf-editor": (253, 256, 161),
    "remote-access": (253, 246, 129),
    "smart-home": [(90, 240), (240, 100), (290, 125), (360, 115), (400, 240), (370, 375), (110, 375)],
    "smart-home-code": [(125, 235), (250, 122), (300, 142), (345, 142), (372, 235), (366, 262), (344, 270), (344, 340), (330, 346), (166, 346), (152, 338), (152, 270), (130, 262)],
    "status": (254, 242, 128),
    "travel": (256, 239, 126),
}
# relativ zur hellsten Stelle des Symbols; flächige, dunklere Symbole brauchen niedrigere Schwellen
LEVELS = {"money": (0.55, 0.7), "health": (0.64, 0.92), "smart-home-code": (0.52, 0.64), "music-player": (0.52, 0.66), "guns": (0.52, 0.72),
          "family-tree": (0.5, 0.68), "meals": (0.5, 0.64), "games": (0.56, 0.82)}
DEFAULT_LEVELS = (0.56, 0.76)
# Flächen mit dunklem Verlauf, die ganz deckend bleiben (x0, y0, x1, y1)
SOLID = {"money": [(99, 314, 149, 399), (166, 292, 217, 399), (234, 259, 285, 399), (307, 218, 359, 399)]}
MIN_SATURATION = 0.62   # fast weiße Kerne der Neonlinien einfärben, sonst fehlen sie auf hellem Grund


def colorize(rgb, a):
    """Zu blasse Pixel auf den Farbton des Symbols ziehen (Mittel der satten, deckenden Pixel)."""
    top = rgb.max(axis=2, keepdims=True)
    sat = 1 - rgb.min(axis=2, keepdims=True) / np.maximum(top, 1e-3)
    core = rgb[(a > 0.5) & (sat[..., 0] > 0.4)].mean(axis=0)
    tint = 1 - (core.max() - core) / (core.max() - core.min()) * MIN_SATURATION   # hellster Kanal 1
    k = np.clip((MIN_SATURATION - sat) / MIN_SATURATION * 1.6, 0, 1)
    return rgb * (1 - k) + tint * top * k


def cut(slug):
    im = Image.open(ROOT / "images/tiles" / f"{slug}.webp").convert("RGB")
    shape = SHAPES[slug]
    mask = Image.new("L", im.size, 0)
    draw = ImageDraw.Draw(mask)
    if isinstance(shape, tuple):
        x, y, r = shape
        draw.ellipse((x - r, y - r, x + r, y + r), fill=255)
    else:
        draw.polygon(shape, fill=255)
    rgb = np.asarray(im, dtype=np.float32) / 255
    lo, hi = LEVELS.get(slug, DEFAULT_LEVELS)
    inside = np.asarray(mask) > 0
    # Mittelwert zählt mit: der Schein um die Linien ist hell, aber satt, die Linie selbst heller
    light = (rgb.max(axis=2) + rgb.mean(axis=2)) / 2
    light = light / np.percentile(light[inside], 97)
    a = np.clip((light - lo) / (hi - lo), 0, 1)
    a = a * a * (3 - 2 * a) * inside
    for x0, y0, x1, y1 in SOLID.get(slug, []):
        a[y0:y1, x0:x1] = 1
    # einzelne Lichtpunkte und Reste der Hilfslinien weg
    labels, n = ndi.label(a > 0.15)
    sizes = ndi.sum_labels(np.ones_like(a), labels, np.arange(n + 1))
    a[(sizes < 25)[labels]] = 0
    near = ndi.distance_transform_edt(a < 0.9, return_distances=False, return_indices=True)
    out = np.dstack([colorize(rgb, a)[near[0], near[1]], a])
    ys, xs = np.nonzero(a > 0.3)
    side = int(max(np.ptp(xs), np.ptp(ys)) * 1.04) + 2
    cx, cy = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2
    icon = Image.fromarray((out * 255).round().astype(np.uint8), "RGBA")
    box = (cx - side // 2, cy - side // 2, cx - side // 2 + side, cy - side // 2 + side)
    icon = icon.crop(box).resize((SIZE, SIZE), Image.LANCZOS)
    target = ROOT / "images/icons" / f"{slug}.webp"
    target.parent.mkdir(exist_ok=True)
    icon.save(target, quality=88, method=6)
    print(slug, target.stat().st_size)


for name in sys.argv[1:] or SHAPES:
    cut(name)
