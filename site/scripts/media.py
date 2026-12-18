# Builds the site's media from log-craft's own output: web encodes of the films, short muted loops,
# posters, halftone stickers of the 3D mark, the OG card and the favicon.
# Run from the repo root: tools/python/Scripts/python.exe -X utf8 site/scripts/media.py
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path("site/public")
M = OUT / "media"
M.mkdir(parents=True, exist_ok=True)
(OUT / "stickers").mkdir(exist_ok=True)


def ff(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)


def loop(src, start, secs, name, width=960, poster=None):
    ff("-ss", str(start), "-t", str(secs), "-i", src, "-an", "-vf", f"scale={width}:-2,fps=24",
       "-c:v", "libx264", "-crf", "27", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(M / f"{name}.mp4"))
    ff("-ss", str(poster if poster is not None else start + secs / 2), "-i", src, "-frames:v", "1", "-vf", f"scale={width}:-2", "-q:v", "4", str(M / f"{name}.jpg"))


# The launch film, with sound.
ff("-i", "work/launch/v4/launchV6-voice.mp4", "-vf", "scale=1920:-2", "-c:v", "libx264", "-crf", "25", "-preset", "slow",
   "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(M / "launch.mp4"))
ff("-ss", "14.9", "-i", "work/launch/v4/launchV6-voice.mp4", "-frames:v", "1", "-vf", "scale=1920:-2", "-q:v", "3", str(M / "launch.jpg"))

# Feature loops: real log-craft output.
loop("out/demo.mp4", 2.0, 7, "footage")                                # public-domain archive, found by plan
loop("work/library/ai/mainframePanelPushIn.mp4", 0, 4, "ai")           # Veo 3.1, AI-generated (labelled on the page)
loop("work/launch/v4/launchV6-voice.mp4", 19.3, 8, "beat")              # the launch film's features, cut on the beats
loop("out/theQuestion-v8b.mp4", 183, 8, "dots")                         # The Question, the dots scene
loop("out/theQuestion-v8b.mp4", 30, 7, "question")
# Showcase posters and previews.
loop("out/demo.mp4", 0, 10, "demoPreview")
loop("out/particleSpot.mp4", 0, 14.5, "particlePreview", poster=9.6)
ff("-i", "out/post/thumbnail.jpg", "-vf", "scale=1280:-2", "-q:v", "3", str(M / "questionPoster.jpg"))
Image.open("work/trailer/demo-frames.png").convert("RGB").save(M / "looks.jpg", quality=86)

# Stickers: the 3D mark, halftoned in the log site's sticker colours.
COLOURS = {"orange": (255, 122, 20), "blue": (60, 90, 255), "green": (40, 210, 90), "pink": (255, 70, 200)}
for frame, colour in zip([130, 172, 96, 60], COLOURS):
    im = Image.open(f"work/launch/v5/mark/mark_{frame:04}.png").convert("RGBA")
    im = im.crop(im.split()[3].getbbox())
    a = im.split()[3]
    lum = np.asarray(im.convert("L"), np.float32) / 255
    inside = lum[np.asarray(a) > 128]
    lo, hi = np.percentile(inside, 3), np.percentile(inside, 97)
    lum = np.clip((lum - lo) / max(1e-3, hi - lo), 0, 1) ** 0.6
    h, w = lum.shape
    cell = 7
    dots = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(dots)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            r = cell * 0.55 * (1 - lum[min(h - 1, y + cell // 2), min(w - 1, x + cell // 2)])
            if r > 0.4:
                d.ellipse([x + cell / 2 - r, y + cell / 2 - r, x + cell / 2 + r, y + cell / 2 + r], 255)
    base = np.array(COLOURS[colour], np.float32)
    shade = base * (0.7 + 0.45 * lum[..., None]) + 60 * lum[..., None] ** 3
    ink = np.asarray(dots, np.float32)[..., None] / 255
    rgb = np.clip(shade * (1 - 0.45 * ink), 0, 255).astype(np.uint8)
    body = Image.fromarray(rgb).convert("RGBA")
    body.putalpha(a)
    # White sticker border.
    pad = 18
    canvas = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    big = Image.new("L", canvas.size, 0)
    big.paste(a, (pad, pad))
    border = big.filter(ImageFilter.MaxFilter(23)).filter(ImageFilter.GaussianBlur(1.2))
    canvas.paste(Image.new("RGBA", canvas.size, (255, 255, 255, 255)), (0, 0), border)
    canvas.alpha_composite(body, (pad, pad))
    canvas.thumbnail((520, 520))
    canvas.save(OUT / "stickers" / f"mark-{colour}.png", optimize=True)

# Favicon: white mark on the brand-blue squircle.
mark = Image.open("assets/brand/logCraftMark.png").convert("RGBA")
mark = mark.crop(mark.split()[3].getbbox())
def icon(size):
    s = size * 4
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.28), fill=(37, 99, 235, 255))
    m = mark.copy()
    m.thumbnail((int(s * 0.58), int(s * 0.58)))
    im.alpha_composite(m, ((s - m.width) // 2 + int(s * 0.03), (s - m.height) // 2))
    return im.resize((size, size), Image.LANCZOS)
icon(512).save(OUT / "icon-512.png")
icon(180).save(OUT / "apple-touch-icon.png")
icon(64).save(OUT / "favicon.png")
icon(48).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

# OG card, 1200x630.
og = Image.new("RGB", (1200, 630))
top, bottom = np.array([96, 165, 250]), np.array([37, 99, 235])
g = np.linspace(0, 1, 630)[:, None, None]
og = Image.fromarray((top * (1 - g) + bottom * g).repeat(1200, 1).astype(np.uint8))
try:
    bold = ImageFont.truetype("site/public/fonts/satoshi/Satoshi-Black.woff", 92)
    reg = ImageFont.truetype("site/public/fonts/satoshi/Satoshi-Medium.woff", 38)
except OSError:
    bold = ImageFont.truetype("assets/fonts/ArchivoBlack-Regular.ttf", 84)
    reg = ImageFont.truetype("assets/fonts/ArchivoBlack-Regular.ttf", 34)
d = ImageDraw.Draw(og)
st = Image.open(OUT / "stickers" / "mark-orange.png")
st.thumbnail((330, 330))
og.paste(st, (820, 150), st)
d.text((80, 190), "log-craft", font=bold, fill="white")
d.text((80, 310), "You direct.", font=reg, fill="white")
d.text((80, 360), "Your agent makes the film.", font=reg, fill="white")
d.text((80, 470), "Open source  ·  MIT  ·  bring your own keys", font=ImageFont.truetype(reg.path, 26), fill=(219, 234, 254))
og.save(OUT / "og.png", optimize=True)
print("done")
