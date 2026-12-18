"""Renders a launch trailer from its film.json: shots on the music's beat grid, energy on every hit (white flash, shake
and RGB split on each beat after the drop, slams, A/B flicker, glitch), real soundbites under word-by-word captions,
sound effects, and a mix where the music ducks under the voice.

python -X utf8 render.py <film.json> <out.mp4> [draft]

Times: a number lands on the nearest beat ("exact": true keeps it), "drop" is the drop, [a, b, f] is part of the way
from beat a to beat b. Relative paths are read from the film's folder, then from the repo root.
"""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import look as L  # noqa: E402
import particles as P  # noqa: E402
import local as LC  # noqa: E402
import spot as SP  # noqa: E402

filmFile, outFile = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
draft = len(sys.argv) > 3 and sys.argv[3] == "draft"
spec = json.loads(filmFile.read_text(encoding="utf8"))
base = filmFile.parent
cache = L.root / "work" / "trailer" / "cache"
cache.mkdir(parents=True, exist_ok=True)


def find(p: str) -> Path:
    path = Path(p)
    if path.is_absolute():
        return path
    for d in (base, L.root):
        if (d / path).exists():
            return d / path
    raise SystemExit(f"missing file: {p}")


W, H = spec.get("size", [1920, 1080])
FPS = 15 if draft else spec.get("fps", 30)
lookSpec = dict(spec.get("look") or {})
for key in ("accent", "glow"):
    if spec.get(key):
        lookSpec[key] = spec[key]
L.configure(W, H, lookSpec)
LK = L.LOOK

music = spec["music"]
musicFile = find(music["file"])


def beatsOf(file: Path) -> list[float]:
    if music.get("beats"):
        return json.loads(find(music["beats"]).read_text())["beats"]
    key = cache / f"beats-{hashlib.sha1(str(file).encode()).hexdigest()[:12]}.json"
    if not key.exists():
        import librosa

        y, sr = librosa.load(str(file), sr=22050, mono=True)
        _, beats = librosa.beat.beat_track(y=y, sr=sr)
        key.write_text(json.dumps({"beats": [float(t) for t in librosa.frames_to_time(beats, sr=sr)]}))
    return json.loads(key.read_text())["beats"]


found = beatsOf(musicFile)
BEAT = float(np.median(np.diff(found)))
grid = [found[0] - BEAT * k for k in range(int(found[0] / BEAT) + 1, 0, -1)] + found + [found[-1] + BEAT * k for k in range(1, 64)]


def snap(t: float) -> float:
    return min(grid, key=lambda b: abs(b - t))


DROP = snap(music.get("drop", 0))
probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(musicFile)], capture_output=True, text=True).stdout.strip()
END = float(spec.get("seconds") or probe)


def when(v, exact: bool = False, shift: float = 0.0) -> float:
    if v == "drop":
        t = DROP
    elif v == "end":
        t = END
    elif isinstance(v, list):
        a, b, f = snap(v[0]), snap(v[1]), v[2]
        t = a + (b - a) * f
    else:
        t = float(v) if exact else snap(float(v))
    return t + shift


def video(path: Path, start: float, n: int, rate: float = 1.0) -> list[np.ndarray]:
    vf = f"setpts=PTS/{rate},fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.2f}", "-i", str(path), "-vf", vf, "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    size = W * H * 3
    frames = [np.frombuffer(raw[i * size:(i + 1) * size], np.uint8).reshape(H, W, 3) for i in range(len(raw) // size)]
    if not frames:
        raise SystemExit(f"no frames from {path} at {start}")
    while len(frames) < n:
        frames.append(frames[-1])
    return frames


def grade(f: np.ndarray, tint=None) -> np.ndarray:
    return L.toneArray(f, tint)


def pushOf(push, default: float) -> float:
    return (push if push is not None else default) * LK["push"]


def arr(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB"))


def slam(frames: list[np.ndarray], k: int = 6, start: float = 1.35) -> list[np.ndarray]:
    k = max(2, round(k * FPS / 30))
    out = []
    for i, f in enumerate(frames):
        if i >= k:
            out.append(f)
            continue
        p = 1 - (1 - i / k) ** 3
        z = start + (1 - start) * p
        img = Image.fromarray(f)
        w, h = W / z, H / z
        img = img.resize((W, H), Image.BILINEAR, box=((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2))
        out.append(np.asarray(img.filter(ImageFilter.GaussianBlur((1 - p) * 6))))
    return out


def pushed(img: np.ndarray, n: int, amount: float) -> list[np.ndarray]:
    src = Image.fromarray(img)
    out = []
    for i in range(n):
        z = 1 + amount * i / max(1, n - 1)
        w, h = W / z, H / z
        out.append(np.asarray(src.resize((W, H), Image.BILINEAR, box=((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2))))
    return out


def held(img: Image.Image, n: int, amount: float) -> list[np.ndarray]:
    return pushed(arr(img), n, amount)


def overlayWord(frames: list[np.ndarray], text: str, accent) -> list[np.ndarray]:
    card = arr(L.word(text, accent)).astype(np.int16)
    mask = (card.max(axis=2) > 120)[..., None]
    return slam([np.where(mask, card.astype(np.uint8), (f.astype(np.float32) * 0.35).astype(np.uint8)) for f in frames])


def photo(s: dict) -> Image.Image:
    return Image.open(find(s["src"])).convert("RGB")


def frames(s: dict, n: int) -> list[np.ndarray]:
    fs = shotFrames(s, n)
    return [P.tags(f, s["tag"]) for f in fs] if s.get("tag") else fs


def shape(s: dict):
    v = s.get("shape") or s.get("src")
    return v if v in ("keyhole", "play", "circle") else find(v)


def shotFrames(s: dict, n: int) -> list[np.ndarray]:
    kind = s["kind"]
    push = s.get("push")
    if kind == "video":
        fs = video(find(s["src"]), s.get("from", 0), n, s.get("rate", 1.0))
        fs = [grade(f, s.get("tint")) for f in fs] if s.get("grade", True) else fs
        return overlayWord(fs, s["word"], s.get("accent")) if s.get("word") else fs
    if kind == "photo":
        return held(L.macro(photo(s), tuple(s.get("focus", [0.5, 0.5])), s.get("zoom", 1.0), s.get("tint"), s.get("said", "")), n, pushOf(push, 0.15))
    if kind == "portrait":
        return held(L.portrait(find(s["src"]), s.get("said", "")), n, pushOf(push, 0.06))
    if kind == "text":
        return held(L.black(s["text"], s.get("size", 46)), n, pushOf(push, 0.04))
    if kind == "number":
        return held(L.number(s["text"], photo(s), s.get("note", "")), n, pushOf(push, 0.08))
    if kind == "word":
        under = L.macro(photo(s)) if s.get("src") else None
        out = held(L.word(s["text"], s.get("accent"), under), n, pushOf(push, 0.04))
        return slam(out)
    if kind == "chrome":
        return slam(held(L.chrome(s["text"], s.get("size", 560)), n, pushOf(push, 0.12)), 5, 1.6)
    if kind == "prompt":
        text = s["text"]
        return [arr(L.prompt(text, min(len(text), round(len(text) * i / (n * 0.7))), s.get("hint", "Search anything"))) for i in range(n)]
    if kind == "cart":
        return [arr(L.cart(s["item"], s["qty"], s.get("button", "Place order"), s.get("done", "Order placed"), i / n)) for i in range(n)]
    if kind == "dock":
        return held(L.dock([find(p) for p in s["logos"]], s.get("pick", 0)), n, pushOf(push, 0.04))
    if kind == "radar":
        found = s.get("found", 6)
        return [arr(L.radar(min(found, i * (found + 2) // n), s.get("label", ""))) for i in range(n)]
    if kind == "headline":
        return held(L.headline(s["kicker"], s["lines"], s["source"], s.get("mark", -1)), n, pushOf(push, 0.06))
    if kind == "pair":
        under = L.macro(photo(s), zoom=s.get("zoom", 1.2)) if s.get("src") else None
        return held(L.pair(s["plain"], s["italic"], under), n, pushOf(push, 0.05))
    if kind == "crt":
        src = video(find(s["src"]), s.get("from", 0.3), n)
        return [arr(L.crt(Image.fromarray(f), s.get("said", ""), tuple(s.get("focus", [0.5, 0.4])))) for f in src]
    if kind == "flicker":
        a, b = frames(s["a"], n), frames(s["b"], n)
        every = max(1, round(s.get("every", 1) * FPS / 30))
        return [a[i] if (i // every) % 2 == 0 else b[i] for i in range(n)]
    if kind == "glitch":
        return held(L.glitch(L.macro(photo(s), zoom=s.get("zoom", 1.6)), tuple(s.get("colour", [230, 20, 30]))), n, pushOf(push, 0.04))
    if kind == "logo":
        return held(L.logo(find(s["src"]), s.get("height", 120)), n, pushOf(push, 0.03))
    if kind == "smear":
        return held(L.smear(s["text"]), n, pushOf(push, 0.03))
    if kind == "dots":
        return P.dots(n, shape(s), s.get("size", 0.42), s.get("world", True), s.get("word", ""), s.get("scramble", ""), s.get("outline", True))
    if kind == "converge":
        return P.converge(n, shape(s), s.get("size", 0.2))
    if kind == "mosaic":
        # "photos": "shots" fills the logo with stills from the film's own footage and photos.
        paths = [x["src"] for x in spec["shots"] if x["kind"] == "video" and x.get("src")] if s["photos"] == "shots" else s["photos"]
        stills = [L.frameAt(find(p), t) for p in paths if p.endswith(".mp4") for t in (0.5, 1.5, 2.5)] + [Image.open(find(p)).convert("RGB") for p in paths if not p.endswith(".mp4")]
        # Kept in colour, like the reference: the only colour photos in a black-and-white film.
        return P.mosaic(n, shape(s), stills, s.get("size", 0.26))
    if kind == "globe":
        return P.globe(n, s.get("tint"), s.get("size", 0.62))
    if kind == "spot":
        return SP.scene(s, n, find, spec.get("data", {}))
    if kind == "citymap":
        return LC.citymap(n, find(s["streets"]), find(s["points"]), s.get("query", []), s.get("chips", []), s.get("count", [0, 0]), s.get("label", ""),
                          s.get("keep"), s.get("reveal", False), s.get("zoom", 1.0), s.get("pushMap", 0.06), s.get("centre"))
    if kind == "bizcard":
        return LC.bizcard(n, find(s["streets"]), s["name"], s.get("kicker", ""), s["rows"], s.get("note", ""), s.get("centre"))
    if kind == "titleglobe":
        return LC.titleglobe(n, s.get("kicker", ""), s["title"], s.get("tint"), s.get("size", 0.9))
    if kind == "endcard":
        return P.endcard(n, find(s["src"]), s["name"], s.get("height", 40), s.get("paper", False), s.get("sub", ""))
    raise SystemExit(f"unknown shot kind: {kind}")


shots = sorted(({**s, "_at": when(s["at"], s.get("exact", False), s.get("shift", 0.0))} for s in spec["shots"]), key=lambda s: s["_at"])
if shots[0]["_at"] > 0.01:
    raise SystemExit("the first shot must start at 0")


def transcribe(src: Path, a: float, b: float) -> list[dict]:
    key = cache / f"words-{hashlib.sha1(f'{src}|{a}|{b}'.encode()).hexdigest()[:16]}.json"
    if not key.exists():
        from faster_whisper import WhisperModel

        wav = cache / "line.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.2f}", "-t", f"{b - a:.2f}", "-i", str(src), "-ac", "1", "-ar", "16000", str(wav)], check=True)
        segs, _ = WhisperModel("small.en", device="cpu", compute_type="int8").transcribe(str(wav), word_timestamps=True)
        key.write_text(json.dumps([{"w": w.word.strip(), "s": a + w.start} for s in segs for w in (s.words or [])]))
    return json.loads(key.read_text())


allWords = [w for r in json.loads(find(spec["words"]).read_text(encoding="utf8")) for w in r["words"]] if spec.get("words") else None
lines = []
for ln in spec.get("lines", []):
    src = find(ln["src"])
    a, b = ln["from"], ln["to"]
    if ln.get("words"):
        said = ln["words"]
    elif ln.get("text"):
        # A line we wrote (a generated narrator): time its words by their length across the line.
        ws = ln["text"].split()
        weights = np.cumsum([0] + [len(w) + 1 for w in ws])
        said = [{"w": w, "s": a + (b - a) * weights[i] / weights[-1]} for i, w in enumerate(ws)]
    else:
        said = [w for w in allWords if a <= w["s"] < b] if allWords is not None else transcribe(src, a, b)
    lines.append({"at": when(ln["at"], ln.get("exact", False), ln.get("shift", 0.05)), "src": src, "a": a, "b": b, "gain": ln.get("gain", 1.5), "words": said, "caption": ln.get("caption", True)})


def captionAt(t: float) -> str:
    for ln in lines:
        if ln["caption"] and ln["at"] <= t <= ln["at"] + (ln["b"] - ln["a"]) + 0.4:
            return " ".join(w["w"] for w in ln["words"] if w["s"] - ln["a"] <= t - ln["at"])
    return ""


hits = [when(h, True) for h in spec.get("hits", [0, "drop", shots[-1]["at"]])]
if not LK.get("openFlash", True):
    hits = [h for h in hits if h > 0.01]
shakeFrom, shakeTo = (when(x) for x in spec.get("shake", ["drop", "end"]))
beatsInShake = [b for b in grid if shakeFrom <= b < shakeTo]
def cutLength(mode: str) -> int:
    if mode == "dissolve":
        return max(2, round(0.4 * FPS))
    return max(2, round((0.2 if mode == "smear" else 0.13) * FPS)) if mode in ("whip", "flash", "smear") else 0


def cut(f: np.ndarray, k: int, mode: str) -> np.ndarray:
    """The first frames of a shot: a whip pan in from the side, a white flash, or a smear (the picture blown out and
    dragged sideways in torn bands, settling into place)."""
    p = (k + 1) / cutLength(mode)
    if mode == "smear":
        e = (1 - p) ** 1.5
        g = np.random.default_rng(k)
        img = Image.fromarray(np.clip(f, 0, 255).astype(np.uint8))
        small = img.resize((max(8, int(W * (0.05 + 0.95 * (1 - e)))), H), Image.BILINEAR).resize((W, H), Image.BILINEAR)
        out = np.asarray(small).astype(np.int16)
        for _ in range(int(14 * e)):
            y = int(g.integers(0, H - 40))
            hgt = int(g.integers(8, 90))
            out[y:y + hgt] = np.roll(out[y:y + hgt], int(g.integers(-W // 4, W // 4)), axis=1)
        return out + int(235 * e)
    if mode == "flash":
        return f + int(220 * (1 - p))
    shift = int(W * 0.3 * (1 - p) ** 2)
    if not shift:
        return f
    step = max(1, shift // 6)
    return (sum(np.roll(f, shift - j * step, axis=1).astype(np.int32) for j in range(6)) // 6).astype(np.int16)


if len(sys.argv) > 3 and sys.argv[3] == "frames":
    # Style frames: the same few shots in every look, one row per look, so a look is chosen before anything renders.
    looks = json.loads(Path(sys.argv[4]).read_text(encoding="utf8"))
    dropShot = next((s for s in shots if s["kind"] == "chrome"), None)
    picks = [shots[0]] + ([dropShot] if dropShot else [])
    for kinds in (("word", "number", "pair", "headline"), ("text", "prompt"), ("video", "photo", "crt", "portrait")):
        pick = next((s for s in shots if s["kind"] in kinds and s not in picks and s is not shots[0]), None) or next((s for s in shots if s["kind"] == "video" and s.get("word") and s not in picks), None)
        if pick:
            picks.append(pick)
    picks = picks[:5]
    tw, th = 576, 324
    board = Image.new("RGB", (tw * len(picks) + 200, th * len(looks)), (18, 18, 18))
    bd = ImageDraw.Draw(board)
    for row, entry in enumerate(looks):
        over = dict(entry["look"])
        for key in ("accent", "glow"):
            if spec.get(key):
                over[key] = spec[key]
        L.configure(W, H, over)
        LK = L.LOOK
        bd.text((20, row * th + th / 2), entry["name"], font=L.font(str(L.fonts / "Inter-Bold.ttf"), 34), fill=(235, 235, 235), anchor="lm")
        for col, s in enumerate(picks):
            fr = frames(s, 12)[8].astype(np.int16)
            if LK["letterbox"]:
                bar = max(0, int((H - W / LK["letterbox"]) / 2))
                fr[:bar] = 0
                fr[H - bar:] = 0
            fr = np.clip(fr, 0, 255).astype(np.uint8)
            board.paste(Image.fromarray(fr).resize((tw, th), Image.LANCZOS), (200 + col * tw, row * th))
    outFile.parent.mkdir(parents=True, exist_ok=True)
    board.save(outFile)
    print(json.dumps({"board": str(outFile), "looks": [l["name"] for l in looks], "shots": [s["kind"] for s in picks]}))
    sys.exit(0)

work = cache / f"render-{outFile.stem}"
work.mkdir(parents=True, exist_ok=True)
picture = work / "picture.mp4"
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast" if draft else "medium", "-crf", "20" if draft else "15", "-pix_fmt", "yuv420p", str(picture)], stdin=subprocess.PIPE)
rng = np.random.default_rng(7)
grainFrames = [rng.normal(0, LK["grain"], (H, W, 1)).astype(np.int16) for _ in range(6)]
captionCache: dict[str, np.ndarray] = {}
done = 0
prevLast = None   # the previous shot's last frame, for dissolves
for i, s in enumerate(shots):
    stop = shots[i + 1]["_at"] if i + 1 < len(shots) else END
    n = round(stop * FPS) - done
    if n <= 0:
        continue
    fs = frames(s, n)
    nextLast = fs[-1].astype(np.int16)
    for k in range(n):
        t = (done + k) / FPS
        f = fs[k].astype(np.int16)
        mode = s.get("cut", LK["transition"])
        if i > 0 and k < cutLength(mode):
            if mode == "dissolve":
                if prevLast is not None:
                    a = (k + 1) / cutLength(mode)
                    f = (prevLast * (1 - a) + f * a).astype(np.int16)
            else:
                f = cut(f, k, mode)
        since = min([t - b for b in beatsInShake if 0 <= t - b < 0.15] or [9])
        if since < 0.15:
            e = 1 - since / 0.15
            dx, dy = int(rng.integers(-22, 23) * e * LK["shake"]), int(rng.integers(-14, 15) * e * LK["shake"])
            f = np.roll(f, (dy, dx), axis=(0, 1))
            sh = int(LK["split"] * e)
            if sh:
                f[..., 0] = np.roll(f[..., 0], sh, axis=1)
                f[..., 2] = np.roll(f[..., 2], -sh, axis=1)
            if LK["beatGlitch"] and e > 0.4:
                for b in range(6):
                    y = int(rng.integers(0, H - 60))
                    f[y:y + 30 + b * 6] = np.roll(f[y:y + 30 + b * 6], int(rng.integers(-120, 121)), axis=1)
            f = f + int(60 * e * min(1.0, LK["shake"]))
        flash = min([t - h for h in hits if 0 <= t - h < 0.1] or [9])
        if flash < 0.1 and LK["flash"] != "none":
            p = 1 - flash / 0.1
            f = (f * (1 - p) + np.array(L.ACCENT, np.int16) * p).astype(np.int16) if LK["flash"] == "accent" else f + int(255 * p)
        if LK["letterbox"]:
            bar = max(0, int((H - W / LK["letterbox"]) / 2))
            f[:bar] = 0
            f[H - bar:] = 0
        said = captionAt(t)
        if said:
            if said not in captionCache:
                c = Image.new("RGB", (W, 80), 0)
                cs = LK["captions"]
                ImageDraw.Draw(c).text((W / 2, 40), said.upper() if cs["upper"] else said, font=L.font(L.face("sans"), cs["size"]), fill=L.rgb(cs["colour"]), anchor="mm")
                captionCache[said] = np.asarray(c).astype(np.int16)
            y0 = int(H * LK["captions"]["y"]) - 40
            band = captionCache[said]
            f[y0:y0 + 80] = np.where(band.max(axis=2, keepdims=True) > 40, band, f[y0:y0 + 80])
        f = f + grainFrames[(done + k) % len(grainFrames)]
        ff.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
    done += n
    prevLast = nextLast
    print(f"shot {i + 1:2d}/{len(shots)} {s['_at']:6.2f} {s['kind']}", file=sys.stderr, flush=True)
ff.stdin.close()
ff.wait()

inputs = ["-i", str(musicFile)]
chains = [f"[0]aresample=48000,volume={music.get('gain', 0.85)},apad=whole_dur={END:.3f}[m0]"]
for k, ln in enumerate(lines):
    inputs += ["-ss", f"{ln['a']:.2f}", "-t", f"{ln['b'] - ln['a']:.2f}", "-i", str(ln["src"])]
    ms = round(ln["at"] * 1000)
    chains.append(f"[{k + 1}]aresample=48000,highpass=f=90,acompressor=threshold=-20dB:ratio=3:makeup=4,afade=t=in:d=0.03,afade=t=out:st={ln['b'] - ln['a'] - 0.08:.2f}:d=0.08,adelay={ms}|{ms},volume={ln['gain']},asplit=2[v{k}][k{k}]")
fx = spec.get("fx", [])
first = len(lines) + 1
for j, e in enumerate(fx):
    dur = e.get("seconds", 6)
    inputs += ["-t", str(dur), "-i", str(find(e["src"]))]
    ms = max(0, round(when(e["at"], e.get("exact", False), e.get("shift", 0.0)) * 1000))
    chains.append(f"[{first + j}]aresample=48000,afade=t=out:st={max(0.05, dur - 0.15)}:d=0.15,adelay={ms}|{ms},volume={e.get('gain', 0.5)}[f{j}]")
mix = "[m0]"
if lines:
    chains.append(f"{''.join(f'[k{k}]' for k in range(len(lines)))}amix=inputs={len(lines)}:normalize=0,apad=whole_dur={END:.3f}[key]")
    chains.append("[m0][key]sidechaincompress=threshold=0.05:ratio=4:attack=15:release=300[m]")
    mix = "[m]"
mixIn = mix + "".join(f"[v{k}]" for k in range(len(lines))) + "".join(f"[f{j}]" for j in range(len(fx)))
chains.append(f"{mixIn}amix=inputs={1 + len(lines) + len(fx)}:normalize=0:duration=first,alimiter=limit=0.8:attack=5:release=80:level=false[out]")
mixFile = work / "mix.wav"
subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(chains), "-map", "[out]", "-t", f"{END:.3f}", str(mixFile)], check=True)
outFile.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(picture), "-i", str(mixFile), "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", str(outFile)], check=True)
print(json.dumps({"video": str(outFile), "seconds": END, "shots": len(shots), "beat": round(BEAT, 4), "drop": round(DROP, 3), "lines": len(lines)}))
