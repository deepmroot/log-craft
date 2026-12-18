# Where the pupils are in a photo, from MediaPipe's face landmarks (local, CPU).
# Usage: python eyes.py <model.task> <photo>
# Prints the midpoint between the pupils and the distance between them, in photo pixels: "x y span",
# for the largest face. Prints nothing if no face is found.
import sys

import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python.vision import FaceLandmarker, FaceLandmarkerOptions

model, photo = sys.argv[1], sys.argv[2]
image = mp.Image.create_from_file(photo)
w, h = image.width, image.height
with FaceLandmarker.create_from_options(FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model), num_faces=4)) as marker:
    faces = marker.detect(image).face_landmarks
if faces:
    def width(f):
        xs = [p.x for p in f]
        return max(xs) - min(xs)
    f = max(faces, key=width)
    # 468 and 473 are the centres of the two irises.
    a, b = f[468], f[473]
    ax, ay, bx, by = a.x * w, a.y * h, b.x * w, b.y * h
    print(f"{(ax + bx) / 2:.1f} {(ay + by) / 2:.1f} {((ax - bx) ** 2 + (ay - by) ** 2) ** 0.5:.1f}")
