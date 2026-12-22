"""Setzt die Bilder aus emulator.sh zu einer Übersicht zusammen und gibt sie als base64-JPEG aus."""
import base64
import io
import pathlib
import sys

from PIL import Image

W, H = 960, 540
shots = sorted(pathlib.Path(sys.argv[1]).glob("*.png"))
sheet = Image.new("RGB", (W * 2, H * ((len(shots) + 1) // 2)))
for i, path in enumerate(shots):
    sheet.paste(Image.open(path).convert("RGB").resize((W, H)), (i % 2 * W, i // 2 * H))
out = io.BytesIO()
sheet.save(out, "JPEG", quality=80)
text = base64.b64encode(out.getvalue()).decode()
print("SHEET-BEGIN")
for i in range(0, len(text), 4000):
    print(text[i:i + 4000])
print("SHEET-END")
