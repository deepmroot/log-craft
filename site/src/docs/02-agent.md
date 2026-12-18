# Use it with an agent

The repo has `.mcp.json`, so Claude Code opened in the log-craft folder offers the `log-craft` MCP server automatically. Other clients (AGY, Cursor, Codex) run it over stdio:

```sh
bun bin/logCraftMcp.ts
```

## Then just ask

- "make a 60-second launch trailer for my product on the example channel"
- "build a 1:1 Netflix-style launch trailer from trailer.json and cut a 9:16 vertical for Reels"
- "reverse this video and remake its style with my footage: https://…"
- "ingest my footage in D:/shoot and cut a rough of the best take"

## Prompts

`plan` (idea to `plan.json`), `viralStory` (the five story gates), `viralPost` (post text).

## Tools (34)

Quick reads: `story`, `plan`, `looks`, `frames`, `doctor`, `styles`, `templates`, `platforms`, `channels`, `channel`, `field`, `verdict`, `bankList`, `bankSearch`, `scoutReport`, `providers`, `generate`, and `look`, which shows the agent its own contact sheets.

Background jobs (polled with `job` and `jobs`): `templateBuild`, `templateValidate`, `cut`, `study`, `remix`, `film`, `make`, `render`, `footage`, `ingest`, `rough`, `scout`, `reverse`, `compare`.

## Rules the agent keeps

- Nothing is published without your yes. `scout` only reads.
- Paid services are opt-in, and the agent asks before spending.
- Every asset is stored with its author, licence and page; credits are written from that.
- The agent looks at its own frames and checks the sound in the file before showing you a render.
