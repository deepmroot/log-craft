"""Builds log-craft's free starter library into library/ and writes library/catalog.json, plus small previews into
site/public/library/ for the website.

Most assets are made here, from code (log-craft's own work, released CC0): film grain plates, dust and scratches,
light leaks, film burns, VHS tracking, TV static, a cream flash, a CRT mask, chalk scribbles and LUTs for the five
film stocks and the thermal look. A few come from public-domain or CC0 sources with their credit: a stained film
leader run-out (Internet Archive, public domain mark) and sound effects (Freesound through Openverse, CC0 only).

Run from the repo root:  tools/python/Scripts/python -X utf8 src/library/make.py [--only id,id] [--local]
"""
import json
import math
import os
import random
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "library"
# --local (what setup runs): nothing tracked by git changes, so a later `git pull` still works.
LOCAL = "--local" in sys.argv
PREV = LIB / "previews" if LOCAL else ROOT / "site" / "public" / "library"
CATALOG = LIB / ("catalog.local.json" if LOCAL else "catalog.json")
W, H, FPS = 1920, 1080, 24
UA = {"User-Agent": "log-craft/0.3 (open-source video tool)"}
FFMPEG = str(ROOT / "tools" / "ffmpeg" / "bin" / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg"))
if not Path(FFMPEG).exists():
    FFMPEG = "ffmpeg"
FX = ROOT / "fx" / "cli" / "target" / "release" / ("logcraft-fx.exe" if os.name == "nt" else "logcraft-fx")
OWN = {"licence": "CC0-1.0", "author": "log-craft", "source": "made from code by src/library/make.py"}
catalog: list[dict] = []


def encode(frames, dest: Path, w=W, h=H, fps=FPS, alpha=False):
    """Pipe RGB uint8 frames into an mp4 (or a ProRes 4444 .mov with alpha)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    pix = "rgba" if alpha else "rgb24"
    codec = ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"] if alpha else ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    p = subprocess.Popen([FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", pix, "-s", f"{w}x{h}", "-r", str(fps), "-i", "-", *codec, str(dest)], stdin=subprocess.PIPE)
    for f in frames:
        p.stdin.write(np.ascontiguousarray(f, dtype=np.uint8).tobytes())
    p.stdin.close()
    p.wait()


def preview(src: Path, key: str, still_at: float = 1.0, bg: str | None = None):
    """A 480 px muted loop and a still for the website."""
    PREV.mkdir(parents=True, exist_ok=True)
    vf = "scale=480:-2"
    if bg:  # show an overlay over a picture so you can see what it does
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(bg), "-i", str(src), "-filter_complex",
                        f"[0]scale=480:270,format=gbrp[a];[1]scale=480:270,format=gbrp[b];[a][b]blend=all_mode=screen,format=yuv420p", "-t", "4", "-c:v", "libx264", "-crf", "28", "-an",
                        "-movflags", "+faststart", str(PREV / f"{key}.mp4")], check=True)
    else:
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(src), "-vf", vf, "-t", "4", "-c:v", "libx264", "-crf", "28", "-pix_fmt", "yuv420p", "-an",
                        "-movflags", "+faststart", str(PREV / f"{key}.mp4")], check=True)
    subprocess.run([FFMPEG, "-v", "error", "-y", "-ss", str(still_at), "-i", str(PREV / f"{key}.mp4"), "-frames:v", "1", "-q:v", "4", str(PREV / f"{key}.jpg")], check=True)


def add(id, name, kind, file: Path, use, blend=None, extra=None, **credit):
    e = {"id": id, "name": name, "kind": kind, "file": file.relative_to(ROOT).as_posix(), "use": use, "tier": "free", **(credit or OWN)}
    if blend:
        e["blend"] = blend
    if (PREV / f"{id}.jpg").exists():
        e["preview"] = f"/library/{id}.jpg"
    if (PREV / f"{id}.mp4").exists():
        e["previewVideo"] = f"/library/{id}.mp4"
    if (PREV / f"{id}.mp3").exists():
        e["previewAudio"] = f"/library/{id}.mp3"
    e.update(extra or {})
    catalog.append(e)


# ---------- textures ----------

def grain_plate(size: float, amount: float, seed: int, secs=4.0):
    rng = np.random.default_rng(seed)
    n = int(secs * FPS)
    for _ in range(n):
        g = rng.normal(0, 1, (int(H / size) + 2, int(W / size) + 2)).astype(np.float32)
        img = Image.fromarray(np.clip(128 + g * 40 * amount, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
        a = np.asarray(img)
        yield np.repeat(a[..., None], 3, -1)


def dust(seed=3, secs=4.0):
    rng = random.Random(seed)
    for f in range(int(secs * FPS)):
        im = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(im)
        for _ in range(rng.randrange(4, 14)):
            x, y, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(1, 4.5)
            d.ellipse((x - r, y - r * rng.uniform(0.6, 1.3), x + r, y + r), fill=rng.randrange(140, 255))
        if rng.random() < 0.35:  # a hair
            x, y = rng.uniform(0, W), rng.uniform(0, H)
            pts = [(x + 40 * math.sin(k * 0.4 + f) + k * 6, y + k * 9) for k in range(rng.randrange(8, 20))]
            d.line(pts, fill=rng.randrange(120, 220), width=2)
        for _ in range(rng.randrange(0, 3)):  # vertical scratches that stay a few frames
            x = rng.uniform(0, W)
            d.line((x, 0, x + rng.uniform(-6, 6), H), fill=rng.randrange(60, 160), width=1)
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(0.7)))
        yield np.repeat(a[..., None], 3, -1)


def light_leak(colour, seed, secs=4.0):
    rng = np.random.default_rng(seed)
    n = int(secs * FPS)
    yy, xx = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32)
    blobs = [(rng.uniform(-0.3, 1.3), rng.uniform(0, 1), rng.uniform(0.25, 0.6), rng.uniform(-0.4, 0.4)) for _ in range(3)]
    for f in range(n):
        t = f / n
        acc = np.zeros_like(xx)
        for (bx, by, r, sp) in blobs:
            cx = (bx + sp * t) * W / 4
            cy = (by + 0.1 * math.sin(t * 6.28 + bx * 3)) * H / 4
            acc += np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * (r * W / 4) ** 2)))
        acc *= 0.6 + 0.4 * math.sin(t * math.pi) ** 0.5
        rgb = np.clip(acc[..., None] * np.array(colour)[None, None, :] * 255, 0, 255).astype(np.uint8)
        yield np.asarray(Image.fromarray(rgb).resize((W, H), Image.BICUBIC))


def via_fx(effect: str, args: list[str], dest: Path, secs: float, base="black"):
    """Run a log-craft fx over a plain plate (black or grey) to make an overlay."""
    n = int(secs * FPS)
    colour = {"black": (0, 0, 0), "grey": (110, 110, 110)}[base]
    plate = np.full((H, W, 3), colour, np.uint8).tobytes()
    dest.parent.mkdir(parents=True, exist_ok=True)
    enc = subprocess.Popen([FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(dest)], stdin=subprocess.PIPE)
    fx = subprocess.Popen([str(FX), effect, f"{W}x{H}", str(FPS), *args], stdin=subprocess.PIPE, stdout=enc.stdin)
    for _ in range(n):
        fx.stdin.write(plate)
    fx.stdin.close()
    fx.wait()
    enc.stdin.close()
    enc.wait()


def crt_mask(dest: Path):
    a = np.zeros((H, W, 4), np.uint8)
    for x in range(W):
        a[:, x, x % 3] = 255
    a[:, :, 3] = 60
    a[1::3, :, :3] = 0
    a[1::3, :, 3] = 110
    dest.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a, "RGBA").save(dest)


def scribble(kind: str, dest: Path, seed: int):
    rng = random.Random(seed)
    w, h = 1200, 500
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)

    def wob(pts, j=4):
        out = []
        for a, b in zip(pts, pts[1:]):
            n = max(2, int(math.dist(a, b) / 20))
            out += [(a[0] + (b[0] - a[0]) * k / n + rng.uniform(-j, j), a[1] + (b[1] - a[1]) * k / n + rng.uniform(-j, j)) for k in range(n)]
        return out + [pts[-1]]

    if kind == "underline":
        d.line(wob([(40, 300), (400, 285), (800, 305), (1160, 280)]), fill=255, width=14, joint="curve")
        d.line(wob([(160, 340), (700, 325), (1060, 338)]), fill=255, width=10, joint="curve")
    elif kind == "circle":
        pts = [(600 + 540 * math.cos(-0.3 + i / 40 * 6.6), 250 + 200 * math.sin(-0.3 + i / 40 * 6.6)) for i in range(41)]
        d.line(wob(pts, 5), fill=255, width=12, joint="curve")
    elif kind == "arrow":
        d.line(wob([(60, 380), (400, 300), (800, 230), (1100, 180)]), fill=255, width=14, joint="curve")
        d.line(wob([(980, 110), (1110, 178), (1000, 270)]), fill=255, width=14, joint="curve")
    elif kind == "box":
        d.line(wob([(40, 40), (1160, 30), (1170, 460), (30, 470), (34, 22)], 6), fill=255, width=12, joint="curve")
    elif kind == "star":
        pts = [(600 + 220 * math.sin(k * 4 * math.pi / 5), 250 - 220 * math.cos(k * 4 * math.pi / 5)) for k in range(6)]
        d.line(wob(pts, 5), fill=255, width=12, joint="curve")
    elif kind == "cross":
        d.line(wob([(200, 80), (1000, 420)]), fill=255, width=14)
        d.line(wob([(1000, 80), (200, 420)]), fill=255, width=14)
    tooth = Image.fromarray(((np.random.default_rng(seed).random((h, w)) > 0.3) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    alpha = ImageChops.multiply(m, tooth)
    out = Image.new("RGBA", (w, h), (242, 241, 234, 0))
    out.putalpha(alpha)
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest)
    pv = Image.new("RGB", (w, h), (7, 9, 12))
    pv.paste((242, 241, 234), (0, 0), alpha)
    PREV.mkdir(parents=True, exist_ok=True)
    pv.resize((480, 200)).save(PREV / f"scribble-{kind}.jpg", quality=86)


# ---------- LUTs ----------

def write_lut(dest: Path, fn, title: str, n=33):
    dest.parent.mkdir(parents=True, exist_ok=True)
    g = np.linspace(0, 1, n)
    with open(dest, "w", encoding="utf-8") as f:
        f.write(f'TITLE "{title}"\nLUT_3D_SIZE {n}\n')
        for b in g:
            for gg in g:
                for r in g:
                    o = fn(np.array([r, gg, b]))
                    f.write(f"{o[0]:.5f} {o[1]:.5f} {o[2]:.5f}\n")


def stock_fn(stock: dict):
    M = np.array(stock["matrix"]); C = [np.array(c) for c in stock["curves"]]; S = np.array(stock["saturation"])
    k33, k9 = np.linspace(0, 1, 33), np.linspace(0, 1, 9)

    def f(rgb):
        t = np.clip(M @ rgb, 0, 1)
        c = np.array([np.interp(t[i], k33, C[i]) for i in range(3)])
        y = c @ np.array([0.2126, 0.7152, 0.0722])
        return np.clip(y + np.interp(y, k9, S) * (c - y), 0, 1)
    return f


def thermal_fn(ramp):
    ramp = np.array(ramp)

    def f(rgb):
        t = (1 - float(rgb @ np.array([0.2126, 0.7152, 0.0722]))) * 4
        j = min(3, int(t)); u = t - j
        return ramp[j] * (1 - u) + ramp[j + 1] * u
    return f


def lut_preview(fn, key: str):
    src = ROOT / "work" / "projects" / "theQuestion" / "assets" / "dcCampus.jpg"
    if not src.exists():
        return
    im = np.asarray(Image.open(src).convert("RGB").resize((480, 270)), dtype=np.float32) / 255
    out = np.apply_along_axis(fn, 2, im)
    PREV.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(PREV / f"{key}.jpg", quality=86)


# ---------- public domain and CC0 ----------

def leader_stain():
    src = ROOT / "work" / "references" / "filmLeader" / "smpteLeaderFilmStained.mp4"
    if not src.exists():
        return None
    dest = LIB / "textures" / "leader-stain.mp4"
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([FFMPEG, "-v", "error", "-y", "-ss", "4.5", "-t", "5", "-i", str(src), "-vf", "scale=1920:1080", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-an", str(dest)], check=True)
    return dest


def sfx():
    queries = [("projector", "film projector"), ("tape", "vhs tape"), ("shutter", "camera shutter"), ("whoosh", "whoosh"), ("reel", "film reel"), ("static", "tv static")]
    got = []
    for key, q in queries:
        u = "https://api.openverse.org/v1/audio/?" + urllib.parse.urlencode({"q": q, "license": "cc0", "page_size": 20})
        try:
            res = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))["results"]
        except Exception as e:
            print("openverse", q, e)
            continue
        res = [r for r in res if r.get("duration") and 800 < r["duration"] < 25000 and r.get("url")]
        if not res:
            continue
        r = res[0]
        dest = LIB / "sfx" / f"{key}.mp3"
        dest.parent.mkdir(parents=True, exist_ok=True)
        raw = dest.with_suffix(".src")
        raw.write_bytes(urllib.request.urlopen(urllib.request.Request(r["url"], headers=UA), timeout=60).read())
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(raw), "-ac", "2", "-ar", "44100", "-b:a", "192k", str(dest)], check=True)
        raw.unlink()
        PREV.mkdir(parents=True, exist_ok=True)
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(dest), "-t", "6", "-b:a", "96k", str(PREV / f"sfx-{key}.mp3")], check=True)
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(dest), "-filter_complex", "showwavespic=s=480x120:colors=#f2f1ea", "-frames:v", "1", str(PREV / f"sfx-{key}.png")], check=True)
        got.append((key, r, dest))
    return got


def main():
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
    want = lambda k: only is None or k in only  # noqa: E731
    bg = ROOT / "site" / "public" / "media" / "madeByYouWide.mp4"

    for key, name, size, amt, seed in [("grain-35mm", "Film grain, 35mm (fine)", 1.2, 0.8, 1), ("grain-16mm", "Film grain, 16mm", 2.0, 1.0, 2), ("grain-8mm", "Film grain, 8mm (coarse)", 3.2, 1.25, 3)]:
        dest = LIB / "textures" / f"{key}.mp4"
        if want(key):
            encode(grain_plate(size, amt, seed), dest)
            preview(dest, key)
        add(key, name, "texture", dest, "Lay over footage, blend Overlay or Soft Light, 20-60%. Loops.", "overlay", {"format": "mp4 1920x1080 24 fps, 4 s loop"})

    dest = LIB / "textures" / "dust-scratches.mp4"
    if want("dust-scratches"):
        encode(dust(), dest)
        preview(dest, "dust-scratches")
    add("dust-scratches", "Dust, hairs and scratches", "texture", dest, "Over footage, blend Screen. Loops.", "screen", {"format": "mp4 1920x1080 24 fps, 4 s"})

    for key, name, colour, seed in [("leak-warm", "Light leak, warm", (1.0, 0.55, 0.22), 4), ("leak-teal", "Light leak, teal", (0.35, 0.85, 0.85), 5), ("leak-rose", "Light leak, rose", (1.0, 0.45, 0.6), 6)]:
        dest = LIB / "overlays" / f"{key}.mp4"
        if want(key):
            encode(light_leak(colour, seed), dest)
            preview(dest, key, 2.0, bg)
        add(key, name, "overlay", dest, "Over footage, blend Screen or Add.", "screen", {"format": "mp4 1920x1080 24 fps, 4 s"})

    if FX.exists():
        for key, name, args, secs in [
            ("burn-01", "Film burn 1", ["mode=0", "progress=0@0,100@1.5", "seed=3"], 1.5),
            ("burn-02", "Film burn 2", ["mode=0", "progress=0@0,100@2.0", "seed=11"], 2.0),
            ("vhs-tracking", "VHS tracking roll", ["mode=3", "progress=0@0,100@1.6"], 1.6),
            ("tv-static", "TV static burst", ["mode=4", "progress=0@0,100@0.8"], 0.8),
        ]:
            dest = LIB / "transitions" / f"{key}.mp4"
            if want(key):
                via_fx("transitions", args, dest, secs, "black")
                preview(dest, key, secs / 2, bg if key != "tv-static" else None)
            add(key, name, "transition", dest, "Put it on the cut, blend Screen (Normal for static).", "normal" if key == "tv-static" else "screen", {"format": f"mp4 1920x1080 24 fps, {secs} s"})

    dest = LIB / "transitions" / "flash-cream.mp4"
    if want("flash-cream"):
        def flash():
            for f in range(12):
                a = max(0.0, 1 - abs(f - 3) / 3.5)
                yield np.full((H, W, 3), [int(242 * a), int(238 * a), int(223 * a)], np.uint8)
        encode(flash(), dest)
        preview(dest, "flash-cream", 0.12)
    add("flash-cream", "Cream flash frame", "transition", dest, "On the cut, blend Add: the trailer flash.", "add", {"format": "mp4 1920x1080 24 fps, 0.5 s"})

    dest = LIB / "overlays" / "crt-mask.png"
    if want("crt-mask"):
        crt_mask(dest)
        Image.open(dest).convert("RGB").resize((480, 270)).save(PREV / "crt-mask.jpg")
    add("crt-mask", "CRT mask and scan lines", "overlay", dest, "Over the picture, blend Multiply or Overlay.", "multiply", {"format": "png 1920x1080 with alpha"})

    for kind in ["underline", "circle", "arrow", "box", "star", "cross"]:
        dest = LIB / "scribbles" / f"{kind}.png"
        if want("scribble-" + kind):
            scribble(kind, dest, hash(kind) % 1000)
        add(f"scribble-{kind}", f"Chalk {kind}", "scribble", dest, "Chalk stroke with alpha; animate a wipe to draw it on.", None, {"format": "png 1200x500 with alpha"})

    stocks = {"vision3-50d": "Daylight 50", "vision3-250d": "Daylight 250", "vision3-200t": "Tungsten 200", "vision3-500t": "Tungsten 500", "portra-400": "Portrait 400"}
    for key, name in stocks.items():
        data = json.load(open(ROOT / "fx" / "film" / "data" / f"{key}.json", encoding="utf-8"))
        fn = stock_fn(data)
        dest = LIB / "luts" / f"{key}.cube"
        if want("lut-" + key):
            write_lut(dest, fn, f"log-craft {name}")
            lut_preview(fn, f"lut-{key}")
        add(f"lut-{key}", f"Film stock: {name}", "lut", dest, "3D LUT (33 points), sRGB in and out. Any editor, or ffmpeg lut3d.", None, {"format": ".cube 33"})
    ramps = {"thermal-orange": [[0.05, 0, 0.08], [0.55, 0.05, 0.25], [0.95, 0.35, 0.05], [1, 0.8, 0.2], [1, 1, 0.85]], "thermal-green": [[0, 0.05, 0.1], [0.05, 0.35, 0.3], [0.2, 0.8, 0.3], [0.75, 1, 0.35], [0.95, 1, 0.85]]}
    for key, ramp in ramps.items():
        fn = thermal_fn(ramp)
        dest = LIB / "luts" / f"{key}.cube"
        if want("lut-" + key):
            write_lut(dest, fn, f"log-craft {key}")
            lut_preview(fn, f"lut-{key}")
        add(f"lut-{key}", f"Thermal, {key.split('-')[1]}", "lut", dest, "3D LUT: brightness flipped through a heat ramp. Flash it for 1-2 frames on a cut.", None, {"format": ".cube 33"})

    if want("leader-stain"):
        d = leader_stain()
        if d:
            preview(d, "leader-stain")
    dest = LIB / "textures" / "leader-stain.mp4"
    if dest.exists():
        add("leader-stain", "Stained film leader", "texture", dest, "Film run-out stains and scratches; blend Multiply or Overlay.", "multiply",
            {"format": "mp4 1920x1080, 5 s"}, licence="Public Domain Mark 1.0", author="SMPTE Universal Film Leader, via the Internet Archive", source="https://archive.org/details/TvTvA-FU2tg9dGSixb")

    if want("sfx"):
        for key, r, dest in sfx():
            add(f"sfx-{key}", (r.get("title") or key)[:48], "sfx", dest, "Sound effect.", None, {"format": "mp3 44.1 kHz", "preview": f"/library/sfx-{key}.png", "previewAudio": f"/library/sfx-{key}.mp3"},
                licence="CC0-1.0", author=r.get("creator") or "unknown", source=r.get("foreign_landing_url") or r.get("url"))
    else:
        old = json.load(open(LIB / "catalog.json", encoding="utf-8"))["assets"] if (LIB / "catalog.json").exists() else []
        catalog.extend(e for e in old if e["kind"] == "sfx")

    LIB.mkdir(exist_ok=True)
    out = {"name": "log-craft free starter library", "version": 1, "licence": "Own assets CC0-1.0; others as listed per asset", "assets": catalog}
    CATALOG.write_text(json.dumps(out, indent=1), encoding="utf-8")
    if not LOCAL:
        (ROOT / "site" / "src" / "library.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"{len(catalog)} assets -> library/{CATALOG.name}")


if __name__ == "__main__":
    main()
