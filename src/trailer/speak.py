"""Speaks narration lines with Kokoro (local, free) into one wav, each line trimmed of silence and separated by a short
gap, and says where each line sits in the file. Kokoro reads the same way every time, so lines spoken one by one
match each other (unlike a cloud voice, where one take per script is needed).

python -X utf8 speak.py <lines.json> <out.wav> [voice] [speed] -> {"file", "seconds", "lines": [{"text", "from", "to"}]}
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

root = Path(__file__).resolve().parents[2]
models = root / "tools" / "models"
lines = json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))
out = Path(sys.argv[2])
voice = sys.argv[3] if len(sys.argv) > 3 else "am_michael"
speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0

kokoro = Kokoro(str(models / "kokoro-v1.0.fp16.onnx"), str(models / "kokoro-voices-v1.0.bin"))
gap = 0.4
parts, placed, at = [], [], 0.0
sr = 24000
for text in lines:
    samples, sr = kokoro.create(text, voice=voice, speed=speed, lang="en-us")
    loud = np.where(np.abs(samples) > 0.01)[0]
    if len(loud):
        samples = samples[max(0, loud[0] - int(sr * 0.03)):loud[-1] + int(sr * 0.08)]
    seconds = len(samples) / sr
    placed.append({"text": text, "from": round(at, 3), "to": round(at + seconds, 3)})
    parts += [samples, np.zeros(int(sr * gap), np.float32)]
    at += seconds + gap
sf.write(str(out), np.concatenate(parts) if parts else np.zeros(1, np.float32), sr)
print(json.dumps({"file": str(out), "seconds": round(at, 3), "voice": voice, "lines": placed}))
