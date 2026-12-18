"""Animated shots made of dots and particles, for brand spots in the style of @_dhruvxr's Whop film: a logo or icon
drawn as a glowing dot grid over a dotted world map, light points pulling together into the logo, the logo filled
with tiny photos that then break out into a collage, a dotted globe, and a small end card. Every maker returns the
shot's frames (RGB uint8 arrays) for n frames; nothing depends on the clock, so a render is the same every time.

The land mask (assets/maps/land.png) is Natural Earth 1:110m land, public domain.
"""

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import look as L

land = None


def landMask() -> np.ndarray:
    global land
    if land is None:
        land = np.asarray(Image.open(L.root / "assets" / "maps" / "land.png").convert("L")) > 127
    return land


def cell() -> int:
    return max(5, round(L.H / 135))


def sprite(c: int) -> np.ndarray:
    """One dot in a c x c cell, anti-aliased."""
    y, x = np.mgrid[0:c, 0:c] + 0.5
    r = c * 0.3
    return np.clip(r + 0.5 - np.hypot(x - c / 2, y - c / 2), 0, 1).astype(np.float32)


def splat(bright: np.ndarray) -> np.ndarray:
    """A brightness grid (one value per dot) to a full frame of dots, 0..1."""
    c = cell()
    img = np.kron(bright.astype(np.float32), sprite(c))
    out = np.zeros((L.H, L.W), np.float32)
    h, w = min(L.H, img.shape[0]), min(L.W, img.shape[1])
    out[:h, :w] = img[:h, :w]
    return out


def grid() -> tuple[int, int]:
    c = cell()
    return math.ceil(L.H / c), math.ceil(L.W / c)


def glow(f: np.ndarray, radius: float, amount: float) -> np.ndarray:
    """Adds a soft bloom around bright parts of a 0..1 frame (one channel or three)."""
    small = Image.fromarray(np.clip(f * 255, 0, 255).astype(np.uint8)).resize((L.W // 4, L.H // 4), Image.BILINEAR)
    blurred = np.asarray(small.filter(ImageFilter.GaussianBlur(radius / 4)).resize((L.W, L.H), Image.BILINEAR)).astype(np.float32) / 255
    return f + blurred * amount


def rgbOf(f: np.ndarray, colour=(255, 255, 255)) -> np.ndarray:
    return np.clip(f[..., None] * np.array(colour, np.float32), 0, 255).astype(np.uint8)


def maskOf(shape: str | Path, size: float) -> np.ndarray:
    """A shape on the dot grid (1 inside), centred, `size` of the frame's height. A path is a logo (alpha or light)."""
    gh, gw = grid()
    if str(shape) in ("keyhole", "play", "circle"):
        S = 600
        m = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(m)
        if shape == "keyhole":
            d.ellipse([170, 40, 430, 300], fill=255)
            d.polygon([(215, 220), (385, 220), (440, 560), (160, 560)], fill=255)
        elif shape == "play":
            d.polygon([(120, 40), (540, 300), (120, 560)], fill=255)
        else:
            d.ellipse([40, 40, 560, 560], fill=255)
        src = m
    else:
        img = Image.open(shape)
        src = img.getchannel("A") if "A" in img.getbands() else img.convert("L")
    side = max(2, round(gh * size))
    w = max(2, round(side * src.width / src.height))
    small = np.asarray(src.resize((w, side), Image.BOX)).astype(np.float32) / 255
    out = np.zeros((gh, gw), np.float32)
    y0, x0 = (gh - side) // 2, (gw - w) // 2
    out[y0:y0 + side, x0:x0 + w] = small[: gh - y0, : gw - x0]
    return out


def worldDots(rng: np.random.Generator) -> np.ndarray:
    """The dotted world map behind an icon: land dots, a few dropped, dim."""
    gh, gw = grid()
    m = np.asarray(Image.fromarray(landMask().astype(np.uint8) * 255).resize((gw, gh), Image.BOX)).astype(np.float32) / 255
    # Patchy like the reference: whole regions drop out, the rest is dim.
    patches = np.asarray(Image.fromarray((rng.random((gh // 6 + 1, gw // 6 + 1)) * 255).astype(np.uint8)).resize((gw, gh), Image.BICUBIC)).astype(np.float32) / 255
    keep = (rng.random((gh, gw)) > 0.35) & (patches > 0.42)
    return (m > 0.45) * keep * (0.12 + 0.16 * rng.random((gh, gw)))


def label(f: np.ndarray, text: str, xy: tuple[float, float], size: int = 22, anchor: str = "lm", colour=(235, 235, 235)) -> np.ndarray:
    if not text:
        return f
    img = Image.fromarray(f)
    ImageDraw.Draw(img).text((xy[0] * L.W, xy[1] * L.H), text, font=L.font(str(L.fonts / "Inter-Regular.ttf"), round(size * L.H / 1080)), fill=colour, anchor=anchor)
    return np.asarray(img)


glyphs = "abcdefghijklmnopqrstuvwxyz/\\_-#$%&*+=<>öäüéèñ"


def scramble(target: str, p: float, seed: int = 3) -> str:
    """Text that resolves from random characters, left to right, as p goes 0 to 1."""
    rng = random.Random(seed + int(p * 40))
    done = int(len(target) * min(1.0, p * 1.25))
    return "".join(ch if k < done or ch == " " else rng.choice(glyphs) for k, ch in enumerate(target)) if p > 0.05 else ""


def tags(f: np.ndarray, tag: str) -> np.ndarray:
    """`// ideas //` in a top corner and again in the opposite bottom corner, like a film's chapter marks."""
    if not tag:
        return f
    f = label(f, tag, (0.21, 0.17), 20)
    return label(f, tag, (0.86, 0.84), 18, colour=(200, 200, 200))


def ease(p: float) -> float:
    p = min(1.0, max(0.0, p))
    return 1 - (1 - p) ** 3


def dots(n: int, shape: str | Path, size: float = 0.42, world: bool = True, word: str = "", scrambled: str = "", outline: bool = True) -> list[np.ndarray]:
    """An icon or logo as a glowing dot grid over a dotted world map: dots switch on in a random order, a small word
    types in beside it, and a second word scrambles into place in the opposite corner."""
    rng = np.random.default_rng(11)
    m = maskOf(shape, size)
    if outline:
        inner = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))).astype(np.float32) / 255
        icon = np.clip(m - inner, 0, 1) * 1.0 + inner * 0.22
    else:
        icon = m
    order = rng.random(m.shape)
    bg = worldDots(rng) if world else np.zeros_like(m)
    twinkle = rng.random(m.shape)
    ys, xs = np.nonzero(m > 0.5)
    top = (ys.min() / m.shape[0], xs.min() / m.shape[1]) if len(ys) else (0.3, 0.4)
    bottom = (ys.max() / m.shape[0], xs.max() / m.shape[1]) if len(ys) else (0.7, 0.6)
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        on = order < ease(p / 0.35)
        lit = icon * on
        pulse = 0.85 + 0.15 * np.sin(2 * math.pi * (twinkle + p * 1.5))
        b = np.maximum(lit, bg * pulse * min(1.0, p / 0.2))
        z = 1 + 0.05 * p
        f = splat(b)
        f = glow(f, 26, 0.9 * min(1.0, p / 0.3))
        frame = rgbOf(np.clip(f, 0, 1.4) / 1.4 * 1.15)
        frame = np.asarray(Image.fromarray(frame).resize((L.W, L.H), Image.BILINEAR, box=((L.W - L.W / z) / 2, (L.H - L.H / z) / 2, (L.W + L.W / z) / 2, (L.H + L.H / z) / 2)))
        if word:
            frame = label(frame, word[: max(0, round(len(word) * (p - 0.15) / 0.15))], (top[1] - 0.07, top[0] + 0.02), 22, "rm")
        if scrambled:
            frame = label(frame, scramble(scrambled, (p - 0.3) / 0.5), (bottom[1] + 0.06, bottom[0] - 0.06), 22, "lm")
        out.append(frame)
    return out


def converge(n: int, shape: str | Path, size: float = 0.2, count: int = 900) -> list[np.ndarray]:
    """Scattered points of light drift together into the logo, which then lights up as a glowing dot grid."""
    rng = np.random.default_rng(5)
    m = maskOf(shape, size)
    c = cell()
    ys, xs = np.nonzero(m > 0.5)
    pick = rng.choice(len(ys), min(count, len(ys)), replace=False)
    tx, ty = xs[pick] * c + c / 2, ys[pick] * c + c / 2
    angle = rng.random(len(pick)) * 2 * math.pi
    dist = (0.25 + rng.random(len(pick)) ** 0.7 * 0.6) * L.H
    sx, sy = L.W / 2 + np.cos(angle) * dist * 1.6, L.H / 2 + np.sin(angle) * dist
    delay = rng.random(len(pick)) * 0.25
    shown = rng.random(len(pick)) < 0.12
    logoDots = splat(m)
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        q = np.array([ease((p - d) / 0.6) for d in delay])
        x, y = sx + (tx - sx) * q, sy + (ty - sy) * q
        visible = shown | (q > 0.15)
        f = np.zeros((L.H, L.W), np.float32)
        xi, yi = np.clip(x[visible].astype(int), 0, L.W - 1), np.clip(y[visible].astype(int), 0, L.H - 1)
        np.add.at(f, (yi, xi), 1.0)
        f = np.asarray(Image.fromarray(np.clip(f * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.4))).astype(np.float32) / 255 * 4
        arrive = ease((p - 0.6) / 0.25)
        f = np.maximum(f * (1 - arrive), logoDots * arrive)
        f = glow(f, 30, 1.2 * (1 - arrive)) if arrive < 1 else f
        f = glow(f, 60, 0.6 + 2.2 * arrive * (1 - 0.4 * ease((p - 0.85) / 0.15)))
        out.append(rgbOf(np.clip(f, 0, 1.6) / 1.6 * 1.2))
    return out


def thumbs(sources: list[Path], frame) -> list[Image.Image]:
    out = []
    for s in sources:
        img = frame(s) if s.suffix.lower() in (".mp4", ".mov", ".webm") else Image.open(s).convert("RGB")
        out.append(img)
    return out


def mosaic(n: int, shape: str | Path, photos: list[Image.Image], size: float = 0.26) -> list[np.ndarray]:
    """The logo made of tiny photos; then a few photos break out of it into a loose collage."""
    rng = random.Random(9)
    m = maskOf(shape, size)
    tile = cell() * 3
    small = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((m.shape[1] // 3, m.shape[0] // 3), Image.BOX)) > 110
    tiles = [L.cover(p, tile, tile, zoom=1.0) for p in photos]
    base = Image.new("RGB", (L.W, L.H))
    for y, x in zip(*np.nonzero(small)):
        base.paste(rng.choice(tiles), (int(x * tile), int(y * tile)))
    cx, cy = L.W / 2, L.H / 2
    layout = [(-0.22, -0.16, 0.16), (-0.06, -0.1, 0.22), (0.1, -0.17, 0.13), (0.24, -0.04, 0.17), (-0.18, 0.08, 0.18), (0.03, 0.1, 0.15), (0.19, 0.15, 0.14), (-0.04, 0.22, 0.12)]
    big = [(L.cover(photos[k % len(photos)], int(L.W * s), int(L.W * s * 0.72)), (dx, dy)) for k, (dx, dy, s) in enumerate(layout)]
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        frame = Image.new("RGB", (L.W, L.H))
        if p < 0.5:
            z = 1 + 0.08 * p
            frame = base.resize((L.W, L.H), Image.BILINEAR, box=((L.W - L.W / z) / 2, (L.H - L.H / z) / 2, (L.W + L.W / z) / 2, (L.H + L.H / z) / 2))
        else:
            q = ease((p - 0.5) / 0.35)
            fade = np.asarray(base).astype(np.float32) * max(0.0, 1 - q * 2)
            frame = Image.fromarray(fade.astype(np.uint8))
            for k, (img, (dx, dy)) in enumerate(big):
                s = 0.15 + 0.85 * q
                w, h = max(2, int(img.width * s)), max(2, int(img.height * s))
                x, y = cx + dx * L.W * q - w / 2, cy + dy * L.H * 1.3 * q - h / 2
                frame.paste(img.resize((w, h), Image.BILINEAR), (int(x), int(y)))
        out.append(np.asarray(frame))
    return out


def globe(n: int, tint=None, size: float = 0.62, spin: float = 50.0) -> list[np.ndarray]:
    """A dotted globe, land lit in the accent colour, turning while it shrinks back into the dark."""
    tint = tuple(tint or L.ACCENT)
    gh, gw = grid()
    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    lm = landMask()
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        r = gh * size * 0.5 * (1 - 0.35 * ease(p))
        cy, cx = gh * (0.5 - 0.05 * p), gw * (0.5 - 0.03 * p)
        nx, ny = (xx - cx) / r, (yy - cy) / r
        inside = nx ** 2 + ny ** 2 < 1
        nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
        lat = np.arcsin(np.clip(-ny, -1, 1))
        lon = np.arctan2(nx, nz) + math.radians(-20 + spin * p)
        u = ((lon / (2 * math.pi) + 0.5) % 1 * (lm.shape[1] - 1)).astype(int)
        v = ((0.5 - lat / math.pi) * (lm.shape[0] - 1)).astype(int)
        isLand = lm[v, u]
        light = np.clip(0.35 + 0.65 * (nz * 0.8 - nx * 0.3), 0, 1)
        b = inside * light * np.where(isLand, 1.0, 0.3)
        fade = 1 - ease((p - 0.7) / 0.3)
        f = splat(b) * fade
        f = glow(f, 18, 0.5)
        out.append(rgbOf(np.clip(f, 0, 1.2) / 1.2 * 1.35, tint))
    return out


def endcard(n: int, logo: Path, name: str, height: int = 40, paper: bool = False, sub: str = "") -> list[np.ndarray]:
    """A small logo and wordmark, centred, fading up out of black (or, with `paper`, black text on white), with an
    optional line under it."""
    h = round(height * L.H / 1080)
    mark = Image.open(logo).convert("RGBA")
    mark = mark.resize((max(1, round(h * mark.width / mark.height)), h), Image.LANCZOS)
    f = L.font(str(L.fonts / "Inter-Bold.ttf"), round(h * 1.05))
    tw = f.getbbox(name)[2]
    gap = round(h * 0.35)
    bg, ink = ((250, 250, 248), (16, 16, 18)) if paper else ((0, 0, 0), (245, 245, 245))
    card = Image.new("RGB", (L.W, L.H), bg)
    x0 = (L.W - mark.width - gap - tw) // 2
    card.paste(mark, (x0, (L.H - h) // 2), mark)
    d = ImageDraw.Draw(card)
    d.text((x0 + mark.width + gap, L.H / 2), name, font=f, fill=ink, anchor="lm")
    if sub:
        d.text((L.W / 2, L.H / 2 + h * 1.4), sub, font=L.font(str(L.fonts / "Inter-Regular.ttf"), round(h * 0.5)), fill=(110, 110, 112) if paper else (170, 170, 170), anchor="mm")
    a = np.asarray(card).astype(np.float32)
    if paper:
        return [np.asarray(card) for _ in range(n)]
    return [(a * ease(i / max(1, n * 0.3))).astype(np.uint8) for i in range(n)]
