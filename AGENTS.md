# AGENTS.md: log-craft

How an agent works in this repo.

1. **Look at your own work.** After every `make`, read `out/<name>-sheet.png` and fix what you see before saying it's done: text off-screen, a highlight in the wrong place, a blank shot, a camera that drifts off its subject.
2. **Real sources first.** Articles, searches, places and photos come from the live web through `gather`. Draw only what has no source.
3. **A new style starts from a reference.** `log-craft remix <video>` first, then write its shots from the sheet and the cuts, never from memory.
4. **Styles are recipes, shots are functions.** A new look is a new `style.json` plus shot functions in `src/shots`; never special-case a style inside `build`.
5. **HyperFrames rules hold.** Scenes are `<template>` files with one paused timeline registered as `window.__timelines["<id>"]`; nothing random or time-based; `hyperframes check` must show 0 errors.
6. **Draft while iterating, delivery at the end.** `--quality draft` renders in seconds; use `delivery` only for the final file.
7. **No paid APIs by default.** Music, voice and avatars from paid services are opt-in in the brief.
8. **camelCase** for files, ids and fields.
9. **An image from frame 1.** Never open on text over black: the first seconds decide whether people stay.
10. **Check sound in the file, not just frames.** Compare the render's audio to the master, measure the voice against the music in the speech band, and confirm every voice line lands where it should before handing a render over.
11. **One take for narration.** Generate the whole script in one call with character timings and split it; separate calls per line give inconsistent delivery.
