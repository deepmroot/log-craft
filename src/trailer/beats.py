"""Finds a track's beats, its tempo and its drop (the biggest jump in loudness after the intro).

python -X utf8 beats.py <music> -> {"seconds", "beat", "beats": [...], "drop"}
"""

import json
import sys

import librosa
import numpy as np

y, sr = librosa.load(sys.argv[1], sr=22050, mono=True)
seconds = len(y) / sr
_, frames = librosa.beat.beat_track(y=y, sr=sr)
beats = [float(t) for t in librosa.frames_to_time(frames, sr=sr)]
beat = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5

# Loudness in quarter-second steps; the drop is where the next 2 s are loudest compared with the 2 s before.
hop = int(sr * 0.25)
rms = librosa.feature.rms(y=y, frame_length=hop * 2, hop_length=hop)[0]
win = 8
drop = None
best = 0.0
for i in range(win, len(rms) - win):
    t = i * 0.25
    if t < seconds * 0.15 or t > seconds * 0.85:
        continue
    rise = float(rms[i:i + win].mean() / max(1e-6, float(rms[i - win:i].mean())))
    if rise > best:
        best, drop = rise, t
if drop is not None and beats:
    drop = min(beats, key=lambda b: abs(b - drop))
print(json.dumps({"seconds": round(seconds, 3), "beat": round(beat, 4), "beats": [round(b, 4) for b in beats], "drop": drop, "rise": round(best, 2)}))
