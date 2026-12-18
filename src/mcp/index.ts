// log-craft as an MCP server (stdio). Quick reads call the library directly; anything that renders, transcribes or
// searches the web runs as a background job (the CLI with --json), because a render takes minutes and would time out a
// tool call. Start a job, then poll `job` until it's done. Nothing here posts anywhere or spends money on its own: `film`
// only calls ElevenLabs when a film's narration has no recorded take, and the tool says so.
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { extname, isAbsolute, join, relative, resolve } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"
import { readBank, search } from "../bank"
import { channelsDir, readChannel, readGrammar, readHistory } from "../channel"
import { platforms } from "../channel/platforms"
import { jobs as scoutJobs } from "../growth/scout"
import { doctor } from "../setup"
import { checkStory, skill, storyOf } from "../story"
import { looks } from "../trailer"
import { listTemplates } from "../templates"
import { capabilities, priceText, providers, type Capability } from "../router/catalog"
import { repoRoot, stylesDir, workDir } from "../shared/paths"

type JobRecord = { id: string; tool: string; args: string[]; status: "running" | "done" | "failed"; started: string; ended?: string; result?: unknown; error?: string; log: string[] }

const jobsDir = join(workDir, "jobs")
const live = new Map<string, JobRecord>()

const save = (j: JobRecord) => {
  mkdirSync(jobsDir, { recursive: true })
  writeFileSync(join(jobsDir, `${j.id}.json`), JSON.stringify(j, null, 1))
}

function readJob(id: string): JobRecord | null {
  const mem = live.get(id)
  if (mem) return mem
  const file = join(jobsDir, `${id}.json`)
  if (!existsSync(file)) return null
  const j = JSON.parse(readFileSync(file, "utf8")) as JobRecord
  if (j.status === "running") return { ...j, status: "failed", error: "the MCP server restarted while this job ran; start it again" }
  return j
}

function startJob(tool: string, args: string[]): JobRecord {
  const id = `${tool}-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`
  const j: JobRecord = { id, tool, args, status: "running", started: new Date().toISOString(), log: [] }
  live.set(id, j)
  save(j)
  const child = spawn(process.execPath, [join(repoRoot, "bin", "logCraft.ts"), ...args, "--json"], { cwd: repoRoot, shell: false })
  let out = ""
  child.stdout.on("data", (d) => (out += d))
  child.stderr.on("data", (d) => {
    j.log.push(...String(d).split(/\r?\n/).filter(Boolean))
    if (j.log.length > 400) j.log.splice(0, j.log.length - 400)
  })
  child.on("error", (e) => {
    j.status = "failed"
    j.error = e.message
    j.ended = new Date().toISOString()
    save(j)
  })
  child.on("close", (code) => {
    j.ended = new Date().toISOString()
    try {
      j.result = out.trim() ? JSON.parse(out) : undefined
    } catch {
      j.result = out.trim().slice(-4000)
    }
    j.status = code === 0 ? "done" : "failed"
    if (code !== 0) j.error = j.log.filter((l) => l.startsWith("log-craft:")).slice(-3).join("\n") || `exited ${code}`
    save(j)
  })
  return j
}

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 1) }] })
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true })
const started = (j: JobRecord) => text({ job: j.id, status: j.status, next: `poll the job tool with id "${j.id}" until status is done or failed` })

/** Relative paths are read from the repo root, so an agent can pass films/x/film.json from anywhere. */
const inRepo = (p: string) => resolve(repoRoot, p)

export function makeServer(): McpServer {
  const server = new McpServer(
    { name: "log-craft", version: "0.2.0" },
    {
      instructions: [
        "log-craft makes videos with an agent as the director. Work in this order: pick the channel (channels), read its field grammar (field), write the story with the viralStory prompt into story.md and check it (story) until all five gates pass, get the owner's yes, write a plan.json (plan prompt, docs/plan.md) and run plan, which finds the footage and renders (or film for a hand-written film.json), then look at the contact sheet (look) and the review notes before showing the owner.",
        "Long tools return a job id: poll `job` until done. Never claim a render is finished before its job is done.",
        "Post text (captions, threads, quote-posts) goes through the viralPost prompt; scout reports (scoutReport) feed it.",
        "To make a video like one the owner shares, use the reverseVideo prompt: reverse, match shots to kinds, list gaps, render, compare, rate.",
        "Rules: nothing is published by these tools. ElevenLabs costs credits: ask the owner before a film without a recorded narration take. Record a verdict only when the owner actually gave one. A new film must not be a twin of an earlier one on its channel; only pass allowTwin if the owner says so.",
      ].join("\n"),
    },
  )

  server.registerPrompt("viralStory", { title: "Viral story: five gates", description: "Run a short-video idea, script or storyboard through Stop, Stay, Feel, Finish, Send (Tuan Le's storytelling psychology) and rewrite it until it passes. Save the result as the film's story.md.", argsSchema: { script: z.string().describe("the idea in one sentence, then the script or beat list") } }, ({ script }) => ({
    messages: [{ role: "user", content: { type: "text", text: `${skill("viral-story")}\n\n---\n\nRun this through the five gates. End with a "| Gate | Verdict | Line |" table (Pass or Fail per gate), which log-craft's story check reads.\n\n${script}` } }],
  }))
  server.registerPrompt("viralPost", { title: "Viral post: write or check X text", description: "Write or check a post, thread, caption or quote-post with the 7-part Viral Body check (from The Prasad's X article). Never posts.", argsSchema: { brief: z.string().describe("the film or topic, the platform, and any draft text") } }, ({ brief }) => ({
    messages: [{ role: "user", content: { type: "text", text: `${skill("viral-post")}\n\n---\n\n${brief}` } }],
  }))
  server.registerPrompt("plan", { title: "Plan a film from an idea", description: "Idea to plan.json: story gates first, then shots in beats with a search per picture. log-craft finds the music's beats and drop, the footage and the credits.", argsSchema: { idea: z.string().describe("the idea, who it's for and where it will be posted"), folder: z.string().describe("where to write story.md and plan.json, e.g. films/myFilm") } }, ({ idea, folder }) => ({
    messages: [{ role: "user", content: { type: "text", text: `${readFileSync(join(repoRoot, "docs", "plan.md"), "utf8")}

---

Idea: ${idea}

Write ${folder}/story.md with the viralStory prompt until all five gates pass and the owner says yes. Then write ${folder}/plan.json, run the frames tool and show the owner the board (look), set \"look\" to the one they pick, then run the plan tool with render true and quality draft, poll job, read the contact sheet with look, and fix shots whose footage doesn't fit before showing the owner.` } }],
  }))
  server.registerTool("plan", { title: "Plan into a film (job)", description: "Turns a plan.json (docs/plan.md) into film.json and credits.json: the music's beats and drop, every shot on the grid, free footage and photos found and downloaded. With render, goes on to render it like film.", inputSchema: { plan: z.string().describe("path to plan.json"), name: z.string().optional(), render: z.boolean().default(true), quality: z.enum(["draft", "looks", "delivery"]).default("draft"), skipStory: z.boolean().default(false).describe("only if the owner said so"), spend: z.boolean().default(false).describe("lets an ElevenLabs voice (voice.engine elevenlabs) spend credits: only after the owner says yes"), look: z.string().optional().describe("the look the owner picked from the frames board; render refuses when neither this nor the plan's \"look\" is set") } }, async ({ plan, name, render, quality, skipStory, spend, look }) =>
    started(startJob("plan", ["plan", inRepo(plan), "--quality", quality, ...(name ? ["--name", name] : []), ...(look ? ["--look", look] : []), ...(render ? ["--render"] : []), ...(skipStory ? ["--skip-story"] : []), ...(spend ? ["--spend"] : [])])),
  )
  server.registerTool("looks", { title: "List trailer looks", description: "The launch-trailer looks (grade, type, cards, drop, beat effects, cuts), each measured off a reference video. A plan picks one with \"look\". Rendering needs a look the owner chose: show them the frames board and ask.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => text(looks().map(({ name, about, reference }) => ({ name, about, reference }))))
  server.registerTool("frames", { title: "Style frames (job)", description: "Renders the same few shots of a plan or film in each look, one row per look, as one board image (about 15 s). Show it to the owner (look tool) and let them pick before rendering.", inputSchema: { film: z.string().describe("plan.json or film.json"), looks: z.array(z.string()).optional() } }, async ({ film, looks: chosen }) =>
    started(startJob("frames", ["frames", inRepo(film), ...(chosen?.length ? ["--looks", chosen.join(",")] : [])])),
  )
  server.registerTool("story", { title: "Check a story", description: "Reads the five viral-story gate verdicts from a film's story.md (or from markdown you pass) and says which fail. `film` refuses to render until all five pass.", inputSchema: { film: z.string().optional().describe("path to film.json with a \"story\" field"), markdown: z.string().optional() }, annotations: { readOnlyHint: true } }, async ({ film, markdown }) => {
    if (markdown) return text(checkStory(markdown, "markdown"))
    if (!film) throw new Error("pass film or markdown")
    return text(storyOf(inRepo(film)) ?? { ok: false, problems: ["this film has no \"story\" field"] })
  })

  server.registerTool("setup", { title: "Install log-craft's tools (job)", description: "Installs what log-craft needs into tools/ (free; several GB the first time). parts: \"recommended\" (default: the renderer, ffmpeg, Python, models, voice, Blender, EffectCraft, log-craft's effects and library), \"all\", or named parts from doctor. Tell the owner it downloads several GB before starting.", inputSchema: { parts: z.array(z.string()).default(["recommended"]) } }, async ({ parts }) => started(startJob("setup", ["setup", ...parts])))
  server.registerPrompt("getStarted", { title: "Get log-craft running", description: "From a fresh clone to a rendered demo: check the install, set up what is missing, render the demo, then ask what the owner wants to make.", argsSchema: {} }, () => ({
    messages: [{ role: "user", content: { type: "text", text: "Get log-craft running on this machine.\n\n1. Run the doctor tool and summarise what is ready and what is missing.\n2. Tell me the setup downloads several GB of free tools into the repo's tools/ folder (nothing system-wide, nothing paid), then run the setup tool with parts [\"recommended\"] and poll job until it finishes. If a part fails, show me its exact error and the command to retry it.\n3. Run doctor again, then the demo (`bun bin/logCraft.ts demo`, or the render tool) and show me the contact sheet with the look tool.\n4. Tell me which optional keys in .env would unlock more (ElevenLabs, Pixabay, OpenRouter) and that none are required. Then ask what I want to make." } }],
  }))
  server.registerTool("doctor", { title: "Check the install", description: "Which tools are installed in tools/ and which features are ready. Run this first in a new setup; tell the owner the exact `log-craft setup <part>` command for anything missing.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => text(await doctor()))

  server.registerTool("styles", { title: "List styles", description: "The styles (recipes in styles/) with status, aspect and pacing.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () =>
    text(
      readdirSync(stylesDir)
        .filter((d) => existsSync(join(stylesDir, d, "style.json")))
        .map((d) => {
          const s = JSON.parse(readFileSync(join(stylesDir, d, "style.json"), "utf8")) as Record<string, unknown>
          return { name: s.name, status: s.status, aspect: s.aspect, pacing: s.pacing, notes: s.notes }
        }),
    ),
  )

  server.registerTool("templates", { title: "List EffectCraft templates and frameworks", description: "Lists installed video frameworks (netflixTrailer, streamerVertical, streamerIrl), EffectCraft motion templates (.ectemplate) and production skills.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => text(listTemplates()))

  server.registerTool(
    "templateBuild",
    {
      title: "Build an EffectCraft template framework video (job)",
      description: "Runs netflixTrailer, streamerVertical (gaming) or streamerIrl builder on a JSON config, validates the .ecproj, and optionally renders in 4s chunks.",
      inputSchema: {
        framework: z.enum(["netflixTrailer", "streamerVertical", "streamerIrl"]),
        config: z.string().describe("path to trailer.json or clip config JSON"),
        render: z.boolean().default(false),
        out: z.string().optional().describe("optional output .mp4 path when render is true"),
        skipValidate: z.boolean().default(false),
      },
    },
    async ({ framework, config, render: doRender, out, skipValidate }) =>
      started(
        startJob("template", [
          "template",
          framework,
          inRepo(config),
          ...(doRender ? ["--render"] : []),
          ...(out ? ["--out", inRepo(out)] : []),
          ...(skipValidate ? ["--skip-validate"] : []),
        ]),
      ),
  )

  server.registerTool(
    "templateValidate",
    {
      title: "Validate an EffectCraft template project (job)",
      description: "Validates a netflixTrailer or streamerVertical .ecproj (and optional rendered .mp4) against its measured style rules.",
      inputSchema: {
        framework: z.enum(["netflixTrailer", "streamerVertical"]),
        project: z.string().describe("path to .ecproj"),
        video: z.string().optional().describe("optional path to rendered .mp4"),
      },
    },
    async ({ framework, project, video }) =>
      started(startJob("validate", ["validate", framework, inRepo(project), ...(video ? ["--video", inRepo(video)] : [])])),
  )

  server.registerTool(
    "cut",
    {
      title: "Multi-platform reframe cut (job)",
      description: "Reframes a finished video into 9:16, 1:1, 4:5 or 16:9 social deliverables using smart face/saliency tracking, blur fill (ideal for UI/text), or center crop.",
      inputSchema: {
        video: z.string().describe("path to source .mp4"),
        formats: z.array(z.enum(["9:16", "1:1", "4:5", "16:9"])).default(["9:16", "1:1"]),
        mode: z.enum(["smart", "blur", "center"]).default("smart"),
        outDir: z.string().optional(),
      },
    },
    async ({ video, formats, mode, outDir }) =>
      started(startJob("cut", ["cut", inRepo(video), "--formats", formats.join(","), "--mode", mode, ...(outDir ? ["--out", inRepo(outDir)] : [])])),
  )

  server.registerTool("platforms", { title: "List platforms", description: "Frame, length limits, hook deadline, safe zones, captions and loudness for each platform.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => text(platforms))

  server.registerTool("channels", { title: "List channels", description: "Every channel: its platforms, field and how many films it has made.", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => {
    const names = existsSync(channelsDir) ? readdirSync(channelsDir).filter((d) => existsSync(join(channelsDir, d, "channel.json"))) : []
    return text(names.map((n) => ({ ...readChannel(n), films: readHistory(n).length })).map(({ name, title, platforms: p, field, audience, films }) => ({ name, title, platforms: p, field, audience, films })))
  })

  server.registerTool(
    "channel",
    { title: "Read a channel", description: "A channel in full: signature rules, ranges, the owner's verdicts (taste), the history of films made, and its field's grammar. Read this before planning a film for it.", inputSchema: { name: z.string() }, annotations: { readOnlyHint: true } },
    async ({ name }) => {
      try {
        const c = readChannel(name)
        return text({ channel: c, history: readHistory(name), grammar: readGrammar(c) })
      } catch (e) {
        return fail((e as Error).message)
      }
    },
  )

  server.registerTool(
    "verdict",
    {
      title: "Record the owner's verdict",
      description: "Saves the owner's yes or no on a film as a rule for the channel's taste. Only call this with a verdict the owner actually gave, in their words where possible.",
      inputSchema: { channel: z.string(), film: z.string(), verdict: z.enum(["yes", "no"]), rule: z.string().describe("The rule it teaches, e.g. 'no camera shake on this channel'") },
    },
    async ({ channel, film, verdict, rule }) => {
      try {
        const c = readChannel(channel)
        c.taste.push({ date: new Date().toISOString().slice(0, 10), film, verdict, rule })
        writeFileSync(join(channelsDir, c.name, "channel.json"), JSON.stringify(c, null, 1))
        return text({ channel: c.name, verdicts: c.taste.length })
      } catch (e) {
        return fail((e as Error).message)
      }
    },
  )

  server.registerTool("field", { title: "Read a field grammar", description: "The measured grammar of a field (pace, hook, colour, composition, sound, voice), from `study`.", inputSchema: { field: z.string() }, annotations: { readOnlyHint: true } }, async ({ field }) => {
    const file = join(repoRoot, "fields", field.toLowerCase(), "grammar.json")
    return existsSync(file) ? text(readFileSync(file, "utf8")) : fail(`no field "${field}"; known: ${existsSync(join(repoRoot, "fields")) ? readdirSync(join(repoRoot, "fields")).join(", ") : "none"}`)
  })

  server.registerTool(
    "study",
    { title: "Study a field (job)", description: "Measures a set of 3-20 reference videos and writes fields/<field>/grammar.json plus a board page for the owner to approve. Uses local Whisper; a few minutes.", inputSchema: { field: z.string(), videos: z.array(z.string()).min(1), voice: z.boolean().default(true) } },
    async ({ field, videos, voice }) => started(startJob("study", ["study", field, ...videos.map(inRepo), ...(voice ? [] : ["--no-voice"])])),
  )

  server.registerTool(
    "reverse",
    { title: "Take a reference apart (job)", description: "Downloads a post's video (X, YouTube, Instagram... through yt-dlp) or reads a file, then measures every shot (still, length in beats, transition in), the tempo, light and colour. When rea-video is installed it also runs REA, which labels how every shot was made (live action, AI video, 3D, code render, screen recording...) plus overlays and sound; its labels are in brief.md and as \"rea\" on each draft shot. Writes work/reverse/<name>/: board.png, brief.md (measurements, shot table, the shot kinds, how to remake), plan.draft.json (one entry per shot, kind \"?\"), rea/ (report.html, storyboard.jpg) and a suggested look. Then follow the reverseVideo prompt.", inputSchema: { source: z.string().describe("a link to a post or a video file"), name: z.string().optional() } },
    async ({ source, name }) => started(startJob("reverse", ["reverse", /^https?:\/\//.test(source) ? source : inRepo(source), ...(name ? ["--name", name] : [])])),
  )

  server.registerTool(
    "rate",
    { title: "Rate a remake (job)", description: "Grade picture, motion, colour, type, sound and pacing locally. Writes rating.md and rating.json with paired stills for the agent to review.", inputSchema: { reference: z.string(), remake: z.string(), name: z.string().optional() } },
    async ({ reference, remake, name }) => started(startJob("rate", ["rate", inRepo(reference), inRepo(remake), ...(name ? ["--name", name] : [])])),
  )

  server.registerTool(
    "compare",
    { title: "Score a remake against its reference (job)", description: "Measures both videos and scores how close the remake is, 0 to 100: cuts a minute, shot lengths, short shots, transitions, light over time, average light, dark pixels, colour, letterbox. Writes a side-by-side video. Plans with \"reference\" are compared automatically after film renders.", inputSchema: { reference: z.string(), video: z.string(), name: z.string().optional() } },
    async ({ reference, video, name }) => started(startJob("compare", ["compare", inRepo(reference), inRepo(video), ...(name ? ["--name", name] : [])])),
  )
  server.registerTool(
    "providers",
    { title: "Provider catalog", description: "Every provider log-craft can route a job to, by capability (footage, photo, music, sfx, voice, image, video): how it works (find in a library or make with a model), its price, the key it needs, its licence, and whether it is ready here. Free providers come first by default.", inputSchema: { capability: z.enum(Object.keys(capabilities) as [Capability, ...Capability[]]).optional() }, annotations: { readOnlyHint: true } },
    async ({ capability }) => text(providers(capability).map((p) => ({ id: p.id, capability: p.capability, how: p.how, label: p.label, price: priceText(p), key: p.key?.name, license: p.license, ready: p.ready() ?? "ready" }))),
  )
  server.registerTool(
    "generate",
    { title: "Find or make one asset (job)", description: "Runs one job through the router: the best ready provider for the capability, falling back to the next if it fails. Paid providers (AI images, AI video, ElevenLabs) only run with spend: true, which needs the owner's yes first; tell them the price from the providers tool. Label AI-generated output when it is posted.", inputSchema: { capability: z.enum(Object.keys(capabilities) as [Capability, ...Capability[]]), prompt: z.string(), provider: z.array(z.string()).optional().describe("only these provider ids or prefixes, like fal/"), sort: z.enum(["auto", "free", "quality", "fast"]).optional(), maxCost: z.number().optional(), seconds: z.number().optional(), aspect: z.enum(["16:9", "9:16", "1:1"]).optional(), image: z.string().optional().describe("a still to animate or edit"), voice: z.string().optional(), out: z.string().optional(), spend: z.boolean().optional() } },
    async (a) =>
      started(startJob("generate", ["generate", a.capability, a.prompt, ...(a.provider?.length ? ["--provider", a.provider.join(",")] : []), ...(a.sort ? ["--sort", a.sort] : []), ...(a.maxCost !== undefined ? ["--max-cost", String(a.maxCost)] : []), ...(a.seconds ? ["--seconds", String(a.seconds)] : []), ...(a.aspect ? ["--aspect", a.aspect] : []), ...(a.image ? ["--image", inRepo(a.image)] : []), ...(a.voice ? ["--voice", a.voice] : []), ...(a.out ? ["--out", inRepo(a.out)] : []), ...(a.spend ? ["--spend"] : [])])),
  )

  server.registerPrompt("reverseVideo", { title: "Remake a video's type", description: "From a reference video to a remake of its form with your own product: reverse it, match each shot to a shot kind, list the gaps, render, compare and rate.", argsSchema: { source: z.string().describe("a link to the post or a video file"), product: z.string().describe("what the remake is for: your product, brand, logo file, screens, words"), folder: z.string().describe("where the remake goes, e.g. films/myLaunch") } }, ({ source, product, folder }) => ({
    messages: [{ role: "user", content: { type: "text", text: `Remake the type of this video for: ${product}\n\nSource: ${source}\n\n1. Run the reverse tool on the source and poll job. Read brief.md, then look at board.png and the stills of any shot you can't place (look tool). The REA says labels (live action, AI, 3D, code render...) are a pixel-statistics guess: check each against its still, and fix wrong ones with rea-video correct <dir>/rea --shots N --label <kind> so REA learns.\n2. In plan.draft.json give every shot a kind and its fields (brief.md lists the kinds). Footage: \`find\` with a description of the picture, never the reference's brand. Use the product's own logo, screens and words. Keep each shot's beats and cut: they are the reference's rhythm.\n3. Shots no kind can make are gaps: list them in brief.md under Gaps with their still and what they do, and tell the owner. Don't fake one with the wrong kind.\n4. Write ${folder}/story.md with the viralStory prompt (five gates), copy the plan to ${folder}/plan.json (keep "reference"), run frames and show the owner the board, set the look they pick.\n5. Run plan with render true and quality draft. The result includes a comparison with the reference (score and side by side): read it and the contact sheet, fix the weakest parts, render again.\n6. Never copy the reference's brand, logo, people or footage. Show the owner the side by side and the gaps before a full render.\n7. Run rate with the local reference and final remake paths, then poll job. Read rating.md and inspect the paired stills with look. Fill in Agent's own review in rating.md and the review object in rating.json with what you rebuilt, deliberate changes, an honest 1-10 rating and why. Show the owner the measured grade, breakdown, weakest pairs and your own rating.` } }],
  }))

  server.registerTool(
    "remix",
    { title: "Analyse one reference (job)", description: "Cuts, pace and a frame sheet from one reference video, plus a draft style.", inputSchema: { video: z.string(), name: z.string().optional() } },
    async ({ video, name }) => started(startJob("remix", ["remix", inRepo(video), ...(name ? ["--name", name] : [])])),
  )

  server.registerTool(
    "film",
    {
      title: "Build and render a scored film (job)",
      description:
        "Builds a film from a film.json. Styles with \"engine\": \"trailer\" (launchTrailer) render frame by frame in Python; the rest are HyperFrames shots on a beat-grid score. Refuses a film whose story.md fails a viral-story gate unless skipStory. Then it checks, renders it, makes a contact sheet and checks the sound. With a channel in the film, refuses twins of earlier films, reviews the render against the field and records it in the history. If the narration has no recorded take it records one with ElevenLabs, which costs credits: ask the owner first. Renders take about 5 minutes; use quality 'draft' while iterating.",
      inputSchema: { film: z.string().describe("path to film.json"), name: z.string().optional(), quality: z.enum(["draft", "looks", "delivery"]).default("draft"), buildOnly: z.boolean().default(false), allowTwin: z.boolean().default(false).describe("only if the owner said so"), skipStory: z.boolean().default(false).describe("only if the owner said so") },
    },
    async ({ film, name, quality, buildOnly, allowTwin, skipStory }) => started(startJob("film", ["film", inRepo(film), "--quality", quality, ...(name ? ["--name", name] : []), ...(buildOnly ? ["--build-only"] : []), ...(allowTwin ? ["--allow-twin"] : []), ...(skipStory ? ["--skip-story"] : [])])),
  )

  server.registerTool(
    "make",
    { title: "Make from a brief (job)", description: "The older brief pipeline (investigation, trueCrime, documentary styles): gather sources, build, check, render, contact sheet.", inputSchema: { brief: z.string(), name: z.string().optional(), quality: z.enum(["draft", "looks", "delivery"]).default("draft") } },
    async ({ brief, name, quality }) => started(startJob("make", ["make", inRepo(brief), "--quality", quality, ...(name ? ["--name", name] : [])])),
  )

  server.registerTool(
    "render",
    { title: "Render a project (job)", description: "Renders an existing HyperFrames project folder to out/<project>.mp4.", inputSchema: { project: z.string(), quality: z.enum(["draft", "looks", "delivery"]).default("draft") } },
    async ({ project, quality }) => started(startJob("render", ["render", inRepo(project), "--quality", quality])),
  )

  server.registerTool(
    "footage",
    { title: "Find footage (job)", description: "Searches Pixabay, Internet Archive and Wikimedia Commons for each shot in a plan.json and writes a review page with licences.", inputSchema: { plan: z.string() } },
    async ({ plan }) => started(startJob("footage", ["footage", inRepo(plan)])),
  )

  server.registerTool(
    "ingest",
    { title: "Add footage to a bank (job)", description: "Logs the owner's clips: Whisper word timings, shots, faces, sharpness, motion, fillers, retakes and ranges to keep. Clips already logged and unchanged are skipped. About a minute per 3 minutes of footage.", inputSchema: { bank: z.string(), paths: z.array(z.string()).min(1) } },
    async ({ bank, paths }) => started(startJob("ingest", ["ingest", bank, ...paths.map(inRepo)])),
  )

  server.registerTool("bankList", { title: "List a footage bank", description: "Every clip in a bank: length, lines, retakes, fillers, usable seconds and tags.", inputSchema: { bank: z.string() }, annotations: { readOnlyHint: true } }, async ({ bank }) => {
    try {
      return text(readBank(bank).map(({ segments, shots, fillers, ...c }) => ({ ...c, lines: segments.length, shots: shots.length, fillers: fillers.length })))
    } catch (e) {
      return fail((e as Error).message)
    }
  })

  server.registerTool(
    "bankSearch",
    { title: "Search a footage bank", description: "Finds moments by what was said, or clips by tag (talkingHead, bRoll, close, medium, wide, vertical, moving, locked, soft, clippedAudio).", inputSchema: { bank: z.string(), query: z.string(), limit: z.number().int().min(1).max(50).default(12) }, annotations: { readOnlyHint: true } },
    async ({ bank, query, limit }) => {
      try {
        return text(search(readBank(bank), query, limit))
      } catch (e) {
        return fail((e as Error).message)
      }
    },
  )

  server.registerTool(
    "rough",
    { title: "Rough-cut a talking head (job)", description: "Cuts a clean first pass of one clip: retakes and 'um's out, alternating punch-ins on the face. Writes out/<clip>-rough.mp4.", inputSchema: { bank: z.string(), clip: z.string(), punch: z.number().min(1).max(1.6).default(1.15) } },
    async ({ bank, clip, punch }) => started(startJob("rough", ["bank", bank, "rough", clip, "--punch", String(punch)])),
  )

  server.registerTool(
    "scout",
    { title: "Scout X (job)", description: "Reads X through Aside on the owner's signed-in browser (read only: never posts, likes or follows). Writes reports to work/growth/<date>/. X rate-limits after a few runs; run quote every few hours at most, the rest daily.", inputSchema: { jobs: z.array(z.enum(Object.keys(scoutJobs) as [string, ...string[]])).default([]).describe("empty means all") } },
    async ({ jobs }) => started(startJob("scout", ["scout", ...(jobs.length ? jobs : ["all"])])),
  )

  server.registerTool(
    "scoutReport",
    { title: "Read a scout report", description: "A scout report as markdown. Use the viral-post framework to say why each post worked and to write angles; never post them.", inputSchema: { job: z.enum(Object.keys(scoutJobs) as [string, ...string[]]), date: z.string().optional().describe("YYYY-MM-DD, default the latest") }, annotations: { readOnlyHint: true } },
    async ({ job, date }) => {
      const root = join(workDir, "growth")
      const days = existsSync(root) ? readdirSync(root).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && existsSync(join(root, d, `${job}.md`))).sort() : []
      const day = date ?? days[days.length - 1]
      const file = day ? join(root, day, `${job}.md`) : ""
      return day && existsSync(file) ? text(readFileSync(file, "utf8")) : fail(`no ${job} report${date ? ` for ${date}` : ""}; run scout first`)
    },
  )

  server.registerTool("job", { title: "Check a job", description: "Status of a job, its last log lines, and its result when done (video, sheet, review notes, files).", inputSchema: { id: z.string(), logLines: z.number().int().min(0).max(200).default(15) }, annotations: { readOnlyHint: true } }, async ({ id, logLines }) => {
    const j = readJob(id)
    if (!j) return fail(`no job "${id}"`)
    return text({ id: j.id, status: j.status, started: j.started, ended: j.ended, error: j.error, log: j.log.slice(-logLines), result: j.result })
  })

  server.registerTool("jobs", { title: "List jobs", description: "Recent jobs, newest first.", inputSchema: { limit: z.number().int().min(1).max(100).default(20) }, annotations: { readOnlyHint: true } }, async ({ limit }) => {
    const ids = existsSync(jobsDir) ? readdirSync(jobsDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : []
    const all = [...new Set([...live.keys(), ...ids])].map(readJob).filter((j): j is JobRecord => !!j).sort((a, b) => b.started.localeCompare(a.started))
    return text(all.slice(0, limit).map(({ id, tool, status, started: s, ended, error }) => ({ id, tool, status, started: s, ended, error })))
  })

  server.registerTool(
    "look",
    { title: "Look at an image", description: "Returns a contact sheet, frame sheet or still as an image so you can check your own work: text off-screen, blank shots, wrong highlights, a drifting camera. PNG, JPG or WebP inside the repo.", inputSchema: { path: z.string() }, annotations: { readOnlyHint: true } },
    async ({ path }) => {
      const full = resolve(repoRoot, path)
      // On Windows, relative() between two drives gives an absolute path.
      const within = relative(realpathSync(repoRoot), existsSync(full) ? realpathSync(full) : full)
      if (within.startsWith("..") || isAbsolute(within)) return fail("only images inside the log-craft repo")
      const type = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(full).toLowerCase()]
      if (!type) return fail("png, jpg or webp only")
      if (!existsSync(full)) return fail(`no such image: ${full}`)
      return { content: [{ type: "image" as const, data: readFileSync(full).toString("base64"), mimeType: type }] }
    },
  )

  return server
}

export async function serve(): Promise<void> {
  await makeServer().connect(new StdioServerTransport())
}
