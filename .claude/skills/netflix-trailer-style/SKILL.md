---
name: netflix-trailer-style
description: "Use when making a launch video cut like a film trailer. Word-by-word bloom, cream flash cuts, exposure ramps."
---

# Netflix-trailer style (text appear, flash cuts, exposure ramps)

The look of [@_ganimate_'s trailer-style launch video](https://x.com/_ganimate_/status/2126774415220429065), measured
frame by frame and rebuilt in EffectCraft. Builder, validator and the full rule table:
[`video/netflixTrailer`](../../video/netflixTrailer/README.md). Worked example: [`projects/netflix-trailer`](../../projects/netflix-trailer/README.md).

## Do it

1. Get the VO, transcribe it (`video/streamerVertical/scripts/transcribe.py`), and write `projects/<name>/trailer.json`
   from the example: cuts on the spoken words, one word layer per spoken word, flashes on the big cuts, a ramp into
   each flash.
2. `uv run --no-project --with pillow --with numpy python video/netflixTrailer/build.py projects/<name>/trailer.json`
3. `uv run --no-project --with numpy python video/netflixTrailer/validate.py projects/<name>/<name>.ecproj` until exit 0.
4. Render a frame sheet with `sheet.py` and LOOK at it (bloom on the first word, flash frames, the big scroll).
5. `python video/streamerVertical/scripts/render_chunks.py ...` then `validate.py ... --video` on the render.

## The rules that make it read as a trailer

- **Words appear one at a time on the spoken word**, one text layer per word, centred line, ~72 px Satoshi Medium in
  cream `#F5F1E4`. Most lines are laid out complete and fill in place; some re-centre on every word (hard jump).
- **Only the first word of a line blooms in**: Gaussian blur 6 x (1-u)^2 plus Glow Based On **Alpha**, threshold 0,
  radius 70, intensity 5 x (1-u)^1.5, u over **7 frames (0.233 s)**. Later words hard-cut in. Glow on Color Channels
  at a threshold barely shows on thin type: use Alpha.
- **Emphasis word one weight up** (Bold), never a colour change.
- **Typewriter only for the opener and the URL**: Range Selector Square shape (Ramp Up shows every character at once).
- **Flash frames are 1-2 frames of solid cream**, `#F2EEDF` in the B&W half and `#E5DAB8` in colour, on top of
  everything including the type.
- **Every flash gets an exposure ramp before it**: 0.1-0.33 s, +1.0 to +1.8 stops, expo-in with u reaching 1 on the
  frame before the flash (otherwise a 3-frame ramp never gets bright), gamma lifted with it so the dark card comes up
  too, a glow riding it with a high threshold (70) so the type glows instead of turning into a blob.
- **The logo end is a slow ramp** (+1.3 stops, u^1.8 over 2.5 s) behind a crisp URL, then a hard cut to the dark card
  with a 0.13 s afterglow.
- **Grade**: B&W with cream highlights and heavy grain for the opening, then muted colour (Tritone teal-black /
  cream at 30 % original). Cards are dark with a soft centre light; the B&W cards have a giant blurred cursive swirl.
- No letterbox. Crop baked-in bars off stills before they go in (the builder does), or they show as dark strips.

## Pitfalls

- `layer.timing`: set in, out, in, out (one out before in is silently clamped).
- Placeholder stills: label them (`placeholderLabels`), they're there for timing and grade, not content.
- The validator's video check flags a ramp that brightens less than x1.25: on a bright placeholder, raise `stops`.
