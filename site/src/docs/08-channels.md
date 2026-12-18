# Channels and fields

## Your own channel

A channel lives in `channels/<name>/channel.json`: its platforms, its field, the audience, the voice, signature rules, the ranges each video may vary in, and your verdicts. Copy `channels/example` and change it.

With a channel, `film` keeps each new video a sibling of the last, never a twin: it refuses reused music or footage, the same opening or a palette that's too close, unless you pass `--allow-twin`. After rendering it reviews the film against the field and records it in the channel's history.

## Fields

A field is measured, not guessed. Collect 5 to 20 videos you'd want to make and run:

```sh
bun bin/logCraft.ts study myField a.mp4 b.mp4 c.mp4
```

It measures pace, cuts on the beat, the hook, colour, letterbox, shot sizes, tempo, loudness and voice speed, and writes `fields/myfield/grammar.json` and a board page to approve. Set `"field": "myfield"` in the channel.
