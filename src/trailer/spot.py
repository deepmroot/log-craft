"""Product-UI spot scenes, built one-to-one from the reverse of Treg's "Local Business API" film (2026-12-08): a
half-lit dotted globe with place pins and a title, a "Find ___ in ___" search with rolling words and a ring of photo
cards on the globe, a zoom into one town, a list-and-map search with filter chips and a count, one business looked up
source by source, a leads table under a big number, a tabbed business page (contact, competition, reviews, plan), a
white wipe and a floating-tile end card.

Every scene is `scene(s, n, find)` with s["scene"] naming it; content comes from the shot, so another town or product
reuses the form. A film's `streets.json` and `points.json` give the town (see local.py). Businesses on screen are
samples the film defines in `data.businesses`; nothing here reads a real business's name.
"""

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import look as L
import particles as P
import local as LC

LIME = (214, 250, 64)
INK = (238, 238, 236)
DIM = (140, 142, 144)
FAINT = (78, 80, 82)
PANEL = (22, 23, 24)
EDGE = (46, 48, 50)
BG = (9, 10, 11)
RED = (255, 92, 80)

_fonts: dict = {}
_cache: dict = {}


def F(name: str, size: float):
    key = (name, round(size))
    if key not in _fonts:
        file = {"mono": "SpaceMono-Regular.ttf", "monoB": "SpaceMono-Bold.ttf", "sans": "Inter-Regular.ttf", "bold": "Inter-Bold.ttf"}[name]
        _fonts[key] = L.font(str(L.fonts / file), round(size))
    return _fonts[key]


def ease(p: float) -> float:
    p = min(1.0, max(0.0, p))
    return p * p * (3 - 2 * p)


def seg(p: float, a: float, b: float) -> float:
    """0..1 progress of p between a and b, eased."""
    return ease((p - a) / max(1e-6, b - a))


def mix(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


def scale(c, k):
    return tuple(int(x * k) for x in c)


def tw(text: str, font) -> int:
    return font.getbbox(text)[2] if text else 0


def blank(colour=BG) -> Image.Image:
    return Image.new("RGB", (L.W, L.H), colour)


def photoOf(path: Path, w: int, h: int) -> Image.Image:
    key = ("photo", str(path), w, h)
    if key not in _cache:
        _cache[key] = L.cover(Image.open(path).convert("RGB"), w, h)
    return _cache[key]


def rounded(img: Image.Image, r: int) -> Image.Image:
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.width - 1, img.height - 1], r, fill=255)
    out = img.convert("RGBA")
    out.putalpha(m)
    return out


def stars(d: ImageDraw.ImageDraw, x: float, y: float, size: int = 14, colour=(255, 196, 40)) -> float:
    for k in range(5):
        cx, cy, r = x + k * (size + 2) + size / 2, y, size / 2
        pts = [(cx + r * math.cos(math.radians(-90 + j * 36)) * (1 if j % 2 == 0 else 0.45), cy + r * math.sin(math.radians(-90 + j * 36)) * (1 if j % 2 == 0 else 0.45)) for j in range(10)]
        d.polygon(pts, fill=colour)
    return x + 5 * (size + 2)


def check(d: ImageDraw.ImageDraw, x: float, y: float, size: int = 18, on: bool = True):
    if on:
        d.rounded_rectangle([x, y, x + size, y + size], 4, fill=LIME)
        d.line([(x + size * 0.25, y + size * 0.52), (x + size * 0.43, y + size * 0.7), (x + size * 0.76, y + size * 0.3)], fill=(16, 18, 10), width=max(2, size // 8))
    else:
        d.rounded_rectangle([x, y, x + size, y + size], 4, outline=FAINT, width=2)


def chipText(d, x, y, word, font, on=True, icon=True, pad=12, h=None):
    """A small pill holding a word, lime when on. Returns its right edge."""
    h = h or round(font.size * 1.45)
    w = tw(word, font) + pad * 2 + (round(h * 0.7) if icon else 0)
    if on:
        d.rounded_rectangle([x, y, x + w, y + h], round(h * 0.22), fill=LIME)
    else:
        d.rounded_rectangle([x, y, x + w, y + h], round(h * 0.22), fill=(26, 27, 28), outline=EDGE)
    tx = x + pad
    if icon:
        r = h * 0.2
        cx, cy = x + pad + r, y + h / 2
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(16, 18, 10) if on else DIM, width=2)
        tx += round(h * 0.7)
    d.text((tx, y + h / 2), word, font=font, fill=(16, 18, 10) if on else INK, anchor="lm")
    return x + w


# ---------------------------------------------------------------- the globe

def softLand() -> np.ndarray:
    if "land" not in _cache:
        m = Image.fromarray((P.landMask() * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
        _cache["land"] = np.asarray(m, np.float32) / 255
    return _cache["land"]


def globe(lat0: float, lon0: float, radius: float, cx: float, cy: float, split: float | None = None, glowAt=None,
          cluster=None, dim: float = 1.0) -> Image.Image:
    """A dotted globe, orthographic, centred on lat0/lon0. Land is a grid of dots; left of `split` (pixels) the dots
    are lime and the night side grey, with a lit line on the split. `cluster` = (lat, lon, degrees, colour) lights the
    land around one place."""
    c = 6
    gh, gw = math.ceil(L.H / c), math.ceil(L.W / c)
    yy, xx = (np.mgrid[0:gh, 0:gw].astype(np.float32) + 0.5) * c
    nx, ny = (xx - cx) / radius, -(yy - cy) / radius
    rr = nx ** 2 + ny ** 2
    inside = rr < 1
    nz = np.sqrt(np.clip(1 - rr, 0, 1))
    p0 = math.radians(lat0)
    y2 = ny * math.cos(p0) + nz * math.sin(p0)
    z2 = -ny * math.sin(p0) + nz * math.cos(p0)
    lat = np.degrees(np.arcsin(np.clip(y2, -1, 1)))
    lon = (lon0 + np.degrees(np.arctan2(nx, z2)) + 180) % 360 - 180
    lm = softLand()
    u = (lon + 180) / 360 * (lm.shape[1] - 1)
    v = (90 - lat) / 180 * (lm.shape[0] - 1)
    u0, v0 = np.clip(u.astype(int), 0, lm.shape[1] - 2), np.clip(v.astype(int), 0, lm.shape[0] - 2)
    fu, fv = u - u0, v - v0
    val = (lm[v0, u0] * (1 - fu) * (1 - fv) + lm[v0, u0 + 1] * fu * (1 - fv) + lm[v0 + 1, u0] * (1 - fu) * fv + lm[v0 + 1, u0 + 1] * fu * fv)
    isLand = (val > 0.5) & inside
    rng = np.random.default_rng(int(abs(lon0) * 10) % 1000)
    town = rng.random((gh, gw)) ** 6  # a few bright "cities"
    shade = np.clip(0.35 + 0.65 * nz, 0, 1)
    grey = isLand * shade * (0.22 + 0.7 * town) * dim
    lime = np.zeros_like(grey)
    if split is not None:
        lit = xx < split
        lime = isLand * lit * (0.2 + 1.0 * town) * shade * dim
        grey = grey * ~lit + grey * lit * 0.0
    if cluster:
        la, lo, deg, _ = cluster
        dd = np.hypot(lat - la, (lon - lo) * math.cos(math.radians(la)))
        near = inside & (dd < deg) & (rng.random((gh, gw)) < 0.55)
        lime = np.maximum(lime, near * (0.7 + 0.5 * town) * dim)
    # ocean speckle
    sea = inside & ~isLand & (rng.random((gh, gw)) < 0.035)
    grey = np.maximum(grey, sea * 0.22 * shade * dim)
    sp = P.sprite(c)
    g = np.kron(grey.astype(np.float32), sp)[:L.H, :L.W]
    li = np.kron(lime.astype(np.float32), sp)[:L.H, :L.W]
    base = np.zeros((L.H, L.W, 3), np.float32)
    # the sphere's dark body and rim
    Y, X = np.mgrid[0:L.H, 0:L.W].astype(np.float32)
    rpx = np.hypot(X - cx, Y - cy) / radius
    body = (rpx < 1) * (0.075 + 0.03 * np.sqrt(np.clip(1 - rpx ** 2, 0, 1)))
    rim = np.exp(-((rpx - 1) * radius / 2.5) ** 2) * 0.22
    base += (body + rim)[..., None] * np.array([1, 1, 1.05], np.float32)
    base += g[..., None] * np.array([0.92, 0.92, 0.9], np.float32)
    lc = np.array(LIME, np.float32) / 255
    base += li[..., None] * lc
    if split is not None:
        band = np.exp(-((X - split) / 3.0) ** 2) * (rpx < 1)
        haze = np.exp(-((split - X) / 160.0)) * (X < split) * (rpx < 1) * 0.10
        base += (band * 0.6 + haze * 0.6)[..., None] * lc
    img = np.clip(base * 255, 0, 255).astype(np.uint8)
    out = Image.fromarray(img)
    if split is not None or cluster:
        bloom = out.resize((L.W // 4, L.H // 4)).filter(ImageFilter.GaussianBlur(4)).resize((L.W, L.H))
        out = Image.fromarray(np.clip(np.asarray(out, np.int16) + (np.asarray(bloom, np.int16) * 0.35).astype(np.int16), 0, 255).astype(np.uint8))
    return out


def project(lat, lon, lat0, lon0, radius, cx, cy):
    p0, l = math.radians(lat0), math.radians(lon - lon0)
    la = math.radians(lat)
    x = math.cos(la) * math.sin(l)
    y = math.sin(la) * math.cos(p0) - math.cos(la) * math.cos(l) * math.sin(p0)
    z = math.sin(la) * math.sin(p0) + math.cos(la) * math.cos(l) * math.cos(p0)
    return cx + x * radius, cy - y * radius, z > 0.05


def pin(d: ImageDraw.ImageDraw, x, y, what: str, where: str, a: float = 1.0, size: int = 22):
    f1, f2 = F("bold", size * 0.62), F("sans", size * 0.62)
    w = 16 + size + tw(what, f1) + tw(" · " + where, f2) + 14
    h = size + 10
    d.rounded_rectangle([x, y - h / 2, x + w, y + h / 2], h / 2, fill=scale((24, 25, 26), a), outline=scale((70, 72, 70), a), width=2)
    r = size * 0.42
    d.ellipse([x + 8, y - r, x + 8 + 2 * r, y + r], fill=scale(LIME, a))
    tx = x + 14 + size
    d.text((tx, y), what, font=f1, fill=scale(INK, a), anchor="lm")
    d.text((tx + tw(what, f1), y), " · " + where, font=f2, fill=scale(DIM, a), anchor="lm")


# ---------------------------------------------------------------- the search line

def roll(d: ImageDraw.ImageDraw, x, y, words: list[str], p: float, font, box=True, hi=False, minw=0) -> float:
    """A word slot that rolls vertically from one word to the next as p goes 0..1 across the list. Returns its right
    edge."""
    k = p * (len(words) - 1)
    i = min(len(words) - 1, int(k))
    f = ease((k - i) * 1.8 - 0.4) if i < len(words) - 1 else 0.0
    cur, nxt = words[i], words[min(i + 1, len(words) - 1)]
    w = max(minw, round(tw(cur, font) * (1 - f) + tw(nxt, font) * f)) + 40
    h = round(font.size * 1.45)
    if box:
        d.rounded_rectangle([x, y - h / 2, x + w, y + h / 2], 10, fill=LIME if hi else (28, 29, 30))
    col = (16, 18, 10) if hi else INK
    if f <= 0:
        d.text((x + 20, y), cur, font=font, fill=col, anchor="lm")
    else:
        d.text((x + 20, y - f * h * 0.9), cur, font=font, fill=mix(col, (28, 29, 30), f), anchor="lm")
        d.text((x + 20, y + (1 - f) * h * 0.9), nxt, font=font, fill=mix((28, 29, 30), col, f), anchor="lm")
    return x + w


def findLine(d, cx, y, what: str, where: str, size: float, hi: bool = False, a: float = 1.0, left: float | None = None):
    """'Find [what] in [where]' centred on cx (or starting at `left`)."""
    f = F("mono", size)
    h = round(size * 1.45)
    ww = tw(what, f) + 40 + h * 0.6
    wh = tw(where, f) + 40 + h * 0.6
    total = tw("Find", f) + 20 + ww + 20 + tw("in", f) + 20 + wh
    x = left if left is not None else cx - total / 2
    d.text((x, y), "Find", font=f, fill=scale(DIM, a), anchor="lm")
    x += tw("Find", f) + 20
    x = chipText(d, x, y - h / 2, what, f, on=hi, h=h) + 20
    d.text((x, y), "in", font=f, fill=scale(DIM, a), anchor="lm")
    x += tw("in", f) + 20
    return chipText(d, x, y - h / 2, where, f, on=hi, h=h)


# ---------------------------------------------------------------- photo cards on an arc

def card(photo: Path, name: str, rating: str, sub: str, w=300, h=310) -> Image.Image:
    key = ("card", str(photo), name, w, h)
    if key in _cache:
        return _cache[key]
    img = Image.new("RGB", (w, h), (24, 25, 26))
    img.paste(photoOf(photo, w - 12, round(h * 0.56)), (6, 6))
    d = ImageDraw.Draw(img)
    d.text((14, h * 0.56 + 18), name, font=F("bold", 19), fill=INK)
    d.text((14, h * 0.56 + 46), rating, font=F("sans", 15), fill=DIM)
    stars(d, 14 + tw(rating, F("sans", 15)) + 6, h * 0.56 + 56, 12)
    d.text((14, h * 0.56 + 70), sub, font=F("sans", 14), fill=DIM)
    d.text((14, h * 0.56 + 92), "Open", font=F("bold", 14), fill=(120, 220, 110))
    out = rounded(img, 16)
    ImageDraw.Draw(out).rounded_rectangle([0, 0, w - 1, h - 1], 16, outline=(70, 72, 74), width=2)
    _cache[key] = out
    return out


def arc(base: Image.Image, cards: list[Image.Image], spin: float, cx: float, cy: float, r: float, focus: int | None = None, s_: float = 7.5):
    """Cards standing on a big circle (centre cx, cy, radius r), turning with `spin` degrees; the ones near the top are
    sharp and bright, the sides fall away."""
    out = base.convert("RGBA")
    k = len(cards)
    order = []
    for i, c in enumerate(cards):
        ang = -90 + (i - (k - 1) / 2) * s_ + spin
        off = abs(ang + 90)
        if off > 40:
            continue
        order.append((off, i, c, ang))
    for off, i, c, ang in sorted(order, reverse=True):
        lift = 1.12 if focus == i else 1.0
        s = (1 - off / 90) * lift
        im = c.resize((max(1, round(c.width * s)), max(1, round(c.height * s))), Image.BILINEAR)
        if off > 12:
            im = im.filter(ImageFilter.GaussianBlur((off - 12) / 6))
        a = np.asarray(im).copy()
        a[..., :3] = (a[..., :3] * max(0.2, 1 - off / 45)).astype(np.uint8)
        im = Image.fromarray(a).rotate(-(ang + 90), expand=True, resample=Image.BICUBIC)
        x = cx + (r + c.height * 0.55) * math.cos(math.radians(ang))
        y = cy + (r + c.height * 0.55) * math.sin(math.radians(ang))
        out.alpha_composite(im, (round(x - im.width / 2), round(y - im.height / 2)))
    return out.convert("RGB")


# ---------------------------------------------------------------- scenes

def sTitle(s, n, find):
    """Shots 1 and 3: the half-lit globe, pins, 'Introducing …' and the title."""
    out = []
    logo = Image.open(find(s["logo"])).convert("RGBA").resize((44, 44), Image.LANCZOS) if s.get("logo") else None
    for i in range(n):
        p = i / max(1, n - 1)
        split = s["split"][0] + (s["split"][1] - s["split"][0]) * p
        img = globe(s.get("lat", 42), s.get("lon", -112) + 4 * p, 640, L.W / 2, 600, split)
        d = ImageDraw.Draw(img)
        for (what, where, la, lo) in s.get("pins", []):
            x, y, vis = project(la, lo, s.get("lat", 42), s.get("lon", -112) + 4 * p, 640, L.W / 2, 600)
            if vis:
                pin(d, x, y, what, where)
        cx = L.W / 2
        kf = F("mono", 40)
        kick = s.get("kicker", "")
        name = s.get("name", "")
        kw = tw(kick + " ", kf) + (54 if logo else 0) + tw(name, kf)
        x = cx - kw / 2
        d.text((x, 420), kick, font=kf, fill=(210, 210, 206), anchor="lm")
        x += tw(kick + " ", kf)
        if logo:
            img.paste(logo, (round(x), 398), logo)
            x += 54
        d.text((x, 420), name, font=kf, fill=(232, 232, 228), anchor="lm")
        d.text((cx, 580), s["title"], font=F("mono", 100), fill=(250, 250, 248), anchor="mm")
        out.append(np.asarray(img))
    return out


def sWhite(s, n, find):
    return [np.full((L.H, L.W, 3), s.get("colour", [243, 241, 236]), np.uint8) for _ in range(n)]


def sSearch(s, n, find):
    """Shot 4: the globe turning under 'Find [rolling words] in Kamloops', then 'Find [x] in [y]' pairs, the globe
    sinking until a ring of photo cards stands on it."""
    cards = [card(find(c["photo"]), c["name"], c["rating"], c["sub"]) for c in s["cards"]]
    pairs = s["pairs"]
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        t = p * s.get("seconds", 7.5)
        # 0-3.2 s: big globe, split sweeping, pins, Find + rolling slot; 3.2-7.5 s: globe drops, pairs + cards
        drop = seg(t, 3.4, 5.4)
        radius = 640 + 1700 * drop
        cy = 600 + (1500 + 900) * drop
        split = 420 + 1300 * seg(t, 0, 3.4) if drop < 1 else None
        img = globe(42 - 8 * drop, -112 + 10 * p, radius, L.W / 2, cy, split if drop < 0.6 else None, cluster=(50.67, -120.33, 3.0, LIME) if drop > 0.5 else None)
        d = ImageDraw.Draw(img)
        if drop < 0.4:
            for (what, where, la, lo) in s.get("pins", []):
                x, y, vis = project(la, lo, 42 - 8 * drop, -112 + 10 * p, radius, L.W / 2, cy)
                a = 1 - drop / 0.4
                if vis and 0 < y < L.H:
                    pin(d, x, y, what, where, a)
        if t < 3.6:
            f = F("mono", 62)
            a = seg(t, 0.2, 0.8)
            words = s["roll"]
            x = L.W / 2 - 330
            d.text((x, 270), "Find", font=f, fill=scale(DIM, a), anchor="lm")
            if t > 0.9:
                x2 = roll(d, x + tw("Find", f) + 24, 270, words, seg(t, 1.0, 3.0), f, minw=330)
                d.text((x2 + 24, 270), s.get("rollTail", "in Kamloops"), font=f, fill=INK, anchor="lm")
        else:
            k = min(len(pairs) - 1, int((t - 3.6) / ((s.get("seconds", 7.5) - 3.6) / len(pairs))))
            findLine(d, L.W / 2, 66, pairs[k][0], pairs[k][1], 34, a=seg(t, 3.6, 4.0))
        if drop > 0.6:
            img = arc(img, cards, -40 * p + 20, L.W / 2, cy, radius * 0.985, None)
        out.append(np.asarray(img))
    return out


def sFocus(s, n, find):
    """Shot 5: 'Find [what] in [where]' in lime, the ring of cards turning to one, then the globe turning to the town
    with a lit cluster."""
    cards = [card(find(c["photo"]), c["name"], c["rating"], c["sub"]) for c in s["cards"]]
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        radius, cy = 2340, 600 + 2400
        img = globe(34, -118 + 4 * p, radius, L.W / 2, cy, None, cluster=(50.67, -120.33, 2.4, LIME))
        d = ImageDraw.Draw(img)
        findLine(d, L.W / 2, 66, s["what"], s["where"], 34, hi=True)
        img = arc(img, cards, 30 - 34 * ease(p), L.W / 2, cy, radius * 0.985, focus=len(cards) // 2 if p > 0.6 else None)
        out.append(np.asarray(img))
    return out


def sZoom(s, n, find):
    """Shot 6: the globe close on the region, a lit ellipse of dots round the town and two pins tied to the search."""
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        radius = 5200 * (1 + 0.5 * p)
        lat0, lon0 = 49.6, -120.3
        cx, cy = L.W / 2, L.H / 2 + 60
        img = globe(lat0, lon0, radius, cx, cy, None, cluster=(50.67, -120.33, 0.9, LIME), dim=0.55)
        d = ImageDraw.Draw(img)
        x, y, _ = project(50.67, -120.33, lat0, lon0, radius, cx, cy)
        ew, eh = 360 * (1 + 0.5 * p), 150 * (1 + 0.5 * p)
        d.ellipse([x - ew, y - eh, x + ew, y + eh], outline=(120, 140, 60), width=2)
        d.ellipse([x - ew * 0.55, y - eh * 0.55, x + ew * 0.55, y + eh * 0.55], outline=(90, 104, 50), width=1)
        findLine(d, L.W / 2, 66, s["what"], s["where"], 34, hi=True)
        d.line([(L.W / 2 + 60, 92), (x + 20, y - 120)], fill=(150, 180, 60), width=2)
        for k, name in enumerate(s.get("pins", [])):
            px, py = x + (-60 + 90 * k), y - 120 + 100 * k
            f = F("bold", 22)
            w = tw(name, f) + 70
            d.rounded_rectangle([px - 30, py - 22, px - 30 + w, py + 22], 22, fill=(24, 25, 26), outline=LIME, width=2)
            d.ellipse([px - 22, py - 14, px + 6, py + 14], fill=(90, 92, 94))
            d.text((px + 16, py), name, font=f, fill=INK, anchor="lm")
        out.append(np.asarray(img))
    return out


def waterMap(streets: Path, zoom: float, centre) -> Image.Image:
    key = ("water", str(streets), round(zoom, 3), tuple(centre or ()))
    if key in _cache:
        return _cache[key]
    d0 = json.loads(streets.read_text(encoding="utf8"))
    xy = LC.proj(d0["bbox"], zoom, centre)
    img = Image.new("RGB", (L.W, L.H), (8, 9, 10))
    g = ImageDraw.Draw(img)
    for part in d0["water"]:
        pts = [xy(a, b) for a, b in part]
        if len(pts) > 2:
            g.polygon(pts, fill=(40, 43, 46)) if part[0] == part[-1] else g.line(pts, fill=(40, 43, 46), width=26)
    _cache[key] = img
    return img


def sWater(s, n, find):
    """Shot 7: only the river and lakes, the town's shape before its streets."""
    st = find(s["streets"])
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        img = waterMap(st, s.get("zoom", 1.3) * (0.92 + 0.08 * p), s.get("centre")).copy()
        out.append(np.asarray(img))
    return out


AREAS = [("NORTH SHORE", 50.692, -120.36), ("DOWNTOWN", 50.672, -120.33), ("SAHALI", 50.652, -120.35), ("ABERDEEN", 50.648, -120.40),
         ("BROCKLEHURST", 50.705, -120.39), ("BATCHELOR HEIGHTS", 50.728, -120.41), ("VALLEYVIEW", 50.668, -120.275), ("WESTSYDE", 50.75, -120.37),
         ("JUNIPER RIDGE", 50.66, -120.245), ("DALLAS", 50.678, -120.19)]


def streetMap(streets: Path, zoom: float, centre, labels=True) -> Image.Image:
    key = ("street", str(streets), round(zoom, 3), tuple(centre or ()), labels)
    if key in _cache:
        return _cache[key]
    img = LC.mapBase(streets, zoom, centre).copy()
    d0 = json.loads(streets.read_text(encoding="utf8"))
    xy = LC.proj(d0["bbox"], zoom, centre)
    if labels:
        d = ImageDraw.Draw(img)
        for name, la, lo in AREAS:
            x, y = xy(la, lo)
            d.text((x, y), name, font=F("mono", 15), fill=(92, 94, 96), anchor="mm")
    _cache[key] = img
    return img


def sStreets(s, n, find):
    """Shot 8: the street map fading up, the search small at the top left."""
    st = find(s["streets"])
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        img = streetMap(st, s.get("zoom", 1.3) * (1 + 0.04 * p), s.get("centre")).copy()
        img = Image.blend(waterMap(st, s.get("zoom", 1.3) * (1 + 0.04 * p), s.get("centre")), img, seg(p, 0, 0.5))
        d = ImageDraw.Draw(img)
        findLine(d, 0, 40, s["what"], s["where"], 20, hi=True, left=40)
        out.append(np.asarray(img))
    return out


def listRow(img: Image.Image, x, y, b: dict, photo: Path, a: float = 1.0, blur: float = 0, tag: str = "no website", w: int = 600):
    row = Image.new("RGB", (w, 66), (20, 21, 22))
    d = ImageDraw.Draw(row)
    row.paste(photoOf(photo, 54, 54), (8, 6))
    d.text((76, 14), b["name"], font=F("bold", 19), fill=INK)
    d.text((76, 42), f"{b['rating']}", font=F("sans", 14), fill=DIM, anchor="lm")
    sx = stars(d, 104, 42, 11)
    d.text((sx + 4, 42), f"({b['reviews']}) · {b['area']}", font=F("sans", 14), fill=DIM, anchor="lm")
    d.text((w - 16, 18), b["phone"], font=F("mono", 13), fill=DIM, anchor="rm")
    if tag:
        f = F("mono", 12)
        tw_ = tw(tag, f) + 14
        d.rounded_rectangle([w - 16 - tw_, 36, w - 16, 54], 4, fill=LIME)
        d.text((w - 16 - tw_ / 2, 45), tag, font=f, fill=(16, 18, 10), anchor="mm")
    if blur:
        row = row.filter(ImageFilter.GaussianBlur(blur))
    if a < 1:
        row = Image.blend(Image.new("RGB", row.size, (10, 11, 12)), row, max(0.0, a))
    img.paste(rounded(row, 8), (round(x), round(y)), rounded(row, 8))


def chipBox(d, x, y, text, on, size=24, highlight=False):
    f = F("sans", size)
    w = tw(text, f) + 74
    h = round(size * 2.3)
    d.rounded_rectangle([x, y, x + w, y + h], 10, fill=(22, 24, 18) if on else (18, 19, 20), outline=LIME if on else EDGE, width=2)
    check(d, x + 18, y + h / 2 - 11, 22, on)
    d.text((x + 52, y + h / 2), text, font=f, fill=INK if on else DIM, anchor="lm")
    return x + w + 14


def dotsOn(img: Image.Image, pts, xy, keep, colour, r, glowOn=True, seen=None):
    base = ImageDraw.Draw(img)
    glowL = Image.new("RGB", img.size)
    g = ImageDraw.Draw(glowL)
    for k, pt in enumerate(pts):
        if seen is not None and seen[k] <= 0:
            continue
        x, y = xy(pt["lat"], pt["lon"])
        if not (-20 < x < L.W + 20 and -20 < y < L.H + 20):
            continue
        on = keep(pt)
        a = 1.0 if seen is None else seen[k]
        if on:
            base.ellipse([x - r, y - r, x + r, y + r], fill=scale(colour, a))
            if glowOn:
                g.ellipse([x - r * 2.6, y - r * 2.6, x + r * 2.6, y + r * 2.6], fill=scale(colour, 0.45 * a))
        else:
            base.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(56, 58, 60))
    if glowOn:
        glowL = glowL.filter(ImageFilter.GaussianBlur(9))
        img = Image.fromarray(np.clip(np.asarray(img, np.int16) + np.asarray(glowL, np.int16), 0, 255).astype(np.uint8))
    return img


def header(d, s, count: int, label: str, sub: str = ""):
    findLine(d, 0, 40, s["what"], s["where"], 20, hi=True, left=40)
    d.text((36, 74), f"{count}", font=F("mono", 104), fill=(246, 246, 244))
    d.text((40, 212), label, font=F("sans", 26), fill=(210, 210, 206))
    if sub:
        d.text((40, 248), sub, font=F("mono", 15), fill=DIM)


def sCount(s, n, find):
    """Shot 9: white dots light across the town while the count runs up; the list at the left, soft."""
    st, pts = find(s["streets"]), json.loads(find(s["points"]).read_text(encoding="utf8"))
    d0 = json.loads(st.read_text(encoding="utf8"))
    bs, photos = s["businesses"], [find(p) for p in s["photos"]]
    order = np.random.default_rng(3).permutation(len(pts))
    rank = np.empty(len(pts))
    rank[order] = np.arange(len(pts)) / len(pts)
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        z = s.get("zoom", 1.3) * (1 + 0.04 + 0.05 * p)
        img = streetMap(st, z, s.get("centre")).copy()
        xy = LC.proj(d0["bbox"], z, s.get("centre"))
        seen = np.clip((p * 1.5 - rank) * 5, 0, 1)
        img = dotsOn(img, pts, xy, lambda q: True, (236, 236, 236), 4.5, glowOn=False, seen=seen)
        shade = Image.new("RGB", (700, L.H), (8, 9, 10))
        img.paste(Image.blend(img.crop((0, 0, 700, L.H)), shade, 0.55), (0, 0))
        d = ImageDraw.Draw(img)
        header(d, s, round(s["count"] * min(1, p * 1.5)), s["label"])
        for k, b in enumerate(bs[:6]):
            listRow(img, 30, 300 + k * 74, b, photos[k % len(photos)], a=0.65 * seg(p, 0.05 + k * 0.04, 0.3 + k * 0.04), blur=2.5, tag="")
        out.append(np.asarray(img))
    return out


def sFilter(s, n, find):
    """Shot 10: filter chips switch on one by one, the count drops, kept dots turn lime with name tags; then the map
    darkens round one business and its lookup panels fill in, source by source."""
    st, pts = find(s["streets"]), json.loads(find(s["points"]).read_text(encoding="utf8"))
    d0 = json.loads(st.read_text(encoding="utf8"))
    bs, photos = s["businesses"], [find(p) for p in s["photos"]]
    T = s.get("seconds", 10.3)
    steps = s["filters"]  # [[label, at_seconds or null, count]]
    rules = {"No website": lambda q: q["site"] == "none", "Rated 4.5+": lambda q: q["rating"] >= 4.5, "20+ reviews": lambda q: q["reviews"] >= 20}
    out = []
    tags = np.random.default_rng(5)
    for i in range(n):
        p = i / max(1, n - 1)
        t = p * T
        z = s.get("zoom", 1.3) * 1.09 * (1 + 0.03 * p)
        lookup = seg(t, s.get("lookupAt", 5.6), s.get("lookupAt", 5.6) + 0.8)
        if lookup >= 1:
            out.append(np.asarray(lookupFrame(s, find, (t - s.get("lookupAt", 5.6) - 0.8) / (T - s.get("lookupAt", 5.6) - 0.8))))
            continue
        img = streetMap(st, z, s.get("centre")).copy()
        xy = LC.proj(d0["bbox"], z, s.get("centre"))
        active = [lab for lab, at, _ in steps if at is not None and t >= at]
        keep = lambda q: all(rules[a](q) for a in active if a in rules)
        img = dotsOn(img, pts, xy, keep, LIME if active else (236, 236, 236), 6 if active else 4.5, glowOn=bool(active))
        d = ImageDraw.Draw(img)
        if active:
            kept = [q for q in pts if keep(q)]
            rr = np.random.default_rng(len(kept))
            for k in rr.choice(len(kept), min(5, len(kept)), replace=False):
                x, y = xy(kept[k]["lat"], kept[k]["lon"])
                if 760 < x < L.W - 260 and 300 < y < L.H - 40:
                    nm = bs[int(k) % len(bs)]["name"]
                    f = F("bold", 16)
                    d.rounded_rectangle([x + 10, y - 16, x + 50 + tw(nm, f), y + 16], 16, fill=(24, 25, 26), outline=(90, 92, 90), width=2)
                    d.ellipse([x + 16, y - 10, x + 36, y + 10], fill=(90, 92, 94))
                    d.text((x + 42, y), nm, font=f, fill=INK, anchor="lm")
        count = s["count"]
        for lab, at, c in steps:
            if at is not None and t >= at:
                count = c
        shade = Image.new("RGB", (680, L.H), (8, 9, 10))
        img.paste(Image.blend(img.crop((0, 0, 680, L.H)), shade, 0.7), (0, 0))
        d = ImageDraw.Draw(img)
        header(d, s, count, s["label"], f"filtered from {s['count']}" if active else "")
        x = 300
        for lab, at, c in steps:
            x = chipBox(d, x, 92, lab, at is not None and t >= at)
        nxt = [at for _, at, _ in steps if at is not None and at > t]
        if nxt:
            k = [at for _, at, _ in steps].index(nxt[0])
            cx_ = 300 + sum(tw(steps[j][0], F("sans", 24)) + 88 for j in range(k)) + 30
            img = L.pointer(img, cx_ + 10, 128, 1.0)
            d = ImageDraw.Draw(img)
        scroll = (t * 40) % 74
        for k, b in enumerate(bs[:9]):
            listRow(img, 30, 290 + k * 74 - scroll, b, photos[k % len(photos)], a=1.0)
        img.paste(Image.new("RGB", (680, 30), (8, 9, 10)), (0, 262))
        if lookup > 0:
            img = Image.blend(img, lookupFrame(s, find, 0), lookup)
        out.append(np.asarray(img))
    return out


def lookupFrame(s, find, p: float) -> Image.Image:
    """One business in the middle of the map, five sources each side filling in."""
    st = find(s["streets"])
    b = s["businesses"][0]
    img = streetMap(st, s.get("zoom", 1.3) * 2.6, s.get("lookupCentre", s.get("centre")), labels=False).copy()
    img = Image.blend(img, Image.new("RGB", img.size, (6, 7, 8)), 0.35)
    d = ImageDraw.Draw(img)
    cx, cy = L.W / 2, 420
    # spokes
    left, right = s["left"], s["right"]
    for side, rows in ((-1, left), (1, right)):
        for k in range(len(rows)):
            y = 150 + k * 142
            x0 = cx + side * 190
            x1 = cx + side * 470
            d.line([(x0, cy - 40 + k * 20), ((x0 + x1) / 2, cy - 40 + k * 20), ((x0 + x1) / 2, y), (x1, y)], fill=(150, 170, 70) if p > 0.1 * k else (60, 62, 60), width=2)
    d.line([(cx, cy + 120), (cx, 790)], fill=LIME, width=3)
    d.ellipse([cx - 14, 776, cx + 14, 804], fill=LIME)
    # the card
    cw, ch = 400, 330
    c = Image.new("RGB", (cw, ch), (22, 23, 24))
    c.paste(photoOf(find(s["hero"]), cw - 16, 170), (8, 8))
    cd = ImageDraw.Draw(c)
    cd.text((20, 196), b["name"], font=F("bold", 28), fill=INK)
    cd.text((20, 236), f"{b['rating']}", font=F("sans", 15), fill=DIM, anchor="lm")
    sx = stars(cd, 48, 236, 12)
    cd.text((sx + 4, 236), f"({b['reviews']}) · {b['kind']} · {b['area']}", font=F("sans", 15), fill=DIM, anchor="lm")
    done = min(10, int(p * 12))
    cd.text((20, 284), "LOOKING IT UP" if done < 10 else "DONE", font=F("mono", 13), fill=DIM)
    cd.text((cw - 20, 284), f"{done} / 10", font=F("mono", 13), fill=DIM, anchor="ra")
    cd.rounded_rectangle([20, 308, cw - 20, 312], 2, fill=(40, 42, 44))
    cd.rounded_rectangle([20, 308, 20 + (cw - 40) * done / 10, 312], 2, fill=LIME)
    img.paste(rounded(c, 18), (round(cx - cw / 2), round(cy - ch / 2)), rounded(c, 18))
    d = ImageDraw.Draw(img)
    for side, rows in ((-1, left), (1, right)):
        for k, (lab, src, val) in enumerate(rows):
            y = 150 + k * 142
            x = 40 if side < 0 else L.W - 40 - 540
            d.rounded_rectangle([x, y - 50, x + 540, y + 50], 14, fill=(20, 21, 22), outline=EDGE, width=2)
            d.ellipse([x + 22, y - 22, x + 66, y + 22], outline=(80, 82, 84), width=2)
            d.text((x + 92, y - 22), lab, font=F("mono", 13), fill=DIM, anchor="lm")
            d.text((x + 500, y - 22), src, font=F("mono", 12), fill=DIM, anchor="rm")
            got = p > 0.12 + 0.09 * k + (0.04 if side > 0 else 0)
            if got:
                col = RED if val.startswith("None") else INK
                d.text((x + 92, y + 12), val, font=F("sans", 24), fill=col, anchor="lm")
                check(d, x + 496, y + 2, 20)
            else:
                d.rounded_rectangle([x + 92, y + 8, x + 330, y + 16], 4, fill=(48, 50, 52))
                d.text((x + 470, y + 12), "fetching", font=F("mono", 12), fill=FAINT, anchor="rm")
                d.arc([x + 490, y + 2, x + 512, y + 24], 0, 270, fill=DIM, width=2)
    return img


def table(img: Image.Image, top: float, s, highlight: bool = True, rows: int = 11):
    d = ImageDraw.Draw(img)
    x0, x1 = 60, L.W - 60
    d.text((x0, top), s["tableTitle"], font=F("mono", 16), fill=LIME, anchor="lm")
    d.text((x1, top), s["tableCount"], font=F("mono", 16), fill=INK, anchor="rm")
    d.rounded_rectangle([x0, top + 24, x1, top + 24 + 44 + rows * 46], 12, fill=(16, 17, 18), outline=EDGE)
    cols = [(x0 + 20, "#"), (x0 + 70, "BUSINESS"), (x0 + 520, "RATING"), (x0 + 680, "PHONE"), (x0 + 880, "WEBSITE"), (x0 + 1060, "INSTAGRAM"),
            (x0 + 1280, "REVIEWS/MO"), (x0 + 1440, "REPLIES"), (x0 + 1580, "REPORT")]
    for x, h in cols:
        d.text((x, top + 46), h, font=F("mono", 12), fill=DIM, anchor="lm")
    bs = s["businesses"]
    for k in range(rows):
        b = bs[k % len(bs)]
        y = top + 92 + k * 46
        fade = max(0.25, 1 - max(0, k - 7) * 0.25)
        if k == 0 and highlight:
            d.rectangle([x0 + 2, y - 22, x1 - 2, y + 22], fill=(40, 46, 18))
        c = scale(INK, fade)
        d.text((x0 + 20, y), str(k + 1), font=F("mono", 13), fill=scale(DIM, fade), anchor="lm")
        img.paste(photoOf(s["_photos"][k % len(s["_photos"])], 28, 28), (x0 + 70, round(y - 14)))
        d.text((x0 + 110, y), b["name"], font=F("bold", 17), fill=c, anchor="lm")
        d.text((x0 + 520, y), f"{b['rating']} ★ ({b['reviews']})", font=F("sans", 16), fill=c, anchor="lm")
        d.text((x0 + 680, y), b["phone"], font=F("mono", 14), fill=c, anchor="lm")
        d.text((x0 + 880, y), "none", font=F("mono", 14), fill=scale(RED, fade), anchor="lm")
        d.text((x0 + 1060, y), b.get("insta", "—"), font=F("sans", 15), fill=c, anchor="lm")
        d.text((x0 + 1280, y), str(b.get("perMonth", 3)), font=F("mono", 14), fill=c, anchor="lm")
        d.text((x0 + 1440, y), b.get("replies", "38%"), font=F("mono", 14), fill=c, anchor="lm")
        if k < 8:
            check(d, x0 + 1580, y - 9, 18)
            d.text((x0 + 1606, y), "READY", font=F("mono", 12), fill=LIME, anchor="lm")


def sTable(s, n, find):
    """Shots 12 and 14: the kicker and the big number over the leads table, the table sliding up into place."""
    s = {**s, "_photos": [find(p) for p in s["photos"]]}
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        img = blank()
        d = ImageDraw.Draw(img)
        rise = 1 - seg(p, 0, 0.35) if s.get("rise") else 0
        d.text((L.W / 2, 56 - 40 * rise), s["kicker"], font=F("mono", 22), fill=LIME, anchor="mm")
        d.text((L.W / 2, 160 - 40 * rise), s["big"], font=F("monoB", 150), fill=(250, 250, 248), anchor="mm")
        table(img, 300 + 300 * rise, s)
        out.append(np.asarray(img))
    return out


def tabPage(s, find, tab: int, scroll: float, sub: float) -> Image.Image:
    img = blank()
    d = ImageDraw.Draw(img)
    b = s["businesses"][0]
    x0, x1 = 60, L.W - 60
    y = 40 - scroll
    d.rounded_rectangle([x0, 16 - scroll, x1, 66 - scroll], 4, fill=(40, 46, 18))
    d.text((x0 + 20, 41 - scroll), f"1    {b['name']}      {b['rating']} ★ ({b['reviews']})      {b['phone']}      website: none      READY", font=F("mono", 14), fill=INK, anchor="lm")
    y = 100 - scroll
    img.paste(photoOf(find(s["hero"]), 150, 100), (x0, round(y)))
    d.text((x0 + 180, y + 8), b["name"], font=F("sans", 46), fill=(250, 250, 248))
    d.text((x0 + 180, y + 74), f"{b['rating']}", font=F("sans", 20), fill=DIM, anchor="lm")
    sx = stars(d, x0 + 214, y + 74, 16)
    d.text((sx + 6, y + 74), f"({b['reviews']}) · {b['kind']} · {b['area']} · ", font=F("sans", 20), fill=DIM, anchor="lm")
    d.text((sx + 6 + tw(f"({b['reviews']}) · {b['kind']} · {b['area']} · ", F("sans", 20)), y + 74), "Open", font=F("sans", 20), fill=(120, 220, 110), anchor="lm")
    pill = "10 LOOKUPS · 6 SOURCES"
    pw = tw(pill, F("mono", 14)) + 60
    d.rounded_rectangle([x1 - pw, y + 26, x1, y + 62], 18, outline=LIME, width=2)
    check(d, x1 - pw + 14, y + 35, 18)
    d.text((x1 - pw + 42, y + 44), pill, font=F("mono", 14), fill=LIME, anchor="lm")
    ty = y + 150
    names = s["tabs"]
    x = x0 + 16
    for k, name in enumerate(names):
        f = F("sans", 22)
        d.text((x, ty), name, font=f, fill=INK if k == tab else DIM, anchor="lm")
        if k == tab:
            d.rectangle([x - 6, ty + 26, x + tw(name, f) + 6, ty + 29], fill=LIME)
        x += tw(name, f) + 60
    d.line([(x0, ty + 30), (x1, ty + 30)], fill=EDGE)
    top = ty + 70
    sec = s["sections"][tab]
    d.text((x0, top), sec["kicker"], font=F("mono", 15), fill=LIME)
    d.text((x0, top + 28), sec["title"], font=F("sans", 44), fill=(250, 250, 248))
    if sec.get("note"):
        for k, line in enumerate(sec["note"]):
            d.text((x1, top + 30 + k * 26), line, font=F("sans", 20), fill=DIM, anchor="ra")
    by = top + 120
    kind = sec["kind"]
    if kind == "contact":
        rows = s["left"] + s["right"]
        for k, (lab, src, val) in enumerate(rows):
            cx = x0 + (k % 2) * ((x1 - x0) / 2 + 10)
            cy = by + (k // 2) * 96
            w = (x1 - x0) / 2 - 10
            d.rounded_rectangle([cx, cy, cx + w, cy + 80], 12, fill=(18, 19, 20), outline=EDGE)
            d.ellipse([cx + 20, cy + 22, cx + 56, cy + 58], outline=(80, 82, 84), width=2)
            d.text((cx + 80, cy + 22), lab, font=F("mono", 13), fill=DIM)
            d.text((cx + 80, cy + 44), val, font=F("sans", 24), fill=RED if val.startswith("None") else INK)
            d.text((cx + w - 20, cy + 24), src, font=F("mono", 12), fill=DIM, anchor="ra")
            check(d, cx + w - 40, cy + 46, 20)
    elif kind == "competition":
        d.rounded_rectangle([x0, by, x0 + 640, by + 520], 14, fill=(16, 17, 18), outline=EDGE)
        cx, cy = x0 + 320, by + 260
        for r in (230, 160, 90):
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(60, 70, 36), width=2)
        ang = sub * 540
        d.pieslice([cx - 230, cy - 230, cx + 230, cy + 230], ang - 40, ang, fill=(36, 44, 18))
        rng = np.random.default_rng(9)
        for k in range(sec["found"]):
            a, r = rng.uniform(0, 360), rng.uniform(40, 220)
            px, py = cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))
            if (ang - a) % 360 < 360 * min(1, sub * 1.6):
                d.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(200, 200, 196))
        d.ellipse([cx - 11, cy - 11, cx + 11, cy + 11], fill=LIME)
        d.rounded_rectangle([x0 + 670, by, x1, by + 520], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((x0 + 700, by + 30), sec["listTitle"], font=F("mono", 14), fill=DIM)
        for k, (nm, dist, site, rank) in enumerate(sec["rows"]):
            yy = by + 90 + k * 76
            me = nm == b["name"]
            if me:
                d.rounded_rectangle([x0 + 690, yy - 30, x1 - 20, yy + 30], 8, fill=(34, 40, 16))
            d.text((x0 + 710, yy), f"#{rank}", font=F("mono", 22), fill=LIME if me else DIM, anchor="lm")
            d.text((x0 + 790, yy), nm, font=F("bold", 22), fill=INK, anchor="lm")
            d.text((x0 + 1180, yy), dist, font=F("mono", 16), fill=DIM, anchor="lm")
            d.text((x1 - 40, yy), site, font=F("mono", 16), fill=RED if site == "no website" else (120, 220, 110), anchor="rm")
    elif kind == "reviews":
        d.rounded_rectangle([x0, by, x0 + 420, by + 330], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((x0 + 28, by + 30), "RATING", font=F("mono", 13), fill=DIM)
        d.text((x0 + 28, by + 60), str(b["rating"]), font=F("sans", 84), fill=(250, 250, 248))
        stars(d, x0 + 170, by + 100, 22)
        d.text((x0 + 170, by + 128), f"{b['reviews']} reviews on Google", font=F("sans", 16), fill=DIM)
        for k, (st_, frac) in enumerate([(5, 0.94), (4, 0.04), (3, 0.01), (2, 0.0), (1, 0.01)]):
            yy = by + 190 + k * 26
            d.text((x0 + 28, yy), str(st_), font=F("mono", 13), fill=DIM, anchor="lm")
            d.rounded_rectangle([x0 + 52, yy - 3, x0 + 380, yy + 3], 3, fill=(40, 42, 44))
            d.rounded_rectangle([x0 + 52, yy - 3, x0 + 52 + 328 * frac * seg(sub, 0, 0.5), yy + 3], 3, fill=(255, 196, 40))
        d.rounded_rectangle([x0 + 440, by, x0 + 760, by + 330], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((x0 + 468, by + 30), "REPLY RATE", font=F("mono", 13), fill=DIM)
        rc = (x0 + 600, by + 170)
        d.ellipse([rc[0] - 80, rc[1] - 80, rc[0] + 80, rc[1] + 80], outline=(40, 42, 44), width=12)
        d.arc([rc[0] - 80, rc[1] - 80, rc[0] + 80, rc[1] + 80], -90, -90 + 360 * sec["reply"] / 100 * seg(sub, 0, 0.5), fill=LIME, width=12)
        d.text(rc, f"{sec['reply']}%", font=F("sans", 40), fill=INK, anchor="mm")
        d.text((rc[0], by + 290), sec["replyNote"], font=F("sans", 16), fill=DIM, anchor="mm")
        d.rounded_rectangle([x0 + 780, by, x1, by + 330], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((x0 + 808, by + 30), "WHAT CUSTOMERS TALK ABOUT", font=F("mono", 13), fill=DIM)
        top_ = max(c for _, c in sec["topics"])
        for k, (nm, c) in enumerate(sec["topics"]):
            yy = by + 84 + k * 50
            d.text((x0 + 808, yy), nm, font=F("bold", 20), fill=INK, anchor="lm")
            col = RED if k == len(sec["topics"]) - 1 else LIME
            d.rounded_rectangle([x0 + 1010, yy - 6, x0 + 1010 + 600 * c / top_ * seg(sub, 0.1, 0.6), yy + 6], 6, fill=col)
            d.text((x1 - 24, yy), f"{c} reviews", font=F("mono", 13), fill=DIM, anchor="rm")
    elif kind == "plan":
        for k, (head, line1, line2) in enumerate(sec["cards"]):
            cx = x0 + k * 300
            a = seg(sub, 0.05 + k * 0.1, 0.3 + k * 0.1)
            d.rounded_rectangle([cx, by, cx + 280, by + 300], 14, fill=(18, 19, 20), outline=mix(EDGE, LIME, a), width=2)
            d.text((cx + 22, by + 28), head, font=F("mono", 14), fill=LIME)
            d.text((cx + 22, by + 64), line1, font=F("bold", 24), fill=INK)
            for j, ln in enumerate(line2):
                d.text((cx + 22, by + 110 + j * 30), ln, font=F("sans", 19), fill=DIM)
            d.line([(cx + 140, by + 300), (cx + 140, by + 360), (x0 + 450, by + 360), (x0 + 450, by + 400)], fill=scale(LIME, a), width=2)
        a = seg(sub, 0.45, 0.7)
        pw = 600
        d.rounded_rectangle([x0 + 150, by + 400, x0 + 150 + pw, by + 470], 35, fill=(24, 28, 14), outline=scale(LIME, max(0.3, a)), width=3)
        d.text((x0 + 190, by + 435), sec["pill"], font=F("sans", 26), fill=INK, anchor="lm")
        tg = sec["pillTag"]
        d.rounded_rectangle([x0 + 150 + pw - 30 - tw(tg, F("mono", 13)) - 24, by + 420, x0 + 150 + pw - 30, by + 450], 15, fill=scale(LIME, max(0.3, a)))
        d.text((x0 + 150 + pw - 42, by + 435), tg, font=F("mono", 13), fill=(16, 18, 10), anchor="rm")
        bx = x0 + 960
        d.rounded_rectangle([bx, by, x1, by + 300], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((bx + 28, by + 28), sec["chartTitle"], font=F("mono", 13), fill=DIM)
        d.text((bx + 28, by + 70), sec["chartBig"], font=F("sans", 110), fill=LIME)
        d.text((bx + 28, by + 220), sec["chartNote"], font=F("sans", 20), fill=INK)
        vals = sec["bars"]
        for k, (lab, v) in enumerate(vals):
            h = 200 * v / max(x for _, x in vals) * seg(sub, 0.2 + k * 0.08, 0.5 + k * 0.08)
            x = bx + 300 + k * 140
            d.rounded_rectangle([x, by + 250 - h, x + 110, by + 250], 6, fill=LIME if k == len(vals) - 1 else (110, 130, 40))
            d.text((x + 55, by + 270), lab, font=F("mono", 12), fill=DIM, anchor="mm")
            d.text((x + 55, by + 236 - h), str(v), font=F("mono", 14), fill=INK, anchor="mm")
        d.rounded_rectangle([bx, by + 320, x1, by + 520], 14, fill=(16, 17, 18), outline=EDGE)
        d.text((bx + 28, by + 344), sec["nearTitle"], font=F("mono", 13), fill=DIM)
        for k, (nm, v, mine) in enumerate(sec["near"]):
            yy = by + 390 + k * 30
            d.text((bx + 28, yy), nm, font=F("bold", 16), fill=LIME if mine else INK, anchor="lm")
            d.rounded_rectangle([bx + 300, yy - 4, bx + 300 + 440 * v * seg(sub, 0.3, 0.7), yy + 4], 4, fill=LIME if mine else (150, 152, 154))
    return img


def sTabs(s, n, find):
    """Shot 13: the business page: the row it came from at the top, then the tabs one after another, each scrolling
    a little as it fills."""
    plan = s["plan"]  # [[tab, from_seconds, to_seconds]]
    T = s.get("seconds", 12.3)
    out = []
    for i in range(n):
        t = i / max(1, n - 1) * T
        tab, a, b_ = next(((k, a, b) for k, a, b in plan if a <= t < b), plan[-1])
        sub = (t - a) / max(0.01, b_ - a)
        out.append(np.asarray(tabPage(s, find, tab, 40 * sub, sub)))
    return out


def sOpen(s, n, find):
    """Shot 15: a white rounded square opening out of black."""
    out = []
    for i in range(n):
        p = i / max(1, n - 1)
        img = blank((0, 0, 0))
        d = ImageDraw.Draw(img)
        w = 180 + 260 * ease(p)
        d.rounded_rectangle([L.W / 2 - w, L.H / 2 - w, L.W / 2 + w, L.H / 2 + w], 46, fill=(250, 250, 248))
        out.append(np.asarray(img))
    return out


def tile(path: Path | None, text: str, size: int, colour) -> Image.Image:
    colour = tuple(colour)
    key = ("tile", str(path), text, size, colour)
    if key in _cache:
        return _cache[key]
    t = Image.new("RGB", (size, size), (255, 255, 255))
    d = ImageDraw.Draw(t)
    if path:
        t.paste(photoOf(path, size - 8, size - 8), (4, 4))
    else:
        d.rounded_rectangle([4, 4, size - 4, size - 4], size // 5, fill=colour)
        d.text((size / 2, size / 2), text, font=F("bold", size * 0.42), fill=(255, 255, 255), anchor="mm")
    out = rounded(t, size // 4)
    sh = Image.new("RGBA", (size + 20, size + 20), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([10, 14, size + 10, size + 14], size // 4, fill=(0, 0, 0, 40))
    sh = sh.filter(ImageFilter.GaussianBlur(5))
    sh.alpha_composite(out, (10, 10))
    _cache[key] = sh
    return sh


def sEnd(s, n, find):
    """Shot 17: white; tiles float in round the logo and name while two lines change under it, everything fades,
    then the closing card: logo, product name, 'for' and a row of tiles, and a dark command pill."""
    T = s.get("seconds", 8.83)
    logo = Image.open(find(s["logo"])).convert("RGBA")
    photos = [find(p) for p in s["photos"]]
    rng = np.random.default_rng(4)
    tiles = []
    for k in range(26):
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(380, 640)
        sz = int(rng.choice([56, 68, 80, 92]))
        src = photos[k % len(photos)] if k % 3 == 0 else None
        word, col = s["tiles"][k % len(s["tiles"])]
        tiles.append((a, r, sz, src, word, col, rng.uniform(0, 1)))
    out = []
    for i in range(n):
        t = i / max(1, n - 1) * T
        img = Image.new("RGBA", (L.W, L.H), (250, 250, 248, 255))
        d = ImageDraw.Draw(img)
        fade = 1 - seg(t, 3.9, 4.8)
        if fade > 0:
            for a, r, sz, src, word, col, ph in tiles:
                come = seg(t, ph * 0.8, ph * 0.8 + 0.9)
                rr = r * (1.25 - 0.25 * come) * (1 + 0.04 * t)
                x, y = L.W / 2 + rr * math.cos(a + t * 0.05) * 1.35, L.H / 2 + rr * math.sin(a + t * 0.05) * 0.85
                tl = tile(src, word, sz, col)
                tl = tl.copy()
                tl.putalpha(Image.eval(tl.getchannel("A"), lambda v: int(v * come * fade)))
                img.alpha_composite(tl, (round(x - tl.width / 2), round(y - tl.height / 2)))
            lh = 96
            lg = logo.resize((lh, lh), Image.LANCZOS)
            lg.putalpha(Image.eval(lg.getchannel("A"), lambda v: int(v * fade)))
            f = F("bold", 84)
            w = lh + 24 + tw(s["name"], f)
            img.alpha_composite(lg, (round(L.W / 2 - w / 2), 440))
            d.text((L.W / 2 - w / 2 + lh + 24, 488), s["name"], font=f, fill=mix((250, 250, 248), (14, 14, 16), fade), anchor="lm")
            line = s["lines"][0] if t < 2.6 else s["lines"][1]
            d.text((L.W / 2, 600), line, font=F("sans", 50), fill=mix((250, 250, 248), (20, 20, 22), fade * seg(t, 1.2, 1.6)), anchor="mm")
        a = seg(t, 5.6, 6.2)
        if a > 0:
            ink = mix((250, 250, 248), (14, 14, 16), a)
            lg = logo.resize((40, 40), Image.LANCZOS)
            lg.putalpha(Image.eval(lg.getchannel("A"), lambda v: int(v * a)))
            f = F("bold", 30)
            w = 52 + tw(s["name"], f)
            img.alpha_composite(lg, (round(L.W / 2 - w / 2), 300))
            d.text((L.W / 2 - w / 2 + 52, 320), s["name"], font=f, fill=ink, anchor="lm")
            d.text((L.W / 2, 420), s["product"], font=F("sans", 66), fill=ink, anchor="mm")
            fw = F("sans", 66)
            words = s["for"]
            fx = L.W / 2 - (tw("for ", fw) + len(words) * 70) / 2
            d.text((fx, 510), "for", font=fw, fill=ink, anchor="lm")
            for k, (word, col) in enumerate(words):
                tl = tile(None, word, 60, col).copy()
                tl.putalpha(Image.eval(tl.getchannel("A"), lambda v: int(v * seg(t, 6.0 + k * 0.15, 6.4 + k * 0.15))))
                img.alpha_composite(tl, (round(fx + tw("for ", fw) + k * 70 - 10), 470))
            pw = tw(s["command"], F("mono", 22)) + 80
            d.rounded_rectangle([L.W / 2 - pw / 2, 610, L.W / 2 + pw / 2, 676], 10, fill=mix((250, 250, 248), (24, 26, 22), a))
            d.text((L.W / 2, 643), s["command"], font=F("mono", 22), fill=mix((250, 250, 248), LIME, a), anchor="mm")
        out.append(np.asarray(img.convert("RGB")))
    return out


SCENES = {"title": sTitle, "white": sWhite, "search": sSearch, "focus": sFocus, "zoom": sZoom, "water": sWater, "streets": sStreets,
          "count": sCount, "filter": sFilter, "lookup": lambda s, n, find: [np.asarray(lookupFrame(s, find, 0.6 + 0.4 * i / max(1, n - 1))) for i in range(n)],
          "table": sTable, "tabs": sTabs, "open": sOpen, "end": sEnd}


def scene(s: dict, n: int, find, data: dict) -> list[np.ndarray]:
    return SCENES[s["scene"]]({**data, **s}, n, find)
