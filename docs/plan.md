# plan.json: from an idea to a film

A plan is the short version of a film: the story's beats as shots, each with a length in beats and either a search
query or a file. `log-craft plan <plan.json>` does the rest:

- finds the music's beats and its drop;
- places every shot on the beat grid so the shot marked `"drop": true` starts on the drop;
- with `music.find`, searches free music (Openverse: Jamendo and others, only licences that allow commercial use
  and changes), and cuts the stretch of the song that puts its drop where the plan's drop shot is;
- speaks every shot's `say` line with Kokoro, a free local voice, and places it on that shot with captions;
- for each `find`, searches every ready source at once and picks the best match, skipping anything the channel used
  before: video from Pixabay and Coverr (free keys), NASA, Wikimedia Commons and the Internet Archive (no key);
  photos from Wikimedia Commons, Openverse and NASA (no key). If nothing matches, it tries again with fewer words and
  says so. A long film is cut to a 30 s window past its titles as it downloads, so it isn't fetched whole;
- writes `film.json` and `credits.json` (source, author, licence, page for every download) next to the plan.

Then `log-craft film film.json --quality draft` renders it, or `log-craft plan plan.json --render` does both.

## Order of work

1. One-sentence idea. Write the script or beat list and run it through the five viral-story gates (`viralStory`
   prompt). Save it as `story.md` next to the plan; `film` refuses to render until all five gates pass.
2. Write `plan.json`. Every shot serves a gate: the hook, the open question, a picture, the payoff, the share line.
3. `plan`, then look at the contact sheet. Fix shots whose footage doesn't fit (change the `find`, or give `src`).
4. Show the owner the draft. Only then render at full quality.

## Shape

```json
{
  "title": "Coffee runs the world",
  "idea": "the drug every office runs on was once banned",
  "style": "launchTrailer",
  "channel": "example",
  "story": "story.md",
  "accent": [255, 176, 0],
  "music": { "find": "dark epic trailer" },
  "voice": { "name": "am_michael" },
  "shots": [
    { "kind": "video", "find": "city traffic night timelapse", "beats": 2 },
    { "kind": "text", "text": "Mecca, 1511.", "say": "In fifteen eleven, Mecca banned it.", "beats": 4 },
    { "kind": "video", "find": "coffee beans roasting", "word": "BANNED", "accent": 0, "beats": 2 },
    { "kind": "chrome", "text": "COFFEE", "drop": true, "beats": 2 },
    { "kind": "number", "text": "2B", "find": "coffee cup", "note": "cups a day", "beats": 3 },
    { "kind": "pair", "plain": "Still", "italic": "legal.", "find": "espresso", "beats": 3 }
  ]
}
```

- `beats` is the shot's length in music beats (default 2). Shots before the drop are stretched or squeezed in whole
  beats so the drop shot lands on the drop. Fast cuts: 1 beat. A held line of text: 3 to 4.
- `music`: `file` (your own track) or `find` (a genre and a mood: "dark trap", "epic trailer"). `gain` defaults to 0.85.
- `say` on a shot: a narrator line that starts with that shot. Write numbers as they are spoken ("fifteen
  eleven", not "1511"). `plan` warns when a line is longer than the time before the next line; give those shots more
  beats or cut words. `voice.name`: Kokoro voices such as `am_michael`, `am_onyx`, `am_fenrir`, `bm_george`,
  `bm_lewis`; `voice.speed` defaults to 1.
- `"voice": {"engine": "elevenlabs", "name": "steven"}` (or `"id"`) records all lines in one ElevenLabs take with
  word timings instead. It costs credits: `plan` refuses until it runs with `--spend`, which only happens after the
  owner says yes. A take already recorded for the same lines is reused for free.
- `"make": "<prompt>"` on a picture shot generates it instead of finding it: a video shot gets an AI clip as long as
  the shot, a photo shot an AI image. `"music": { "make": "<prompt>" }` generates the track. These go through the
  router (`log-craft providers` lists every provider, its price and its key); paid providers run only with `--spend`,
  after the owner's yes, and every AI asset is marked `ai` in `credits.json` and named in a warning, so the post can
  say so. `"fallback": "make"` generates a shot whose `find` comes back empty.
- `"route": { "only": ["fal/"], "ignore": [...], "order": [...], "sort": "auto" | "free" | "quality" | "fast", "maxCost": 0.5 }`
  sets the router's choices for the whole plan (OpenRouter-style: `auto` is free first, then the best). Every call is
  logged with its provider, licence and cost in `work/plan/<name>/usage.jsonl`.
- `"sources": ["nasa", "commonsVideo"]` on the plan or on one shot searches only those sources. Ids: `pixabay`,
  `coverr`, `nasa`, `commonsVideo`, `archive` (video); `commons`, `openverse`, `nasa` (photos). `log-craft doctor`
  shows which need a key. `"footage": "archive"` is the same as `"sources": ["archive"]` (public domain only, for a
  period look or for media that can be shipped).
- `music.drop` (seconds) overrides the detected drop. Without a drop shot, shots run from 0 in order.
- Paths are read from the plan's folder first, then the repo root.
- `lines` (real soundbites): `{ "src": "talk.webm", "from": 12.3, "to": 15.0, "shot": 5 }` plays that part of the
  file from the start of shot 5, with word-by-word captions and the music ducked under it.
- `fx` (sound effects): `{ "src": "whoosh.mp3", "at": "drop", "gain": 0.4 }`.

## Looks

The same plan can come out in very different films. `"look"` picks one from `styles/launchTrailer/looks`
(`log-craft looks` lists them), each measured off a reference video:

| Look | From | Feel |
| --- | --- | --- |
| `mono` | @framesbysalman | Hard black and white, giant condensed words, one accent, chrome drop, shake on the beat |
| `cinema` | @Yogesh_vxo | Full colour, crushed and warm, 2.39 letterbox, cream serif cards, leaning words, whip cuts |
| `glitch` | @amioo1x | Neon colour, tall type, torn frames and colour splits on the beat, flash cuts, gold metal drop |
| `quiet` | @kitlangton | Calm natural colour, small serif type, slow pushes, plain cuts, no shake |

`log-craft frames plan.json` renders the same few shots in every look as one board in about 15 seconds: show it and
pick before rendering. Change parts of a look with `{ "base": "cinema", "letterbox": 0, "accent": [80, 200, 255] }`.
Nothing renders in a look nobody chose. `plan --render` without a look shows the style frames and asks which one
(Enter takes the one used least recently); with `--json` or no terminal, which is how agents run it, it refuses until
the plan has `"look"` or the command gets `--look cinema`. A channel refuses a film in the same look as its last one. `accent` at the top of a plan is a brand colour and overrides the
look's own: leave it out unless there is a brand.

## Shot kinds (launchTrailer)

| Kind | Fields | What it is |
| --- | --- | --- |
| `video` | `src` or `find`, `from`, `rate`, `tint`, `word`, `accent` | Moving footage, graded mono (`tint` colours it). With `word`, a slammed word over the darkened footage; `accent` is the index of the accent-coloured letter |
| `photo` | `src` or `find`, `focus`, `zoom`, `tint`, `said` | A still, graded, with a slow push |
| `portrait` | `src` (a cut-out PNG) | A person cut out on grey |
| `text` | `text`, `size` | One line of small type on black |
| `number` | `text`, `src` or `find`, `note` | A huge number filled with a photo |
| `word` | `text`, `accent`, optional `src`/`find` under it | A slammed word |
| `chrome` | `text`, `size` | A glowing chrome word: the drop |
| `prompt` | `text`, `hint` | A search box typing the text |
| `cart` | `item`, `qty`, `button`, `done` | An order card; the pointer clicks it |
| `dock` | `logos` (files), `pick` | A row of logos; the pointer picks one |
| `radar` | `found`, `label` | A radar finding dots |
| `headline` | `kicker`, `lines`, `source`, `mark` | A news headline; line `mark` highlighted |
| `pair` | `plain`, `italic`, optional `src`/`find` | Two words, sans and serif italic |
| `crt` | `src` or `find` (video), `from`, `said` | Footage on an old TV |
| `flicker` | `a`, `b` (two shots), `every` | Cuts between two shots every frame or two |
| `glitch` | `src` or `find`, `colour`, `zoom` | A photo torn into colour bands |
| `logo` | `src`, `height` | A logo on black: the end card |
| `smear` | `text` | Motion-smeared text |
| `dots` | `shape` (`keyhole`, `play`, `circle` or a logo PNG), `size`, `world`, `outline`, `word`, `scramble` | An icon or logo as a glowing dot grid over a dotted world map; `word` types in beside it, `scramble` resolves from random characters |
| `converge` | `shape`, `size` | Scattered points of light pull together into the logo, which lights up and glows |
| `mosaic` | `shape`, `photos` (paths, or `"shots"` for stills from the film's own clips) | The logo filled with tiny colour photos, which then break out into a collage |
| `globe` | `tint`, `size` | A dotted globe, land lit in the accent colour, turning as it shrinks away |
| `endcard` | `src` (logo), `name`, `height` | A small logo and wordmark, centred |

Any shot can take `"tag": "// ideas //"` (small chapter marks in two corners) and `"cut": "smear"`, `"flash"`, `"whip"` or `"cut"` to override the look's transition. `beats` can be a half (`0.5`) for the fast cuts of the `particle` look; sample: `films/particleSpot`.


Every shot also takes `push` (how far the camera pushes in over the shot).

## Rules that keep it good

- Image from frame 1. Never open on black text.
- The product, logo or brand arrives late, as the payoff (viral-story, gate 2).
- One accent colour. Everything else mono.
- A logo beside a person must be that person's company.
- Search queries describe what is in the frame ("hands typing on a laptop at night"), not the idea ("productivity").
