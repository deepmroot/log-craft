"""Local-business shot kinds (from the Treg "Local Business API" reverse, 2026-12-08): a dark street map of one town
with a dot per business that lights, filters and counts down; a business card over the blurred map; a title over the
globe. Map data is a film's own `streets.json` (OpenStreetMap roads and water, bbox) and `points.json` (lat, lon,
category, site: none | broken | ok). Only positions and categories go in: no names, phones or emails.
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import look as L
import particles as P

_base: dict = {}


def ease(p: float) -> float:
    p = min(1.0, max(0.0, p))
    return p * p * (3 - 2 * p)


def proj(bbox, zoom: float = 1.0, centre=None):
    """lat/lon to pixels: the bbox fills the frame (cos(lat) keeps the shape), zoomed about `centre` (lat, lon)."""
    s, w, n, e = bbox
    cy, cx = centre or ((s + n) / 2, (w + e) / 2)
    k = math.cos(math.radians(cy))
    span = max((e - w) * k / L.W, (n - s) / L.H) / zoom
    return lambda lat, lon: (L.W / 2 + (lon - cx) * k / span, L.H / 2 - (lat - cy) / span)


def mapBase(streets: Path, zoom: float, centre) -> Image.Image:
    key = (str(streets), round(zoom, 3), tuple(centre or ()))
    if key in _base:
        return _base[key]
    import json
    d = json.loads(streets.read_text(encoding="utf8"))
    xy = proj(d["bbox"], zoom, centre)
    s = 2  # supersample for clean thin lines
    img = Image.new("RGB", (L.W * s, L.H * s), (10, 11, 12))
    g = ImageDraw.Draw(img)
    for part in d["water"]:
        pts = [tuple(c * s for c in xy(a, b)) for a, b in part]
        if len(pts) > 2:
            g.line(pts, fill=(22, 26, 30), width=10 * s)
    widths = {"motorway": 3.2, "trunk": 3.0, "primary": 2.4, "secondary": 2.0, "tertiary": 1.6}
    for r in sorted(d["roads"], key=lambda r: r["t"] in widths):
        pts = [tuple(c * s for c in xy(a, b)) for a, b in r["g"]]
        if len(pts) > 1:
            w = widths.get(r["t"], 1.0)
            col = (58, 60, 62) if r["t"] in widths else (38, 40, 42)
            g.line(pts, fill=col, width=max(1, round(w * s)))
    img = img.resize((L.W, L.H), Image.LANCZOS)
    _base[key] = img
    return img


def font(name: str, size: int):
    return L.font(str(L.fonts / name), round(size * L.H / 1080))


def chip(d: ImageDraw.ImageDraw, x: float, y: float, text: str, on: bool, accent) -> float:
    f = font("Inter-Bold.ttf", 20)
    w = f.getbbox(text)[2] + 40
    if on:
        d.rounded_rectangle([x, y, x + w, y + 38], 9, fill=accent)
        d.text((x + 20, y + 19), text, font=f, fill=(12, 14, 8), anchor="lm")
    else:
        d.rounded_rectangle([x, y, x + w, y + 38], 9, outline=(70, 72, 74), width=2)
        d.text((x + 20, y + 19), text, font=f, fill=(150, 152, 154), anchor="lm")
    return x + w + 10


def citymap(n: int, streets: Path, points: Path, query: list[str], chips: list[list], count: list[int], label: str,
            keep: list[str] | None = None, reveal: bool = False, zoom: float = 1.0, push: float = 0.06, centre=None,
            show: str = "all") -> list[np.ndarray]:
    """The town at night. Dots light up (reveal) or the ones not in `keep` dim away; the count rolls from count[0]
    to count[1]; `query` is the search line (words alternate plain and highlighted) and `chips` the filters,
    [text, on]."""
    import json
    pts = json.loads(points.read_text(encoding="utf8"))
    d0 = json.loads(streets.read_text(encoding="utf8"))
    accent = tuple(L.ACCENT)
    rng = np.random.default_rng(7)
    order = rng.permutation(len(pts))
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        z = zoom * (1 + push * ease(p))
        base = mapBase(streets, z, centre).copy()
        xy = proj(d0["bbox"], z, centre)
        glowL = Image.new("RGB", base.size)
        gd = ImageDraw.Draw(glowL)
        dots = ImageDraw.Draw(base)
        for rank, j in enumerate(order):
            pt = pts[j]
            x, y = xy(pt["lat"], pt["lon"])
            if not (-20 < x < L.W + 20 and -20 < y < L.H + 20):
                continue
            seen = ease((p * 1.6 - rank / len(pts)) * 4) if reveal else 1.0
            if seen <= 0:
                continue
            kept = keep is None or pt["site"] in keep
            k = 1.0 if kept else 1 - 0.8 * ease(p * 2.2)
            r = (5.5 if kept else 3.5) * (0.6 + 0.4 * seen)
            col = tuple(int(c * k * seen + 60 * (1 - k)) for c in (accent if kept else (200, 200, 200)))
            dots.ellipse([x - r, y - r, x + r, y + r], fill=col)
            if kept:
                gd.ellipse([x - 14, y - 14, x + 14, y + 14], fill=tuple(int(c * 0.5 * seen) for c in accent))
        glowL = glowL.filter(ImageFilter.GaussianBlur(12))
        img = Image.fromarray(np.clip(np.asarray(base, np.int16) + np.asarray(glowL, np.int16), 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(img)
        # Search line, top left.
        f = font("Inter-Regular.ttf", 24)
        x = 60
        for k2, w in enumerate(query):
            hi = k2 % 2 == 1
            tw = f.getbbox(w)[2]
            if hi:
                d.rounded_rectangle([x - 8, 34, x + tw + 8, 70], 7, fill=accent)
            d.text((x, 52), w, font=f, fill=(12, 14, 8) if hi else (170, 172, 174), anchor="lm")
            x += tw + 22
        # The count and its label.
        c = round(count[0] + (count[1] - count[0]) * ease(p * 1.4))
        d.text((60, 96), f"{c}", font=font("Inter-Bold.ttf", 120), fill=(245, 245, 245))
        d.text((64, 240), label, font=font("Inter-Regular.ttf", 26), fill=(180, 182, 184))
        x = 60
        for text, on in chips:
            x = chip(d, x, 290, text, bool(on) and p > 0.15, accent)
        out.append(np.asarray(img))
    return out


def bizcard(n: int, streets: Path, name: str, kicker: str, rows: list[list], note: str = "", centre=None) -> list[np.ndarray]:
    """One business: a card over the blurred map, its rows ticking in. Each row is [label, value, good]."""
    accent = tuple(L.ACCENT)
    bg = mapBase(streets, 2.2, centre).filter(ImageFilter.GaussianBlur(6))
    bg = Image.blend(bg, Image.new("RGB", bg.size), 0.35)
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        img = bg.copy()
        d = ImageDraw.Draw(img)
        cw, ch = 980, 120 + 92 * len(rows)
        x0 = (L.W - cw) // 2
        y0 = (L.H - ch) // 2 + round(40 * (1 - ease(p * 3)))
        d.rounded_rectangle([x0, y0, x0 + cw, y0 + ch], 22, fill=(18, 19, 20), outline=(48, 50, 52), width=2)
        d.text((x0 + 44, y0 + 34), kicker.upper(), font=font("Inter-Bold.ttf", 18), fill=accent)
        d.text((x0 + 44, y0 + 58), name, font=font("Inter-Bold.ttf", 44), fill=(245, 245, 245))
        for k, (lab, val, good) in enumerate(rows):
            t = ease((p * 1.5 - 0.1 - k * 0.12) * 5)
            if t <= 0:
                continue
            y = y0 + 140 + k * 92
            d.line([x0 + 44, y - 18, x0 + cw - 44, y - 18], fill=(38, 40, 42), width=1)
            d.text((x0 + 44, y + 16), lab, font=font("Inter-Regular.ttf", 26), fill=(150, 152, 154), anchor="lm")
            col = accent if good else (255, 92, 80)
            d.text((x0 + cw - 44, y + 16), val, font=font("Inter-Bold.ttf", 28), fill=tuple(int(c * t) for c in col), anchor="rm")
        if note:
            d.text((L.W // 2, y0 + ch + 44), note, font=font("Inter-Regular.ttf", 22), fill=(130, 132, 134), anchor="mm")
        out.append(np.asarray(img))
    return out


def titleglobe(n: int, kicker: str, title: str, tint=None, size: float = 0.9) -> list[np.ndarray]:
    """The globe with a kicker and a title over it: the opening card."""
    frames = P.globe(n, tint, size, spin=30)
    out = []
    for i, f in enumerate(frames):
        img = Image.fromarray((np.asarray(f, np.float32) * 0.55).astype(np.uint8))
        d = ImageDraw.Draw(img)
        a = ease(i / max(1, n * 0.25))
        d.text((L.W / 2, L.H / 2 - 70), kicker, font=font("Inter-Regular.ttf", 30), fill=tuple(int(200 * a) for _ in range(3)), anchor="mm")
        d.text((L.W / 2, L.H / 2 + 10), title, font=font("Inter-Bold.ttf", 92), fill=tuple(int(250 * a) for _ in range(3)), anchor="mm")
        out.append(np.asarray(img))
    return out
