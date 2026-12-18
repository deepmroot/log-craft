# Providers and keys

Like OpenRouter does for language models, log-craft puts every source and model behind one call per capability. Ask for the capability; the router picks the provider (free first by default, or by quality, speed or price), falls back to the next when one fails or finds nothing, never spends without `--spend`, and logs every asset's provider, licence, credit and cost.

```sh
bun bin/logCraft.ts providers            # the catalog
bun bin/logCraft.ts providers --all      # every model
bun bin/logCraft.ts providers --refresh  # reload OpenRouter's list and prices
```

| Capability | Free | Paid (your key) |
| --- | --- | --- |
| footage | Pixabay, Coverr (free keys), NASA, Wikimedia Commons, Internet Archive | |
| photo | Wikimedia Commons, Openverse, NASA | |
| music | Openverse (Jamendo, ccMixter) | ElevenLabs, Stable Audio (fal) |
| sfx | built-in FFmpeg sounds | ElevenLabs, Stable Audio (fal) |
| voice | Kokoro (local) | ElevenLabs |
| image | | every OpenRouter image model (about 65), FLUX schnell (fal) |
| video | | every OpenRouter video model (about 25: Veo 3.1, Seedance, Wan, Runway, Hailuo…), Wan 2.2 (fal) |

## Keys

Keys go in `.env` in the repo (gitignored); Bun loads it on its own. Copy `.env.example` and fill in only what you want:

- `OPENROUTER_API_KEY` for AI images and video
- `FAL_KEY` for fal
- `ELEVENLABS_API_KEY` for voice, music and sound effects
- `PIXABAY_KEY`, `COVERR_API_KEY` for those libraries (free keys)

`doctor` shows which providers are ready.

## Adding a provider

A provider is one file in `src/router/providers` (or `src/gather/sources` for a library). Adding one adds it everywhere.
