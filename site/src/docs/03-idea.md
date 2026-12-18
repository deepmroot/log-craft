# From an idea to a film

1. **Write the story** and run it through the five story gates (Stop, Stay, Feel, Finish, Send). Save it as `story.md`. `film` refuses a story that fails a gate unless you pass `--skip-story`.
2. **Write a short `plan.json`**: one line per shot, its length in beats, a search query (`"find"`) or a file (`"src"`), and the narrator's line (`"say"`). See [the plan format](/docs/plan).
3. **Render a draft**: `bun bin/logCraft.ts plan plan.json --render --quality draft`. log-craft finds the music's beats and drop, lands the drop shot on it, finds free footage, photos and music with their licences, speaks the lines, renders and makes a contact sheet.
4. **Look at the sheet**, fix what doesn't fit, and render at full quality.

## Looks

The same plan can come out as hard black-and-white (`mono`), warm letterboxed cinema (`cinema`), neon `glitch`, a `quiet` serif, or the `particle` look. `frames` shows the shots in every look side by side; set `"look"` in the plan. Without one, `plan --render` shows you the frames and asks.

## Free by default

Openverse music, Internet Archive and Wikimedia Commons pictures, the Kokoro voice. Pixabay (free key) and ElevenLabs (paid; `plan` asks for `--spend`) are opt-in.

## Remake a style

```sh
bun bin/logCraft.ts reverse https://x.com/someone/status/123
```

`reverse` downloads the post and takes it apart: every shot with a still, its beat and transition, the tempo, light, colour and letterbox. It writes a board, a brief, a draft plan and a suggested look to `work/reverse/<name>/`. Put `"reference"` in your plan and every render is scored 0 to 100 against it, with a side-by-side video.
