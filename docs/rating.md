# Rating a remake

Run this after the last render. Use local files and the same name as the comparison to reuse its measurements. Without a name, the folder comes from the remake filename. The command uses the Python and FFmpeg tools from setup and runs offline.

```sh
bun bin/logCraft.ts rate work/reverse/benniee/primary.mp4 out/bennieeRemake.mp4 --name benniee
```

The MCP tool `rate` accepts `reference`, `remake` and optional `name`. Poll `job` until done. The result includes the scores and paths to `work/reverse/<name>/rating.md` and `rating.json`. The five weakest visual matches appear in the report. JSON includes every shot, relative still paths, pacing measurements and audio onset indices in 20 ms steps.

## Reading the grade

Each detected reference shot counts equally. Pictures are sampled at up to 30 fps at the same fraction of each video's duration. An extra scene can throw later pictures out of alignment. Fast cuts can merge. Each row shows the lowest-scoring picture pair within that shot, with separate frame times. The row score combines the four visual measures over the whole shot.

| Part | Weight | How to read it |
| --- | ---: | --- |
| Picture | 35 | Blurred edge strength overlap at 160 × 90 contributes three quarters. Pixel brightness agreement contributes the rest. A new logo or layout can lower this even when intentional. |
| Motion | 15 | Compare successive grayscale frame changes within each shot. A one-level allowance on the 0–255 scale reduces compression noise. Equal energy can hide opposite directions. |
| Colour | 15 | Compare RGB distributions with each pixel shared between nearby palette bins. Position does not matter. |
| Type | 5 | Every third sample, check for three or more aligned letter-like shapes. Score the overlap of positive detections. Patterns can fool it and small captions can disappear. Check wording and font by eye. |
| Sound | 20 | Average one-to-one attack matches within 40 ms, RMS level overlap and spectral centroid overlap on the original clock. The last measures brightness of sound. One silent track scores zero. |
| Pacing | 10 | Average compare’s scores for cuts per minute, median shot length, share under half a second and transition count. |

Curve overlap divides the sum of pointwise minima by the sum of maxima. Missing evidence, such as no type detections on either side or two silent tracks, drops out of the weighted average. A starts at 90, B at 80, C at 70 and D at 60. Lower scores get F. These are similarity estimates. A deliberate change can be a good creative decision.

## Agent's own review

Open the pairs with `look` and check the boards and side-by-side video. In `rating.json`, fill in `review.rebuilt`, `review.changed`, numeric `review.rating` from 1 to 10 and `review.judgement` with a specific strength and miss. Run the same command again to include that review in Markdown. It carries over only while the two paths and modification times match. Markdown-only edits are replaced on rerun.

Show the owner both grades, the breakdown and the weakest pairs. Explain where the measurements and your judgement differ.
