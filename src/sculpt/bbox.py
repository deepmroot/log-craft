# The box around a cut-out's solid pixels, with a margin: prints x0 y0 x1 y1.
# Usage: python bbox.py <cutout.png> [margin share]
import sys

import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).getchannel("A")) > 128
margin = float(sys.argv[2]) if len(sys.argv) > 2 else 0.04
ys, xs = np.nonzero(a)
h, w = a.shape
m = int(max(xs.max() - xs.min(), ys.max() - ys.min()) * margin)
print(max(0, xs.min() - m), max(0, ys.min() - m), min(w, xs.max() + m), min(h, ys.max() + m))
