# A hair-level cut-out of a person with BiRefNet (portrait model, through rembg, local, CPU).
# Usage: python matte.py <photo> <out.png> [model: birefnet-portrait (people), birefnet-general (people with what they sit on)]
# Edge colours are cleaned: where the matte is part-transparent, the colour comes from the person nearby rather
# than from the old background, so no dark or bright fringe shows when the cut-out sits on a new ground.
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

photo, out = sys.argv[1], sys.argv[2]
model = sys.argv[3] if len(sys.argv) > 3 else "birefnet-portrait"
os.environ.setdefault("U2NET_HOME", os.path.join(os.path.dirname(__file__), "..", "..", "tools", "models"))
from rembg import new_session, remove  # noqa: E402

img = Image.open(photo).convert("RGB")
mask = remove(img, session=new_session(model), only_mask=True, post_process_mask=False)
a = np.asarray(mask, dtype=np.float32) / 255.0
rgb = np.asarray(img, dtype=np.float32)

# Foreground colour estimate: the person's colours spread outward (blur of colour times alpha over blur of alpha).
def spread(radius):
    num = Image.fromarray(np.uint8(np.clip(rgb * a[..., None], 0, 255))).filter(ImageFilter.GaussianBlur(radius))
    den = Image.fromarray(np.uint8(np.clip(a * 255, 0, 255))).filter(ImageFilter.GaussianBlur(radius))
    n = np.asarray(num, dtype=np.float32)
    d = np.asarray(den, dtype=np.float32)[..., None] / 255.0
    return n / np.maximum(d, 1e-3)

fg = spread(6)
# Fully solid pixels keep their own colour; the softer the matte, the more the colour comes from the person.
k = np.clip((0.95 - a) / 0.95, 0, 1)[..., None]
clean = rgb * (1 - k) + fg * k
Image.fromarray(np.uint8(np.clip(np.dstack([clean, a * 255]), 0, 255)), "RGBA").save(out)
print(f"matte: {out}")
