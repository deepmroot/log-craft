"""Compare decoded pictures and measure.py's mono tracks on a shared timeline."""
import json
import sys
import wave
from pathlib import Path

import cv2
import numpy as np


def frames(video, times):
    cap = cv2.VideoCapture(video)
    fps = cap.get(cv2.CAP_PROP_FPS)
    last = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) - 1
    index = -1
    for t in times:
        target = min(last, int(t * fps))
        while index < target:
            if not cap.grab():
                raise ValueError(f"Cannot decode {video} at {t}s")
            index += 1
        ok, frame = cap.retrieve()
        if not ok:
            raise ValueError(f"Missing picture in {video} at {t}s")
        h, w = frame.shape[:2]
        scale = 480 / max(h, w)
        yield round(index / fps, 4), cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    cap.release()


def features(frame):
    small = cv2.resize(frame, (160, 90), interpolation=cv2.INTER_AREA)
    grey = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(np.float32)
    edges = cv2.magnitude(cv2.Sobel(grey, -1, 1, 0), cv2.Sobel(grey, -1, 0, 1))
    edges = cv2.GaussianBlur(edges, (5, 5), 1)
    # Soft histogram: split each channel between neighbouring bins.
    bins = cv2.resize(small, (64, 36), interpolation=cv2.INTER_AREA).reshape(-1, 3).astype(np.float32) / 51
    low = bins.astype(int)
    frac = bins - low
    palette = np.zeros(216)
    for offset in offsets:
        weights = np.where(offset, frac, 1 - frac).prod(axis=1)
        indices = np.minimum(low + offset, 5) @ [36, 6, 1]
        palette += np.bincount(indices, weights, minlength=216)
    return grey, edges, palette / len(bins)


def hasType(frame):
    # Look for a run of similarly sized, baseline-aligned outlines.
    grey = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    if np.ptp(grey) < 35:
        return False
    _, mask = cv2.threshold(grey, 0, 255, cv2.THRESH_OTSU)
    return letterRun(mask) or letterRun(255 - mask)


def letterRun(mask):
    boxes = cv2.connectedComponentsWithStats(mask)[2][1:]
    letters = sorted((x, y + h, h) for x, y, w, h, area in boxes
                     if 7 <= h <= 120 and 0.22 * h <= w <= 1.4 * h and 0.15 < area / (w * h) < 0.88)
    for i, (x, base, height) in enumerate(letters):
        count = 1
        for u, bottom, h in letters[i + 1:]:
            if u - x > 1.6 * height:
                break
            if u - x >= 0.2 * height and abs(bottom - base) <= 0.2 * height and abs(h - height) <= 0.35 * height:
                count += 1
                x = u
                if count >= 3:
                    return True
    return False


def overlap(a, b):
    return float(1 - np.abs(a - b).sum() / max(float(np.maximum(a, b).sum()), 1e-8))


def points(value):
    return round(100 * float(np.clip(value, 0, 1)))


def pictures(ref, ours, folder):
    ratio = ours["summary"]["seconds"] / ref["summary"]["seconds"]
    shots = ref["shots"]
    counts = [max(1, round(s["seconds"] * ref["fps"])) for s in shots]
    times = np.concatenate([s["from"] + (np.arange(n) + 0.5) * s["seconds"] / n for s, n in zip(shots, counts)])
    pairs = zip(frames(ref["video"], times), frames(ours["video"], times * ratio))
    for shot, count in zip(shots, counts):
        picture, colour, motion, text = [], [], [], []
        worst = float("inf")
        for i in range(count):
            (t, left), (u, right) = next(pairs)
            a, e, p = features(left)
            b, f, q = features(right)
            light = 1 - np.abs(a - b).mean() / 255
            picture.append(0.75 * overlap(e, f) + 0.25 * light)
            colour.append(np.minimum(p, q).sum())
            if i:
                motion.append([np.abs(a - prevA).mean(), np.abs(b - prevB).mean()])
            prevA, prevB = a, b
            if i % 3 == 0:
                text.append([hasType(left), hasType(right)])
            if picture[-1] < worst:
                worst = picture[-1]
                evidence = dict(referenceTime=t, remakeTime=u)
                stills = left, right
        for key, frame in zip(["reference", "remake"], stills):
            path = folder / f"{key}{shot['n']:03}.jpg"
            if not cv2.imwrite(str(path), frame):
                raise OSError(path)
            evidence[key] = path.parent.name + "/" + path.name
        types = np.array(text, dtype=float)
        yield dict(n=shot["n"], start=shot["from"], end=shot["to"], **evidence,
                   picture=points(np.mean(picture)), colour=points(np.mean(colour)),
                   motion=points(overlap(*(np.array(motion).T + 1))) if motion else None,
                   type=points(overlap(*types.T)) if types.any() else None,
                   typeFrames=types.sum(axis=0).astype(int).tolist())


def audio(folder, measured):
    path = folder / "audio.wav"
    if not measured.get("hasAudio", path.exists()):
        return None
    with wave.open(str(path)) as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), "<i2").astype(float) / 32768
    if not len(samples) or np.max(np.abs(samples)) < 1e-5:
        return None
    # 40 ms Hann windows every 20 ms at 22050 Hz.
    windows = np.lib.stride_tricks.sliding_window_view(np.pad(samples, 441), 882)[::441]
    rms = np.sqrt(np.mean(windows ** 2, axis=1))
    spectrum = np.abs(np.fft.rfft(windows * np.hanning(882)))
    centroid = (spectrum @ np.fft.rfftfreq(882, 1 / 22050)) / np.maximum(spectrum.sum(axis=1), 1e-8)
    flux = np.maximum(0, np.diff(spectrum, axis=0, prepend=0)).sum(axis=1)
    peaks = np.flatnonzero((flux > np.percentile(flux, 75)) & (flux > np.r_[0, flux[:-1]]) & (flux >= np.r_[flux[1:], 0]))
    return rms, centroid, peaks.tolist()


def sound(a, b):
    if a is None or b is None:
        return dict(referenceAudio=a is not None, remakeAudio=b is not None)
    x, c, peaks = a
    y, d, other = b
    size = max(len(x), len(y))
    def pad(values):
        return np.pad(values, (0, size - len(values)))
    return dict(referenceAudio=True, remakeAudio=True, loudness=points(overlap(pad(x), pad(y))),
                centroid=points(overlap(pad(c), pad(d))), referenceOnsets=peaks, remakeOnsets=other)


offsets = np.indices((2, 2, 2)).reshape(3, -1).T
root = Path(sys.argv[1])
folder = root / "ratingStills"
folder.mkdir(exist_ok=True)
dirs = [root / "compare" / key for key in ("reference", "ours")]
ref, ours = [json.loads((d / "measure.json").read_text(encoding="utf8")) for d in dirs]
print(json.dumps(dict(shots=list(pictures(ref, ours, folder)), sound=sound(audio(dirs[0], ref), audio(dirs[1], ours)))))
