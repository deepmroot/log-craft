# Get started

log-craft is agent-driven video making: you direct, an AI agent makes the film. Every step is a command an agent can run, through Claude Code (the MCP server loads on its own), any other MCP client, or a terminal.

## What you need

[Bun](https://bun.sh), [Git](https://git-scm.com) and Google Chrome. Everything else installs into `tools/` inside the repo, never system-wide.

On a fresh Linux or WSL (Ubuntu 24.04), install the system libraries first:

```sh
sudo apt-get install -y unzip git xz-utils build-essential libatomic1 libnss3 libasound2t64 libsm6 libice6
```

## Install in one line

macOS, Linux or WSL:

```sh
curl -fsSL https://raw.githubusercontent.com/deepmroot/log-craft/main/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/deepmroot/log-craft/main/install.ps1 | iex
```

It installs Bun if it's missing, clones log-craft, installs the recommended free tools into its `tools/` folder (several GB, nothing system-wide, nothing paid) and connects log-craft to the AI apps it finds: Claude Code, Codex, Cursor and Claude Desktop. Then open your AI app and ask for a video.

## Or let your agent set it up

Clone the repo, run `bun install`, then `bun bin/logCraft.ts connect`, and ask your agent to use the `getStarted` prompt. It runs `doctor`, installs what is missing with the `setup` tool, renders the demo and shows you the result.

## Install by hand

```sh
git clone https://github.com/deepmroot/log-craft
cd log-craft
bun install
bun bin/logCraft.ts doctor          # what's installed, which features are ready
bun bin/logCraft.ts setup           # installs the required free tools into tools/ (several GB; nothing paid)
bun bin/logCraft.ts setup recommended   # or: the required tools plus log-craft's effects and library ("all" adds every optional part)
bun bin/logCraft.ts connect         # registers the MCP server with Claude Code, Codex, Cursor and Claude Desktop
cp .env.example .env                # then add keys if you want them
bun test
bun bin/logCraft.ts demo            # renders the bundled demo to out/demo.mp4, offline
```

The demo is a 28-second trailer, "The first bug was alive" (the moth taped into the Harvard Mark II log in 1947), made from `demo/plan.json` with public-domain footage, a CC BY track and the free Kokoro voice. It renders in about 80 seconds.

## What setup installs

| Part | What it's for | Size |
| --- | --- | --- |
| `node` | Runs HyperFrames (only if Node 18+ isn't installed) | 30 MB |
| `hyperframes` | The renderer (HTML to video) and its browser | 150 MB |
| `ffmpeg` | Cuts, grades, mixes, measuring | 200 MB |
| `python` | Python 3.12 with OpenCV, librosa, faster-whisper, onnxruntime, MediaPipe, rembg, yt-dlp | 1 GB |
| `voice` | Kokoro, a free local narrator voice | 205 MB |
| `models` | Depth Anything V2 small and the MediaPipe face landmarker | 100 MB |
| `blender` | Blender portable, for 3D shots | 400 MB |
| `effectcraft` | The EffectCraft CLI, built from source | 2 GB |

Run one part with `bun bin/logCraft.ts setup blender`.

## Next

- [Use it with an agent](/docs/agent): the MCP server and what to ask.
- [From an idea to a film](/docs/idea): the four steps.
- [Commands](/docs/commands): everything the CLI does.
