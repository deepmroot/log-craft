# Netflix-trailer style

How the trailer look of [@_ganimate_'s launch video](https://x.com/_ganimate_/status/2126774415220429065) works, and how
we rebuilt it in EffectCraft. The agent instructions are in [SKILL.md](SKILL.md); the full rule table with every
number is in [`video/netflixTrailer`](../../video/netflixTrailer/README.md).

![rebuild](../_showcase/netflix_trailer.gif)

## The words land soft, then go sharp

The first word of each line arrives blurred and glowing and is sharp 7 frames later. Top: the source, bottom: the
rebuild, frame by frame from 7.5 s ("wired").

![bloom in](images/01_bloom_in_source_vs_rebuild.jpg)

Every other word just cuts in. One word is on screen per spoken word, centred, about 72 px. The emphasis word goes one
weight up ("every **pocket**").

## Flash frames and the exposure going up into them

Mean brightness per frame, source (blue) against the rebuild (orange). The spikes are the 1-2 frame cream flashes on
the cuts; the little climbs just before them are the exposure ramps (+1 to +1.8 stops in 0.1-0.33 s). The bottom plot
is the logo ending: a slow 2.5 s exposure climb, a hard cut, then a short afterglow.

![luma](images/02_luma_source_vs_rebuild.png)

## The big scroll

"There is nothing" in 300 px type slides left, speeding up, and stops dead, with the frame edges out of focus. Top:
source, bottom: rebuild, every second frame from 11.5 s.

![big scroll](images/03_big_scroll_source_vs_rebuild.jpg)

## Frame in frame

"further Apart": the shot shrinks into a box and four cream squares mark its corners.

![frame in frame](images/04_frame_in_frame.jpg)
