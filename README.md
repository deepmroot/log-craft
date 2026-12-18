# log-craft

**You direct. Your agent makes the film.**

log-craft is a video studio an AI agent drives. Point it at a channel and a field, and it learns how that kind of video works (pace, colour, shot sizes, sound), finds or makes the footage, cuts it on the beat, renders, checks its own frames and sound, and keeps each new video a sibling of the last, never a twin. Show it any video and **REA** reverse-engineers it frame by frame (every shot, caption, sound and light) so the agent can rebuild it with your own pictures. Every step is a command, so Claude Code, any MCP client or your terminal can run it.

<p align="center">
  <img src="docs/media/madeByYou.gif" alt="Made by you: the log-craft launch film's opening" width="440">
  <img src="docs/media/madeByYouCrt.gif" alt="Made by you: the CRT half of the launch film" width="400">
</p>
<p align="center"><em>"Made by you", the launch film: chalk scribbles over 8mm archive, VHS, a thermal cut, CRT glass. Made with log-craft and its own effects. <a href="site/public/media/madeByYou.mp4">Watch it</a>.</em></p>

## Made with log-craft

| | | |
| --- | --- | --- |
| <img src="docs/media/theQuestion.gif" width="260"><br>**The Question** (3:31). Archive documentary from Turing to ChatGPT: one-take narration on a 90 BPM grid. [YouTube](https://youtu.be/9eRtwM6l_ZU) | <img src="docs/media/demo.gif" width="260"><br>**The first bug was alive** (0:28). The bundled demo, rendered offline from `demo/plan.json`: public-domain footage and a free voice | <img src="docs/media/particle.gif" width="260"><br>**Particle spot**. Logos and a globe as glowing dots, reverse-engineered from a reference and scored 74/100 against it |
| <img src="docs/media/netflixTrailer.gif" width="200"><br>**Netflix-trailer framework** (1:1). One word per spoken word, cream flash frames, exposure ramps | <img src="docs/media/cyberpsycho.gif" width="260"><br>**Log: the cyberpsycho drop**. Glitch cuts on the beat, eye echo, words in the empty space, under a CRT | <img src="docs/media/hermes.gif" width="260"><br>**Log x Hermes Agent**. Genre-swap match cuts and collage cut-ups |

Credits for each film are on the [site](site/).

## How it works

```mermaid
flowchart LR
    A[Your idea<br/>or a reference video] --> B[story.md<br/>five story gates]
    B --> C[plan.json<br/>shots in beats]
    C --> D{{Router}}
    D -->|footage, photos| E[(Free libraries<br/>Commons, Archive, Pixabay, NASA)]
    D -->|music, voice, sfx| F[(Openverse, Kokoro,<br/>ElevenLabs)]
    D -->|AI image, video| G[(OpenRouter, fal)]
    E & F & G --> H[Beat grid:<br/>drop lands on the drop]
    H --> I[Render<br/>HyperFrames, trailer engine<br/>or EffectCraft]
    I --> J[Self-review:<br/>contact sheet, sound check,<br/>score vs reference]
    J -->|fix| C
    J -->|your yes| K[Every format:<br/>16:9, 9:16, 1:1, 4:5]
```

1. **Story first.** The agent writes `story.md` and runs it through five gates (stop, stay, feel, finish, send). A film whose story fails a gate is refused.
2. **A short plan.** One line per shot: its length in beats, what to find (`"find": "city at night"`) or a file, and the line to say. Format: [docs/plan.md](docs/plan.md).
3. **The router gets every ingredient.** One call per capability, free first, falling back when a source finds nothing, never spending without `--spend`, and recording each asset's licence and credit.
4. **Cut to the music.** The music's beats and drop are measured; shots fill whole beats so the drop shot lands on the drop.
5. **Render, then look.** The agent reads its own contact sheet and measures the sound in the file before showing you anything.

### REA: understand any video frame by frame, then rebuild it

Give log-craft any video, a link or a file, and REA (reverse engineering, built on [rea-video](https://github.com/JuneYaooo/rea-video), Apache-2.0) takes it apart shot by shot and tells you how it was made, so the agent can make one like it.

<p align="center"><img src="docs/media/reaStoryboard.jpg" alt="REA's breakdown of the launch film: every shot, what it is and when" width="760"><br><em>REA on our own launch film: 35 shots, each labelled. Verdict: code render 88 %, archive live action 10 %, 2D animation 2 %, no AI footage.</em></p>

For every shot it measures and reports:

| Layer | What REA finds |
| --- | --- |
| **Picture** | What each shot is, from 11 kinds: live action, film clip, AI video, digital human, 3D render, 2D animation, stop motion, code/template render, screen recording, photo with a move, still. For live action, whether AI touched it (face swap, lip sync, restyle) |
| **On top** | Captions with their timing, colour, outline and entrance; titles, stickers, picture-in-picture, labels that follow objects |
| **Sound** | Voice (TTS or a real person), the music's tempo, key and sections, every sound effect and the picture event it hits, whether cuts land on the beat, and whether each is AI-made or from a library |
| **Camera and light** | Shot size, angle, handheld or tripod, key and fill light, colour temperature and grade, with a shooting plan and kit list to film it again |
| **Real material** | Which pixels are real footage, photos or screens you'd need the originals of |

Then the loop rebuilds it:

```mermaid
flowchart LR
    V[Any video] --> REA[REA: every shot,<br/>caption, sound and light]
    REA --> AG[Agent reviews<br/>the frames by eye]
    AG --> BR[brief.md + board<br/>+ plan.draft.json]
    BR --> P[Your plan,<br/>your pictures]
    P --> RE[Render]
    RE --> CO[compare:<br/>score 0-100<br/>+ side by side]
    CO -->|fix| P
    CO --> RA[rate: measured grade and agent review]
```

```sh
bun bin/logCraft.ts reverse <link or file>              # cuts, beats, light, colour, transitions + REA on every shot -> brief, board, draft plan
rea-video decompose <video> -o work/rea/<name> --lang en # every shot classified: picture, overlays, sound, light, real material
rea-video review work/rea/<name>                         # the agent looks at each shot; apply-review merges its verdicts
bun bin/logCraft.ts compare <reference> <your render>    # score the remake 0-100 with a side-by-side video
bun bin/logCraft.ts rate <reference> <your render> --name myLaunch
```

After the final render, run [`rate`](docs/rating.md) on both local files. A perfect cut score can hide a different picture. Open `work/reverse/myLaunch/rating.md` to see the six scores, the weakest frame pairs and the agent's own 1 to 10 review. The MCP `reverseVideo` prompt ends with that review and shows the owner both ratings.

`log-craft reverse` (and the MCP `reverse` tool) runs REA by itself whenever rea-video is installed (`log-craft setup templates`): its label for each shot lands in `brief.md` and as `"rea"` on every draft shot. `--no-rea` skips it. When REA guesses wrong, the agent looks at the shots and corrects it (`rea-video correct`), and the correction is remembered for next time. The launch film at the top was made this way: a reference's grammar, measured shot for shot, rebuilt with only our own pictures. Remake the form, never the content.

### Channels: siblings, never twins

```mermaid
flowchart TB
    REF[5-20 reference videos] -->|study| FIELD[Field grammar<br/>pace, colour, shot sizes,<br/>loudness, voice speed]
    FIELD --> CH[Channel<br/>signature, ranges,<br/>your verdicts]
    CH --> FILM[New film]
    HIST[(History:<br/>music, assets,<br/>palette, opening)] --> FILM
    FILM -->|too close to an earlier one| NO[Refused as a twin]
    FILM -->|after render| HIST
```

### One router for every ingredient

Like OpenRouter does for language models, log-craft puts every source and model behind one call per capability. Ask for the capability; the router picks the provider (free first by default, or by quality, speed or price) and falls back to the next. `log-craft providers` shows the catalog:

| Capability | Free | Paid (your key) |
| --- | --- | --- |
| footage | Pixabay, Coverr (free keys), NASA, Wikimedia Commons, Internet Archive | |
| photo | Wikimedia Commons, Openverse, NASA | |
| music | Openverse (Jamendo, ccMixter) | ElevenLabs, Stable Audio (fal) |
| sfx | built-in ffmpeg sounds | ElevenLabs, Stable Audio (fal) |
| voice | Kokoro (local) | ElevenLabs |
| image | | every OpenRouter image model (about 65: FLUX, Seedream, GPT Image, Gemini, Qwen, Recraft...), FLUX schnell (fal) |
| video | | every OpenRouter video model (about 25: Veo 3.1, Seedance, Wan 3.0, Runway, FLUX Video, Hailuo...), Wan 2.2 (fal) |

OpenRouter's list and prices are read from its API and cached for a week (`log-craft providers --refresh`; `--all` lists every model). A provider is one file in `src/router/providers` (or `src/gather/sources` for a library); adding one adds it everywhere.

Every provider works with your own key in `.env`. **log-craft Pro** is the same tool with our keys: set `LOGCRAFT_API_KEY` and `LOGCRAFT_API_URL`, and any paid provider you have no key for runs through the Pro gateway, billed from your credits. Your own keys always win; nothing is locked behind Pro. The gateway API is described at the top of `src/router/gateway.ts`.

### Effects: one code base, two places

<p align="center"><img src="docs/media/effects.jpg" alt="log-craft's effects on one frame" width="760"></p>

```mermaid
flowchart LR
    SRC[fx/: Rust<br/>VHS, Film, CRT, Transitions,<br/>Stylize, Camera] -->|wasm32| EC[EffectCraft plug-ins<br/>Effects and Presets]
    SRC -->|native| CLI[logcraft-fx<br/>ffmpeg pipe filter]
    EC --> OUT[Same picture]
    CLI --> OUT
```

| Effect | What it does |
| --- | --- |
| **Film** | Five motion-picture stocks (Daylight 50 and 250, Tungsten 200 and 500, Portrait 400), halation round highlights, grain strongest in the mid-tones, gate weave, flicker, vignette |
| **VHS** | A real analog signal simulation (ntsc-rs): tape speed, colour bleed, head switching, tracking noise, edge wave, snow |
| **CRT** | Curved glass, RGB mask, scan lines that thin in the darks, glow, rolling bar |
| **Transitions** | 19 cuts: Film Burn, Light Leak, Exposure Flash, VHS Tracking, TV Static, Glitch Blocks (datamosh from the previous frame), Thermal, Whip Pan, Zoom Blur, Iris, Luma Wipe, Pixel Sort, Light Rays, Ripple, Spin, Dip to Black, Dip to White, Slice Glitch, Echo Trail |
| **Stylize** | 16 looks: Halftone, Dither, Risograph, Chromatic Aberration, Bloom, Posterize, Mosaic, Comic Ink, Bleach Bypass, Teal and Orange, Night Vision, ASCII Blocks, Photocopy, Kaleidoscope, Tilt-Shift, Lens Distortion |
| **Camera** | 7 moves: Handheld (faces), Handheld (screens), Crash Zoom, Whip Pan, Rolling Shutter, Push In, Earthquake |

<p align="center"><img src="docs/media/fxBeforeAfter.gif" alt="Before and after the effects" width="720"><br><em>Before (left) and after (right): the thermal cut into the keynote, then the CRT.</em></p>

`log-craft setup fx` downloads them and installs them into EffectCraft. In a pipe: `ffmpeg ... | fx/cli/target/release/logcraft-fx film 1440x1080 24 stock=3 grain=50 | ffmpeg ...`; any parameter can be keyframed (`progress=0@2.9,100@3.3`). Details and credits: [fx/README.md](fx/README.md), [fx/ATTRIBUTION.md](fx/ATTRIBUTION.md).

`log-craft setup library` adds a starter library to go with them: 33 assets, from film grain, dust, light leaks, burns and chalk scribbles to LUTs and sounds. All are CC0 or public domain, listed in [library/catalog.json](library/catalog.json).

### 3D shots with three.js

<p align="center"><img src="docs/media/three.gif" alt="A dotted globe with arcs between cities, then the camera flying through 3D words" width="440"></p>

`src/render/frames.ts` turns any web page into a video, three.js scenes included. The page sets `window.ready`, `window.DURATION` and `window.render(t)`, which draws time `t` from nothing but `t`:

```ts
import { renderFrames } from "./src/render/frames"
await renderFrames("scene.html", "out/scene.mp4", { width: 1920, height: 1080, fps: 30 })
```

Up to 8 Chromes draw frames at once and one ffmpeg encodes them in order, so there are no joins. On a 32-thread Ryzen 9 9950X3D with a Radeon RX 580, a 20-second 1080p reel takes 32 s, against 201 s with one Chrome.

| Setting | What it does |
| --- | --- |
| `LOGCRAFT_GL=auto\|gpu\|cpu` | Where WebGL runs. `auto` (the default) uses the GPU and falls back to the CPU |
| `LOGCRAFT_GPU=<part of its name>` | Which graphics card, on Windows. The default is the first dedicated one |
| `LOGCRAFT_WORKERS=<n>` | How many Chromes draw at once. The default depends on your threads and free memory |

This is a building block for your agent's own scenes for now: `plan.json` has no three.js shot kinds yet.

## Start

One line installs everything and connects log-craft to your AI apps (Claude Code, Codex, Cursor, Claude Desktop):

```sh
curl -fsSL https://raw.githubusercontent.com/deepmroot/log-craft/main/install.sh | sh      # macOS, Linux, WSL
```

```powershell
irm https://raw.githubusercontent.com/deepmroot/log-craft/main/install.ps1 | iex           # Windows
```

<p align="center"><img src="docs/media/install.gif" alt="The installer: one line, a list of parts, then the AI apps it connected" width="640"></p>

You need [Git](https://git-scm.com) and Google Chrome first. It installs Bun if it's missing, clones the repo and runs `log-craft install`: the recommended free tools into `tools/` (about 2.4 GB on a fresh machine, nothing system-wide), then `connect`. Parts you already have are skipped, so it's safe to run again. If a part fails, the rest still install; it prints the command to retry, and the full log is in `tools/setup.log`.

Then open your AI app and ask for a video. Or clone it yourself, run `bun install` and `bun bin/logCraft.ts connect`, and ask your agent for the `getStarted` prompt: it checks the install, sets up what is missing and renders the demo.

### By hand

You need [Bun](https://bun.sh), [Git](https://git-scm.com) and Google Chrome. Everything else installs into `tools/` inside the repo, never system-wide.

On a fresh Linux or WSL (Ubuntu 24.04), install the system libraries the bundled tools need first (Bun's installer needs `unzip`; `setup` names anything still missing):

```sh
sudo apt-get install -y unzip git xz-utils build-essential libatomic1 libnss3 libasound2t64 libsm6 libice6
```

```sh
git clone <this repo> log-craft
cd log-craft
bun install
bun bin/logCraft.ts doctor          # what's installed, which features are ready
bun bin/logCraft.ts install         # the recommended free tools into tools/, then connects your AI apps
cp .env.example .env                # then add keys if you want voice, music or Pixabay
bun test
bun bin/logCraft.ts demo            # renders the bundled demo to out/demo.mp4, offline
```

The demo is a 28-second trailer, "The first bug was alive" (the moth taped into the Harvard Mark II log in 1947), made from `demo/plan.json`: public-domain footage from *On Guard!* (1956), the US Navy's photo of the logbook, a CC BY track and the free Kokoro voice. Credits are in `demo/credits.json`.

`install` is the first-run path. To choose for yourself, `setup` installs the required parts, `setup recommended` adds `fx` and `library`, `setup all` adds every optional part, and `setup blender` (any name below) installs one. Each is checked afterwards:

| Part | What it's for | Size |
| --- | --- | --- |
| `node` | Runs HyperFrames (only if Node 18+ isn't already installed) | 30 MB |
| `hyperframes` | The renderer (HTML to video), pinned to 0.9.26, and its browser | 150 MB |
| `ffmpeg` | Cuts, grades, mixes, measuring (only if not already installed; on a Mac use `brew install ffmpeg`) | 200 MB |
| `python` | Python 3.12 (through uv) with OpenCV, librosa, faster-whisper, onnxruntime, MediaPipe, rembg, yt-dlp | 1 GB |
| `voice` | Kokoro, a free local narrator voice (Apache-2.0) | 205 MB |
| `models` | Depth Anything V2 small (depth for 3D busts) and the MediaPipe face landmarker | 100 MB |
| `blender` | Blender 5.3 portable (3D busts; on a Mac install it and set `BLENDER`) | 400 MB |
| `effectcraft` | The EffectCraft CLI (red edits, templates), ready-built for Windows x64, Linux x64 and arm64, and Apple silicon, checked by SHA-256. Anywhere else it's built from source with a private Rust toolchain (2 GB, 10 to 20 min) | 50 MB |
| `fx` | log-craft's own effects (VHS, Film, CRT, Transitions, Stylize, Camera) as EffectCraft plug-ins and the `logcraft-fx` command, ready-built for the same platforms. Anywhere else, or if you change `fx/`, they're built from source with a private Rust toolchain (optional; in `recommended`) | 1 MB |
| `library` | Grain, light leaks, burns, chalk scribbles, LUTs, a film leader and CC0 sounds, with licences (optional; in `recommended`) | 200 MB |
| `templates` | listeningkit-templates: EffectCraft frameworks (Netflix trailer, streamer verticals), 55 motion templates, rea-video (optional) | 300 MB |
| `logCli` | Posting to X, TikTok and Instagram (private repo; needs access) | |

Not installable by setup: the Aside app (for `scout`, which reads X through your signed-in browser) and the keys in `.env`.

## From an idea to a film

1. Write the story and run it through the five viral-story gates (`.claude/skills/viral-story`); save it as `story.md`.
2. Write a short `plan.json`: one line per shot, its length in beats, a search query (`"find"`) or a file (`"src"`), and the narrator's line (`"say"`). The format is in [docs/plan.md](docs/plan.md).
3. `bun bin/logCraft.ts plan plan.json --render --quality draft`. log-craft finds the music's beats and drop, lands the drop shot on it, finds free footage, photos and music with their licences, speaks the lines, renders and makes a contact sheet.
4. Look at the sheet, fix what doesn't fit, render at full quality.

Looks: the same plan can come out as hard black-and-white, warm letterboxed cinema, neon glitch or quiet serif. `frames` shows them side by side; set `"look"` in the plan. Without one, `plan --render` shows you the frames and asks.

Free by default: Openverse music, Internet Archive and Wikimedia Commons pictures, the Kokoro voice. Pixabay (free key) and ElevenLabs (paid; `plan` asks for `--spend`) are opt-in.

## Use it with an agent

`bun bin/logCraft.ts connect` registers the `log-craft` MCP server with every AI app it finds (Claude Code at user scope, Codex, Cursor, Claude Desktop) and leaves apps that already have it alone. Claude Code inside this folder also picks it up from `.mcp.json`. Any other client: run `bun bin/logCraftMcp.ts` over stdio.

Prompts: `getStarted` (fresh clone to rendered demo), `reverseVideo` (reference to reviewed remake), `plan` (idea to plan.json), `viralStory` (the five story gates), `viralPost` (post text).

Tools: `setup` (installs the tools as a job), `story`, `plan`, `looks`, `frames`, `doctor`, `providers`, `styles`, `templates`, `templateValidate`, `platforms`, `channels`, `channel`, `field`, `verdict`, `bankList`, `bankSearch`, `scoutReport`, `look` (shows the agent its own contact sheets), `job`, `jobs`, and the long ones that run as background jobs: `reverse`, `compare`, `rate`, `study`, `remix`, `film`, `make`, `render`, `generate`, `cut`, `templateBuild`, `footage`, `ingest`, `rough`, `scout`.

Then just ask: "make a 60-second launch trailer for my product on the example channel", "ingest my footage in D:/shoot and cut a rough of the best take".

## Your own channel

A channel lives in `channels/<name>/channel.json`: its platforms, its field, the audience, the voice, signature rules, the ranges each video may vary in, and your verdicts. Copy `channels/example` and change it.

A field is measured, not guessed: collect 5 to 20 videos you'd want to make and run

```sh
bun bin/logCraft.ts study myField a.mp4 b.mp4 c.mp4
```

It writes `fields/myfield/grammar.json` and a board page to approve. Set `"field": "myfield"` in the channel.

## Commands

| Command | What it does |
| --- | --- |
| `install` | First run: the recommended tools, then `connect` |
| `doctor`, `setup [part...]` | Check and install the tools |
| `connect` | Register the MCP server with Claude Code, Codex, Cursor and Claude Desktop |
| `demo [--quality draft]` | Render the bundled demo |
| `rea-video decompose <video>` (with `setup templates`) | REA: classify every shot (picture type, overlays, sound, light, real material) with a report and storyboard; `review`, `apply-review` and `correct` let the agent check it by eye |
| `reverse <link or video>`, `compare <reference> <video>` | Take a reference apart (every shot with a still, its beats and transition, the tempo, light and colour) into a brief, a suggested look and a draft plan; then score a remake against it with a side-by-side video. A plan with `"reference"` is compared after every render |
| `rate <reference> <remake> [--name n]` | [Grade a remake](docs/rating.md) on picture, motion, colour, type, sound and pacing, then review the paired stills |
| `providers [capability]`, `generate <capability> "<prompt>" [--provider a,b] [--sort free\|quality\|fast] [--max-cost usd] [--spend]` | The router's catalog, and one job through it: find or make footage, a photo, music, a sound, a voice line, an AI image or an AI clip |
| `looks`, `frames <plan.json> [--looks a,b]` | The trailer looks (mono, cinema, glitch, quiet, particle), and style frames: the same shots in every look on one board, to pick before rendering |
| `plan <plan.json> [--render] [--spend]` | A short plan into `film.json` and `credits.json`: beats and drop, free footage and music, narration (docs/plan.md) |
| `channel [<name> [record <film.json> <video> \| verdict <film> yes\|no "<rule>"]]` | Channels, their history and taste |
| `study <field> <video...> [--no-voice]` | Measure a set of references into a field grammar |
| `remix <video> [--name <style>]` | Cuts, pacing and a frame sheet from one reference; a draft style |
| `film <film.json> [--quality draft\|looks\|delivery] [--build-only] [--allow-twin] [--skip-story]` | Refuses a film whose `story.md` fails a gate. Trailer styles (`launchTrailer`) render frame by frame in Python; the rest are scored HyperFrames films: shots on a beat grid, one-take narration, static-gain mix, render, contact sheet, sound check; with a channel, refuses twins, reviews against the field and records history |
| `styles` | List the styles |
| `build <brief.json>`, `make <brief.json>` | `build` gathers and writes the project; `make` also renders it. The brief pipeline (investigation, trueCrime, documentary) starts from live pages and photos |
| `render <project>` | Render a HyperFrames project to `out/` |
| `footage <plan.json>` | Search Pixabay, Internet Archive and Wikimedia Commons per shot, with licences and a review page |
| `ingest <bank> <clips or folders>` | Log your own footage: Whisper word timings, shots, faces, fillers, retakes, ranges to keep |
| `bank <bank> [search "<words>" \| rough <clip>]` | Find moments by what was said or by tag; cut a clean talking-head pass |
| `scout [hunter\|quote\|hooks\|articles\|trends\|brand]` | Read X for outliers, rising posts, hooks, Articles and trends (read only, never posts) |
| `templates`, `template <framework> <config.json> [--render]`, `validate <framework> <project.ecproj>` | List, build and check the EffectCraft frameworks and motion templates |
| `cut <video> [--formats 9:16,1:1,4:5,16:9] [--mode smart\|blur\|center]` | Re-frame a finished film for every platform: follow faces, fill with blur, or crop the centre |

Every command takes `--json`. Progress goes to stderr, results to stdout. Media and work files stay in `work/` and `out/` (gitignored).

## Rules it keeps

- Nothing is published without your yes. `scout` only reads; posting goes through log-cli.
- Paid services (ElevenLabs, OpenRouter, fal, log-craft Pro) are opt-in, and the agent asks before spending.
- Every asset is stored with its author, licence and page; credits are written from that.
- The agent looks at its own frames and checks the sound in the file before showing you a render.

## Open-source tools inside

HyperFrames, three.js (MIT), FFmpeg, Blender (GPL), Kokoro (Apache-2.0), Depth Anything V2 (Apache-2.0), MediaPipe (Apache-2.0), rembg and BiRefNet (MIT), faster-whisper (MIT), librosa (ISC), OpenCV (Apache-2.0), yt-dlp (Unlicense), uv (MIT/Apache-2.0), GSAP, Playwright, the Model Context Protocol SDK, EffectCraft, rea-video (Apache-2.0), ntsc-rs (MIT/ISC/Apache-2.0) and gl-transitions (MIT). Credit them in your films' descriptions when they shaped the picture or sound.

## Licence

MIT. See `LICENSE`. Footage, music and voices you pull in keep their own licences; log-craft records each one in the film's credits.
