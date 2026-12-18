"""Compute the optimal normalized horizontal center (0..1) of a video for smart reframing.

Samples up to 24 frames evenly across the video, prefers OpenCV face detections when present,
and falls back to Sobel edge-energy saliency center when no face is found.
Outputs JSON: {"width": W, "height": H, "cx": 0.5, "method": "face"|"saliency"|"center", "samples": N}
"""
import json
import sys
import cv2
import numpy as np


def analyze(video_path: str) -> dict:
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise SystemExit(f"could not open video: {video_path}")
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    step = max(1, total // 24)

    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    detector = cv2.CascadeClassifier(cascade_path)

    face_xs: list[float] = []
    sal_xs: list[float] = []
    samples = 0

    for idx in range(0, total, step):
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        samples += 1
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        small_w = 320
        scale = small_w / max(1, w)
        small = cv2.resize(gray, (small_w, max(1, int(h * scale))))

        faces = detector.detectMultiScale(small, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28))
        if len(faces) > 0:
            # Largest detected face wins
            fx, fy, fw, fh = max(faces, key=lambda r: r[2] * r[3])
            face_xs.append((fx + fw / 2.0) / small_w)
        else:
            gx = cv2.Sobel(small, cv2.CV_32F, 1, 0, ksize=3)
            gy = cv2.Sobel(small, cv2.CV_32F, 0, 1, ksize=3)
            mag = np.sqrt(gx * gx + gy * gy)
            col_energy = mag.sum(axis=0)
            s = float(col_energy.sum())
            if s > 1e-3:
                xs = np.linspace(0.0, 1.0, small_w)
                sal_xs.append(float((col_energy * xs).sum() / s))

    cap.release()
    if face_xs:
        cx = float(np.median(face_xs))
        method = "face"
    elif sal_xs:
        cx = float(np.median(sal_xs))
        method = "saliency"
    else:
        cx = 0.5
        method = "center"
    cx = max(0.15, min(0.85, cx))
    return {"width": w, "height": h, "cx": round(cx, 4), "method": method, "samples": samples}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: track.py <video>")
    print(json.dumps(analyze(sys.argv[1])))
