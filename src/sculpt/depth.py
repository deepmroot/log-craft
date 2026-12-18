# Depth from one photo with Depth Anything V2 (small, ONNX, CPU), for the Blender busts.
# Usage: python depth.py <model.onnx> <photo> <out.png>
# Writes a 16-bit greyscale PNG the size of the photo: white is near, black is far.
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image

model, photo, out = sys.argv[1], sys.argv[2], sys.argv[3]
img = Image.open(photo).convert("RGB")
w, h = img.size
# The model works on multiples of 14; about 518 on the long side.
scale = 518 / max(w, h)
mw, mh = max(14, round(w * scale / 14) * 14), max(14, round(h * scale / 14) * 14)
x = np.asarray(img.resize((mw, mh), Image.BICUBIC), dtype=np.float32) / 255.0
x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
x = x.transpose(2, 0, 1)[None].astype(np.float32)
session = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
depth = session.run(None, {session.get_inputs()[0].name: x})[0].squeeze()
depth = (depth - depth.min()) / max(1e-6, depth.max() - depth.min())
Image.fromarray((depth * 65535).astype(np.uint16)).resize((w, h), Image.BICUBIC).save(out)
print(f"depth: {out} ({w}x{h})")
