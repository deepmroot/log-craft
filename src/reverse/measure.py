"""Measures a video for `log-craft reverse` and `compare`: its shots (hard cuts, and the transitions between them:
flashes, smears and dissolves), the music's beat, and each shot's light and colour. Writes one still per shot and a
labelled board, then prints the measurements as JSON.

python -X utf8 measure.py <video> <outDir>
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

video, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
(out / "shots").mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[2]

probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate", "-of", "json", str(video)], capture_output=True, text=True, check=True).stdout)
vs = next(s for s in probe["streams"] if s["codec_type"] == "video")
num, den = (int(x) for x in vs["r_frame_rate"].split("/"))
FPS = min(30.0, num / max(1, den))
DUR = float(probe["format"]["duration"])
hasAudio = any(s["codec_type"] == "audio" for s in probe["streams"])

# Every frame at 96x54: enough to see cuts, light and colour, small enough to hold in memory.
w, h = 96, 54
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={FPS},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
frames = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32) / 255
n = len(frames)
grey = frames.mean(axis=3)
light = grey.mean(axis=(1, 2))
chroma = frames.max(axis=3) - frames.min(axis=3)
sat = chroma.mean(axis=(1, 2))
# A frame "has colour" when at least 5% of it is clearly coloured; averages hide colour under letterbox and shadow.
coloured = (chroma > 0.15).mean(axis=(1, 2)) > 0.05

# Change between frames: pixel difference plus histogram difference, so a pan isn't a cut but a new picture is.
pix = np.abs(np.diff(grey, axis=0)).mean(axis=(1, 2))
hists = np.stack([np.histogram(g, bins=16, range=(0, 1))[0] / g.size for g in grey])
hist = np.abs(np.diff(hists, axis=0)).sum(axis=1) / 2
change = np.concatenate([[0.0], 0.5 * pix / max(pix.max(), 1e-6) + 0.5 * hist])
local = np.array([np.median(change[max(0, i - 8):i + 9]) for i in range(n)])
isCut = (change > 0.18) & (change > local * 2.5)

# A run of changing frames is a transition, not several cuts: a flash if it goes white, a smear if it streaks.
shots, transitions = [], []
start, i = 0, 1
while i < n:
    if isCut[i]:
        j = i
        while j + 1 < n and isCut[j + 1]:
            j += 1
        if j > i or light[i] > 0.85:
            kind = "flash" if light[i:j + 1].max() > 0.85 else "smear"
            transitions.append({"at": round(i / FPS, 3), "seconds": round((j - i + 1) / FPS, 3), "kind": kind})
        if (i - start) / FPS >= 0.1:
            shots.append((start, i))
            start = j + 1 if j > i else i
        i = j + 1
    else:
        i += 1
shots.append((start, n))

# Slow changes (a fade, a dissolve, a logo forming) have no cut: split a shot where its picture has drifted far
# from how it began.
split = []
for a, b in shots:
    s = a
    for i in range(a + 1, b):
        if (i - s) / FPS >= 0.6 and np.abs(hists[i] - hists[s]).sum() / 2 > 0.3 and (b - i) / FPS >= 0.4:
            split.append((s, i))
            transitions.append({"at": round(i / FPS, 3), "seconds": 0, "kind": "dissolve"})
            s = i
    split.append((s, b))
shots = split

beat, beats = None, []
if hasAudio:
    wav = out / "audio.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vn", "-ac", "1", "-ar", "22050", str(wav)], check=True)
    r = subprocess.run([sys.executable, "-X", "utf8", str(root / "src" / "trailer" / "beats.py"), str(wav)], capture_output=True, text=True)
    if r.returncode == 0:
        b = json.loads(r.stdout.strip().splitlines()[-1])
        beat, beats = b["beat"], b["beats"]
        while beat and beat < 0.4:
            beats, beat = beats[::2], beat * 2


def stillAt(t: float) -> Image.Image:
    png = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=640:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
    from io import BytesIO

    return Image.open(BytesIO(png)).convert("RGB")


rows = []
for k, (a, b) in enumerate(shots):
    seg = slice(a, max(a + 1, b))
    mid = (a + b) / 2 / FPS
    # The still is the shot's brightest frame (a dark middle shows nothing); long shots get more stills, one
    # every 1.5 s, since a lot can happen without a cut.
    best = a + int(np.argmax(light[seg])) if b > a else a
    still = stillAt(min(best / FPS, DUR - 0.05))
    path = out / "shots" / f"{k + 1:02d}.png"
    still.save(path)
    keys = []
    for q, t in enumerate(np.arange(a / FPS + 1.5, b / FPS - 0.3, 1.5)):
        kp = out / "shots" / f"{k + 1:02d}-{q + 2}.png"
        stillAt(float(t)).save(kp)
        keys.append({"at": round(float(t), 3), "still": str(kp)})
    f = frames[seg]
    rows.append({
        "n": k + 1,
        "from": round(a / FPS, 3),
        "to": round(b / FPS, 3),
        "seconds": round((b - a) / FPS, 3),
        "beats": round((b - a) / FPS / beat * 2) / 2 if beat else None,
        "still": str(path),
        "keys": keys,
        "light": round(float(light[seg].mean()), 3),
        "saturation": round(float(sat[seg].mean()), 3),
        "dark": round(float((grey[seg] < 0.08).mean()), 3),
        "motion": round(float(np.abs(np.diff(grey[seg], axis=0)).mean()) if len(f) > 1 else 0.0, 4),
        "letterbox": bool((grey[seg][:, : h // 9].mean() < 0.03) and (grey[seg][:, -h // 9:].mean() < 0.03) and grey[seg][:, h // 4: -h // 4].mean() > 0.08),
    })

# The board: every shot's still with its number, time and length, six to a row.
tw, th = 320, 180
cols = 6
try:
    face = ImageFont.truetype(str(root / "assets" / "fonts" / "Inter-Regular.ttf"), 16)
except OSError:
    face = ImageFont.load_default()
tiles = [t for r in rows for t in [(r["still"], f"{r['n']:2d}  {r['from']:5.2f}s  {r['seconds']:.2f}s" + (f"  {r['beats']}b" if r["beats"] else ""))] + [(kk["still"], f"{r['n']:2d}  later, {kk['at']:5.2f}s") for kk in r["keys"]]]
board = Image.new("RGB", (tw * cols, (th + 28) * ((len(tiles) + cols - 1) // cols)), (14, 14, 14))
draw = ImageDraw.Draw(board)
for k, (still, text) in enumerate(tiles):
    x, y = (k % cols) * tw, (k // cols) * (th + 28)
    board.paste(Image.open(still).resize((tw, th)), (x, y))
    draw.text((x + 6, y + th + 5), text, font=face, fill=(220, 220, 220))
board.save(out / "board.png")

lengths = [r["seconds"] for r in rows]
summary = {
    "seconds": round(DUR, 3),
    "size": [vs["width"], vs["height"]],
    "shots": len(rows),
    "cutsPerMinute": round(60 * (len(rows) - 1) / DUR, 1),
    "medianShot": round(float(np.median(lengths)), 3),
    "shortShots": round(sum(1 for x in lengths if x < 0.5) / len(lengths), 2),
    "beat": beat,
    "bpm": round(60 / beat, 1) if beat else None,
    "light": round(float(light.mean()), 3),
    "saturation": round(float(sat.mean()), 3),
    "colourFrames": round(float(coloured.mean()), 2),
    "mono": bool(coloured.mean() < 0.25),
    "dark": round(float((grey < 0.08).mean()), 3),
    "letterbox": sum(r["letterbox"] for r in rows) > len(rows) / 2,
    "transitions": {k: sum(1 for t in transitions if t["kind"] == k) for k in ("flash", "smear", "dissolve")},
}
result = {"hasAudio": hasAudio, "video": str(video), "summary": summary, "shots": rows, "transitions": transitions, "beats": beats, "light": [round(float(x), 3) for x in light], "fps": FPS, "board": str(out / "board.png")}
(out / "measure.json").write_text(json.dumps(result, indent=1), encoding="utf8")
print(json.dumps({"board": str(out / "board.png"), "summary": summary}))
