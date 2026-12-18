# Commands

Run any command as `bun bin/logCraft.ts <command>`. Every command takes `--json`: progress goes to stderr, results to stdout. Media and work files stay in `work/` and `out/`.

| Command | What it does |
| --- | --- |
| `doctor`, `setup [part...]` | Check and install the tools (HyperFrames, EffectCraft, FFmpeg, Python, Kokoro, Blender) |
| `demo [--quality draft]` | Render the bundled demo offline |
| `templates` | List installed EffectCraft video frameworks (`netflixTrailer`, `streamerVertical`, `streamerIrl`), motion templates and skills |
| `template <framework> <config.json>` | Build an EffectCraft `.ecproj` from a JSON config, run its style validator, and optionally `--render` in 4 s chunks (`--out file.mp4`) |
| `validate <netflixTrailer\|streamerVertical> <project.ecproj>` | Validate an EffectCraft project (and optional `--video file.mp4`) against measured style rules |
| `cut <video> [--formats 9:16,1:1,4:5]` | Multi-platform reframe: `smart` (OpenCV face/saliency tracking), `blur` (full frame over ambient blur for UI/text), or `center` |
| `reverse <link or video>` | Take a reference apart into a brief, a suggested look and a draft plan |
| `compare <reference> <video>` | Score a remake 0 to 100 against its reference, with a side-by-side video |
| `providers [capability]` | The router's catalog: every source and model, free and paid |
| `generate <capability> "<prompt>"` | One job through the router: footage, photo, music, sfx, voice, image or video. Flags: `--provider a,b`, `--sort free\|quality\|fast`, `--max-cost usd`, `--spend` |
| `looks`, `frames <plan.json> [--looks a,b]` | The trailer looks, and style frames of a plan in every look on one board |
| `plan <plan.json> [--render] [--spend]` | A short plan into `film.json` and `credits.json`: beats and drop, footage and music, narration |
| `film <film.json>` | Render a film (`launchTrailer`, `redEdit`, or HyperFrames): story gate, beat grid, narration, mix, render, contact sheet, sound check. Flags: `--quality draft\|looks\|delivery`, `--format wide\|tall\|feed`, `--build-only`, `--allow-twin`, `--skip-story` |
| `channel [<name> ...]` | Channels, their history and your verdicts |
| `study <field> <video...>` | Measure a set of references into a field grammar |
| `remix <video> [--name <style>]` | Cuts, pacing and a frame sheet from one reference; a draft style |
| `make <brief.json>` | The brief pipeline: gather live pages and photos, build, render |
| `render <project>` | Render a HyperFrames project to `out/` |
| `footage <plan.json>` | Search the footage libraries per shot, with licences and a review page |
| `ingest <bank> <clips or folders>` | Log your own footage: word timings, shots, faces, fillers, retakes, ranges to keep |
| `bank <bank> [search "<words>" \| rough <clip>]` | Find moments by what was said or by tag; cut a clean talking-head pass |
| `scout [...]` | Read X for outliers, rising posts, hooks and trends (read only, never posts) |
