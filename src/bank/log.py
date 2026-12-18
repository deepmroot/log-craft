"""Logs one clip for the footage bank: word-timed transcript, shots (faces, shot size, sharpness, motion, brightness),
sound (loudness, clipping), fillers and retakes, and the ranges worth keeping.

python -X utf8 log.py <clip> <out.json> <cuts.json>
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

clip, out, cuts_file = sys.argv[1], sys.argv[2], sys.argv[3]
cuts = json.loads(Path(cuts_file).read_text())
FILLERS = {"um", "uh", "erm", "er", "ah", "hmm", "mm", "like", "basically", "actually", "literally"}
HARD_FILLERS = {"um", "uh", "erm", "er", "ah", "hmm", "mm"}


def frames():
    cap = cv2.VideoCapture(clip)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    seconds = count / fps if count else 0
    faces = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    step = max(1, round(fps / 2))
    rows, prev, n = [], None, 0
    while cap.grab():
        if n % step:
            n += 1
            continue
        ok, frame = cap.retrieve()
        t = n / fps
        n += 1
        if not ok:
            break
        h0, w0 = frame.shape[:2]
        small = cv2.resize(frame, (640, max(1, round(640 * h0 / w0))))
        g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        found = faces.detectMultiScale(g, 1.15, 6, minSize=(24, 24))
        face = max(found, key=lambda f: f[2] * f[3]) if len(found) else None
        rows.append({
            "t": round(t, 2),
            "face": None if face is None else [round(float(face[0] + face[2] / 2) / small.shape[1], 3), round(float(face[1] + face[3] / 2) / small.shape[0], 3), round(float(face[3]) / small.shape[0], 3)],
            "sharp": float(cv2.Laplacian(g, cv2.CV_64F).var()),
            "bright": float(g.mean()),
            "motion": float(np.abs(g.astype(np.int16) - prev.astype(np.int16)).mean()) if prev is not None and prev.shape == g.shape else 0.0,
        })
        prev = g
    cap.release()
    return rows, seconds or (rows[-1]["t"] if rows else 0), w0 if rows else 0, h0 if rows else 0


def size_of(h):
    return "extremeClose" if h > 0.45 else "close" if h > 0.25 else "medium" if h > 0.12 else "wide"


def shots(rows, seconds):
    edges = [0.0] + [c for c in cuts if 0 < c < seconds] + [seconds]
    out = []
    for a, b in zip(edges, edges[1:]):
        part = [r for r in rows if a <= r["t"] < b]
        if not part:
            continue
        with_face = [r for r in part if r["face"]]
        h = float(np.median([r["face"][2] for r in with_face])) if with_face else 0.0
        out.append({
            "from": round(a, 2),
            "to": round(b, 2),
            "faceShare": round(len(with_face) / len(part), 2),
            "size": size_of(h) if with_face else "noFace",
            "faceAt": [round(float(np.median([r["face"][0] for r in with_face])), 3), round(float(np.median([r["face"][1] for r in with_face])), 3)] if with_face else None,
            "sharpness": round(float(np.median([r["sharp"] for r in part])), 1),
            "motion": round(float(np.median([r["motion"] for r in part])), 2),
            "brightness": round(float(np.median([r["bright"] for r in part])), 1),
        })
    return out


def sound(wav):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", wav, "-af", "ebur128=peak=true,astats=metadata=0", "-f", "null", "-"], capture_output=True, text=True)
    lufs = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    peak = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", r.stderr)
    clipped = re.findall(r"Number of clipped samples:\s+(\d+)", r.stderr) or re.findall(r"Peak count:\s+(\d+)", r.stderr)
    return {"loudness": float(lufs[-1]) if lufs else None, "truePeak": float(peak[-1]) if peak else None, "clipping": bool(peak and float(peak[-1]) > -0.1)}


def words_of(wav):
    from faster_whisper import WhisperModel

    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(wav, vad_filter=True, word_timestamps=True)
    out = []
    for s in segments:
        ws = [{"w": w.word.strip(), "from": round(w.start, 2), "to": round(w.end, 2), "p": round(w.probability, 2)} for w in (s.words or []) if w.word.strip()]
        if ws:
            out.append({"from": round(s.start, 2), "to": round(s.end, 2), "text": s.text.strip(), "words": ws})
    return out


def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower())


def takes(segs):
    """A segment is a retake when a later one, within 40 s, starts with the same three words: keep the last try."""
    retake = set()
    for i, s in enumerate(segs):
        head = [norm(w["w"]) for w in s["words"][:3]]
        if len(head) < 3:
            continue
        for j in range(i + 1, len(segs)):
            if segs[j]["from"] - s["to"] > 40:
                break
            if [norm(w["w"]) for w in segs[j]["words"][:3]] == head:
                retake.add(i)
                break
    return retake


def keep(segs, retake, seconds):
    """Ranges worth keeping: every segment that isn't a retake, cut around hard fillers, with 0.12 s handles."""
    ranges = []
    for i, s in enumerate(segs):
        if i in retake:
            continue
        a = s["words"][0]["from"]
        for k, w in enumerate(s["words"]):
            if norm(w["w"]) in HARD_FILLERS:
                if w["from"] - a > 0.3:
                    ranges.append([a, w["from"]])
                a = s["words"][k + 1]["from"] if k + 1 < len(s["words"]) else None
                if a is None:
                    break
        if a is not None and s["words"][-1]["to"] - a > 0.3:
            ranges.append([a, s["words"][-1]["to"]])
    padded = [[max(0, a - 0.12), min(seconds, b + 0.12)] for a, b in ranges]
    merged = []
    for a, b in padded:
        if merged and a - merged[-1][1] < 0.25:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    return [[round(a, 2), round(b, 2)] for a, b in merged]


rows, seconds, width, height = frames()
result = {"seconds": round(seconds, 2), "width": width, "height": height, "shots": shots(rows, seconds), "sound": None, "segments": [], "fillers": [], "retakes": [], "keep": []}
with tempfile.TemporaryDirectory() as tmp:
    wav = str(Path(tmp) / "a.wav")
    got = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", clip, "-vn", "-ac", "1", "-ar", "16000", wav], capture_output=True)
    if got.returncode == 0 and Path(wav).exists() and Path(wav).stat().st_size > 2000:
        result["sound"] = sound(wav)
        segs = words_of(wav)
        retake = takes(segs)
        result["segments"] = segs
        result["fillers"] = [{"w": w["w"], "at": w["from"]} for s in segs for w in s["words"] if norm(w["w"]) in FILLERS]
        result["retakes"] = sorted(retake)
        result["keep"] = keep(segs, retake, seconds)
Path(out).write_text(json.dumps(result, indent=1))
