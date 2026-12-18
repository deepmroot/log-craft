# log-craft Pro

Pro is the same tool with our keys, our credits and the full library. Nothing is locked behind it: every feature is in the MIT repo, and you can always use your own keys instead.

## What Pro holds

- **One key for every paid model.** Veo, Seedance, Wan, FLUX, Seedream, ElevenLabs voice, music and sound effects, Stable Audio. No account at each studio.
- **The full library.** Footage, film textures, light leaks, burns, transitions, LUTs, music and sound in 4K and HD, made by us or licensed for members, each cleared for your films and credited automatically. The free starter library ships with log-craft (`log-craft setup library`).
- **Credits, not a subscription.** Top up when you need to; each job is billed from your balance.
- **A ledger.** Every job, its model and its cost.

## How to use it

1. Sign up and get your log-craft Pro API key.
2. Add it to `.env`:

   ```sh
   LOGCRAFT_API_KEY=lc_live_...
   LOGCRAFT_API_URL=<the Pro gateway URL from your account page>
   ```

3. Run `bun bin/logCraft.ts doctor` (the `pro` part checks the connection) and `bun bin/logCraft.ts providers`, which marks gateway providers "via log-craft Pro" and shows your balance.
4. Top up credits by card (Stripe Checkout), any amount from $5 to $500.
5. Ask your agent for a film as usual. A paid shot, voice or track runs through Pro only with `--spend` (MCP `spend`), which your agent asks you for first.

Your own keys always win: a provider you have a key for runs directly on it.

## Pricing

No plans and no monthly fee. A job costs the provider's price plus 30%:

- Before it runs, the estimate is held on your balance.
- When it finishes, you pay the real provider cost plus 30%, and the rest of the hold comes back.
- A failed job is refunded in full.

| What | Model | Provider | Through Pro |
| --- | --- | --- | --- |
| AI image | FLUX schnell | $0.003 | $0.004 per image |
| AI image | Seedream 4.5 | $0.04 | $0.052 per image |
| AI video | Wan 2.2 | $0.40 | $0.52 per clip |
| AI video | Veo 3.1, 1080p | $0.20 | $0.26 per second |
| Voice | ElevenLabs | $0.30 | $0.39 per 1,000 characters |
| Music | ElevenLabs | $0.50 | $0.65 per track |
| Sound effect | ElevenLabs or Stable Audio | $0.05 | $0.065 per sound |
| Free sources | Archives, Openverse, Kokoro, starter library | $0 | $0 |

OpenRouter prices are read live (daily) and billed on the real cost each job reports.

## Your files

Your edit, footage and renders stay on your machine. Only paid generations pass through the gateway, and the files they make are served to your account alone.

## Run your own

The gateway API (`POST /v1/generate`, `GET /v1/jobs/{id}`) is described at the top of `src/router/gateway.ts`, so you can run your own.

Pro isn't open yet. [Join the waitlist](/pro).
