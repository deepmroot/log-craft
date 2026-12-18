---
name: viral-post
description: Write or check an X post, thread, Article, caption or quote-post so it can travel on X - big idea first, 2-3 stacked emotional triggers, and the 7-part Viral Body check (topic, hook, format, body, emotion, ending, distribution). Use for any post text log-craft publishes (video captions, launch threads, quote-posts), and when picking what to post about.
---

# Viral post: the big idea, the triggers, the Viral Body

Adapted from Prasad (@theprasad_, Memoirs Lab), "How to get 100M+ views & thousands of followers on X", X Article, 2026-12-02: https://x.com/theprasad_/status/2128143325631045927. The framework is his summary of his own and his clients' results; the numbers are his claims, not verified. The wording and checks here are ours. For video scripts, use the `viral-story` skill; this one is for the words around them.

Channel focus for the owner (decided 2026-12-03): **founder and product launches** (launch trailers, product reveals, building in public).

## What X rewards (his reading of the 2026 ranker)

- X ranks with a Grok model that predicts what each viewer will do. **Replies and dwell time** (reading to the end) count far more than likes.
- **Mutes, blocks and reports** hurt badly: one report can outweigh hundreds of likes. Never bait, never spam tags.
- The **first 1-2 hours** decide reach; after about 48 hours a post is dead in For You.
- X rewards two extremes: **ultra-dense, save-worthy breakdowns** and **sharp, opinionated short takes**. The middle gets ignored.

## Step 1. Pick the big idea (most of the time goes here)

- The idea decides the reach; the writing decides how far it goes. A great hook on a weak idea dies in an hour.
- **Minimum Viable Virality:** stay in your lane but go wide inside it. For launches: not "our v2.3 changelog" (too niche), not "AI is changing everything" (too broad), but "how [famous company] launched [thing]" or "the launch video that got [N] views, shot by shot", ending with your own story.
- **Proven demand:** topics that keep coming back, questions asked in replies and DMs, ideas that already went viral for others.
- **Outliers:** a post that did 10x the creator's usual views. Study the idea, not the big accounts.
- Mix evergreen (builds the library) with trending (spikes), and only touch trends that connect to the niche.

## Step 2. Stack 2-3 triggers

Curiosity (a knowledge gap), novelty (a format people haven't seen), aspiration (an outcome they want), relatability ("this is me"), social currency (sharing makes them look smart), surprise (breaks an expectation), controversy (handled carefully), awe (huge numbers, wild transformations), practical value (lists and frameworks get saved), identity ("founders who build in public win").

Good stacks: curiosity + aspiration, controversy + practical value, relatability + awe. Name the 2-3 you're using before you write.

## Step 3. Write it, then run the Viral Body check

| Part | Check | Common failure |
| --- | --- | --- |
| 1. Topic (skeleton) | Do many people in the niche already care? | Writing about what interests you, not them |
| 2. Hook (face) | Is line 1 the strongest line? Number, money, contrarian take, result + timeframe, or confession | Warming up before the point |
| 3. Format (shape) | Framework: list or visual. Journey: story. Deep breakdown: Article. Short opinion: one-liner | Forcing every idea into one shape |
| 4. Body (muscle) | Short lines, stories with numbers, tension that pulls to the next line | Great hook, boring body |
| 5. Emotion (heart) | What does the reader feel during and after? | Information with no feeling ("ChatGPT could write this") |
| 6. Ending (handshake) | A line worth repeating, a reason to follow, or a question people want to answer | "Thoughts?" or a weak summary |
| 7. Distribution (legs) | Posted when the audience is online; reply for the first hour; reply under bigger accounts in the niche | Post and leave |

The five formats he sees winning on X now:
1. **Native X Articles:** dense guides, complete setups and teardowns. They get bookmarked and keep people on X, so X pushes them; small accounts (3-10K followers) pull 100K+ impressions with one.
2. **Well-designed infographics.**
3. **Strategic quote-tweets:** quote a post that's rising, with a sharper angle or a counter-take.
4. **Detailed carousels:** multi-image breakdowns.
5. **Clipping:** short clips cut from longer videos (log-craft's own format: launch trailers and teardown clips).

## Step 4. Turn attention into followers

- The bio and pinned post say what a follower gains. Keep positioning consistent.
- Run a recurring series (for example "launch teardown of the week"), name your frameworks, and tell stories with numbers.
- Reply under big creators soon after they post. Build relationships with peers starting out like you.

## In log-craft

- Every post log-craft drafts (video captions, launch threads, quote-posts) gets the Viral Body table filled in, with the triggers named, before the owner sees it.
- Ideas come from the scout team: `bun bin/logCraft.ts scout [all|hunter|quote|hooks|articles|trends|brand]` (`src/growth/scout.ts`). It reads X through Aside on the owner's signed-in browser and writes reports to `work/growth/<date>/`: X Hunter (posts at 10x or more of their author's usual views), QT Scout (under 2 hours old, rising), Hook Hunter (top hooks by type), Article Hunter (most-saved Articles), Trend Watcher (last 24 hours), Brand Strategist (your own account's drift; set SCOUT_HANDLE). The seventh bot, Content Writer, is this skill: read the reports, say why each post worked, and write 10 angles for the owner. The reports are inputs, not posts.
- X rate-limits author lookups (HTTP 429) after a few runs; usual views are cached for a week in `work/growth/usualViews.json`, and the report says when lookups were refused. Run `quote` every few hours at most, the rest daily.
- Never auto-post. Tags follow the existing rules: real handles only, and a logo or tag beside a person means their company.
