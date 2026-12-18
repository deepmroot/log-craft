"""Measures one reference video for `log-craft study`: picture (colour, palette, letterbox, faces and shot size,
motion), sound (tempo, beats, onsets, energy, loudness) and voice (words per minute, how much of it is speech).

python -X utf8 measure.py <video> <out.json> <cuts.json> <seconds> [--no-voice]
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

video, out, cuts_file, limit = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
with_voice = "--no-voice" not in sys.argv
cuts = json.loads(Path(cuts_file).read_text())


def picture():
    cap = cv2.VideoCapture(video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    step = max(1, round(fps / 2))
    faces = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    lum, contrast, sat, motion, bars, sizes, xs, samples = [], [], [], [], [], [], [], []
    hues = np.zeros(12)
    colourful = 0
    total = 0
    prev = None
    n = 0
    while True:
        ok = cap.grab()
        if not ok or n / fps > limit:
            break
        if n % step:
            n += 1
            continue
        ok, frame = cap.retrieve()
        n += 1
        if not ok:
            break
        h0, w0 = frame.shape[:2]
        small = cv2.resize(frame, (320, max(1, round(320 * h0 / w0))))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        rows = gray.mean(axis=1)
        top = int(np.argmax(rows > 14)) if (rows > 14).any() else 0
        bottom = int(np.argmax(rows[::-1] > 14)) if (rows > 14).any() else 0
        bars.append(min(top, bottom) / len(rows))
        body = small[top: len(rows) - bottom] if len(rows) - bottom - top > 20 else small
        g = cv2.cvtColor(body, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(body, cv2.COLOR_BGR2HSV)
        lum.append(float(g.mean()))
        contrast.append(float(g.std()))
        sat.append(float(hsv[..., 1].mean() / 255))
        vivid = (hsv[..., 1] > 64) & (hsv[..., 2] > 50)
        colourful += int(vivid.sum())
        total += vivid.size
        if vivid.any():
            hues += np.histogram(hsv[..., 0][vivid], bins=12, range=(0, 180))[0]
        samples.append(body.reshape(-1, 3)[::37])
        if prev is not None and prev.shape == g.shape:
            motion.append(float(np.abs(g.astype(np.int16) - prev.astype(np.int16)).mean()))
        prev = g
        big = cv2.resize(frame, (640, max(1, round(640 * h0 / w0))))
        found = faces.detectMultiScale(cv2.cvtColor(big, cv2.COLOR_BGR2GRAY), 1.15, 6, minSize=(24, 24))
        content = big.shape[0] * (1 - 2 * bars[-1])
        if len(found):
            x, y, w, h = max(found, key=lambda f: f[2] * f[3])
            sizes.append(h / content)
            xs.append((x + w / 2) / big.shape[1])
        else:
            sizes.append(0.0)
    cap.release()
    pixels = np.concatenate(samples).astype(np.float32)
    k = 6
    _, labels, centres = cv2.kmeans(pixels, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    share = np.bincount(labels.ravel(), minlength=k) / len(labels)
    palette = sorted(({"hex": "#%02x%02x%02x" % tuple(int(c) for c in centre[::-1]), "share": round(float(s), 3)} for centre, s in zip(centres, share)), key=lambda p: -p["share"])
    hue_share = hues / max(1, hues.sum())
    names = ["red", "orange", "yellow", "lime", "green", "teal", "cyan", "azure", "blue", "violet", "magenta", "pink"]
    main_hues = [names[i] for i in np.argsort(-hue_share) if hue_share[i] > 0.1]
    sized = np.array(sizes)
    with_face = sized[sized > 0]

    def shot(s):
        return "extremeClose" if s > 0.45 else "close" if s > 0.25 else "medium" if s > 0.12 else "wide"

    shots = {name: round(float(np.mean([shot(s) == name for s in with_face])), 3) if len(with_face) else 0.0 for name in ["wide", "medium", "close", "extremeClose"]}
    xs_a = np.array(xs)
    return {
        "brightness": round(float(np.median(lum)), 1),
        "key": "low" if np.median(lum) < 70 else "high" if np.median(lum) > 150 else "mid",
        "contrast": round(float(np.median(contrast)), 1),
        "saturation": round(float(np.median(sat)), 3),
        "colourfulShare": round(colourful / max(1, total), 3),
        "mainHues": main_hues,
        "palette": palette,
        "letterbox": round(float(np.median(bars)), 3),
        "faceShare": round(float(np.mean(sized > 0)), 3),
        "shotSizes": shots,
        "subjectX": {"left": round(float(np.mean(xs_a < 0.4)), 3), "centre": round(float(np.mean((xs_a >= 0.4) & (xs_a <= 0.6))), 3), "right": round(float(np.mean(xs_a > 0.6)), 3)} if len(xs_a) else None,
        "motion": round(float(np.median(motion)), 2) if motion else 0.0,
    }


def sound(wav):
    import librosa

    y, sr = librosa.load(wav, sr=22050, mono=True)
    if not len(y) or float(np.abs(y).max()) < 1e-4:
        return None
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
    beat_times = librosa.frames_to_time(beats, sr=sr)
    onsets = librosa.onset.onset_detect(y=y, sr=sr, units="time")
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=512)[0]
    db = 20 * np.log10(np.maximum(rms, 1e-6))
    parts = np.array_split(rms, 10)
    curve = [float(p.mean()) for p in parts]
    peak = max(curve) or 1
    on_beat = None
    if len(cuts) and len(beat_times):
        d = np.array([np.min(np.abs(beat_times - c)) for c in cuts])
        on_beat = round(float(np.mean(d < 0.08)), 3)
    lufs = None
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", wav, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    if m:
        lufs = float(m[-1])
    return {
        "tempo": round(float(np.atleast_1d(tempo)[0]), 1),
        "onsetsPerSecond": round(len(onsets) / (len(y) / sr), 2),
        "cutsOnBeat": on_beat,
        "loudness": lufs,
        "silentShare": round(float(np.mean(db < -45)), 3),
        "energyCurve": [round(c / peak, 2) for c in curve],
    }


def voice(wav, seconds):
    from faster_whisper import WhisperModel

    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(wav, vad_filter=True, word_timestamps=True)
    words, spoken, first, text = 0, 0.0, None, []
    for s in segments:
        n = len(s.words or [])
        if not n:
            continue
        words += n
        spoken += s.end - s.start
        first = s.start if first is None else first
        text.append(s.text.strip())
    return {
        "words": words,
        "wordsPerMinute": round(words / (spoken / 60), 1) if spoken else 0,
        "speechShare": round(spoken / max(seconds, 1), 3),
        "firstWordAt": round(first, 2) if first is not None else None,
        "transcript": " ".join(text)[:4000],
    }


result = {"picture": picture(), "sound": None, "voice": None}
with tempfile.TemporaryDirectory() as tmp:
    wav = str(Path(tmp) / "a.wav")
    got = subprocess.run(["ffmpeg", "-v", "error", "-y", "-t", str(limit), "-i", video, "-vn", "-ac", "1", "-ar", "22050", wav], capture_output=True)
    if got.returncode == 0 and Path(wav).exists():
        result["sound"] = sound(wav)
        if with_voice and result["sound"]:
            result["voice"] = voice(wav, limit)
Path(out).write_text(json.dumps(result, indent=1))
