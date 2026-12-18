#!/usr/bin/env bun
import { cpSync, readdirSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { remix } from "../src/remix"
import { build, readBrief } from "../src/build"
import { buildFilm, fingerprint, readFilm } from "../src/film"
import { channelPlatforms, channelsDir, readChannel, readGrammar, readHistory, record, review, vary } from "../src/channel"
import { checkSound } from "../src/score/check"
import { check, finish, render, sheet } from "../src/render"
import { repoRoot, stylesDir } from "../src/shared/paths"
import { findFootage } from "../src/gather/footage"
import { jobs, scout, type Job } from "../src/growth/scout"
import { measureRender, study } from "../src/study"
import { engineOf, looks, readTrailer, renderTrailer, styleFrames, trailerFingerprint } from "../src/trailer"
import { storyOf } from "../src/story"
import { applyLook, compilePlan } from "../src/plan"
import { rate } from "../src/reverse/rate"
import { compare, reverse } from "../src/reverse"
import { ingest, readBank, rough, search } from "../src/bank"
import { doctor, setup } from "../src/setup"
import { useTools } from "../src/setup/tools"
import { isVideoFramework, listTemplates, runTemplate, validateTemplate, type VideoFramework } from "../src/templates"
import { cutVideo, parseFormats, type CutMode } from "../src/cut"
import { renderRedEdit, type RedFormat } from "../src/redEdit"
import { capabilities, gatewayBalance, refreshCatalog, gatewayReady, plan as routePlan, priceText, providers, route, type Capability, type Prefs } from "../src/router/catalog"
import { say } from "../src/shared/run"

const usage = `log-craft: agent-driven video making

  log-craft doctor                         what's installed, and which features are ready
  log-craft setup [part...]                install the free tools into tools/ (node, hyperframes, ffmpeg, python, models, blender, effectcraft, logCli)
  log-craft setup recommended | all     install everything a new user needs (or every optional part too)
  log-craft install                      first run: banner, recommended parts, connect, welcome
  log-craft connect                      register the MCP server with Claude Code, Codex, Cursor and Claude Desktop
  log-craft styles                         list the styles (recipes in styles/)
  log-craft templates                      list installed EffectCraft video frameworks (netflixTrailer, streamerVertical, streamerIrl), motion templates and skills
  log-craft template <framework> <config.json> [--out file.mp4] [--render] [--skip-validate]  build, validate and optionally render a template framework project in EffectCraft
  log-craft validate <netflixTrailer|streamerVertical> <project.ecproj> [--video file.mp4]  validate an EffectCraft project (and optional rendered video) against framework rules
  log-craft remix <video> [--name <style>] analyse a reference: cuts, pacing, frame sheet, a draft style
  log-craft build <brief.json> [--name n]  gather real sources and write a HyperFrames project
  log-craft render <project> [--quality draft|looks|delivery]
  log-craft cut <video> [--formats 9:16,1:1,4:5] [--mode smart|blur|center] [--out dir]  reframe a video for social platforms (smart face/saliency tracking, blur fill, or center crop)
  log-craft make <brief.json> [--quality q] build, check, render and make a contact sheet
  log-craft demo [--look l] [--quality draft]  renders the bundled demo (demo/: the first computer bug, 1947) from its plan, offline, with free media only
  log-craft reverse <link or video> [--name n] [--no-rea]  take a reference apart: shots with stills, beats, transitions, light, colour, and REA's label for every shot (live action, AI, 3D, code render...); a brief, a suggested look and a draft plan to remake its type
  log-craft rate <reference> <remake> [--name n]  grade picture, motion, colour, type, sound and pacing with paired stills and an agent review
  log-craft compare <reference> <video> [--name n]  score a remake against its reference (pace, shots, transitions, light, colour) and write a side-by-side video
  log-craft providers [capability]         the catalog: every provider for footage, photo, music, sfx, voice, image and video, its price, key and licence, and whether it is ready
  log-craft generate <capability> "<prompt>" [--provider a,b] [--ignore a,b] [--sort auto|free|quality|fast] [--max-cost usd] [--seconds n] [--aspect 16:9|9:16|1:1] [--image still] [--voice v] [--out file] [--spend]  one job through the router: the best ready provider, falling back to the next; paid providers only with --spend
  log-craft looks                          the trailer looks, each from a reference video
  log-craft frames <plan.json|film.json> [--looks a,b]  style frames: the same shots in each look, side by side, in seconds
  log-craft plan <plan.json> [--name n] [--look l] [--render] [--quality q] [--spend]  a short plan (shots in beats, a search per picture) into film.json: beats and drop, free footage with credits (docs/plan.md); --render goes on to film (no look in the plan: shows style frames and asks)
  log-craft film <film.json> [--name n] [--quality q] [--build-only] [--allow-twin] [--skip-story]  a scored film: build, check, render, check the sound; with a channel, refuse twins, review against the field, record the history
  log-craft footage <plan.json>            search Pixabay, Internet Archive and Wikimedia Commons per shot; writes a review page
  log-craft channel [<name> [record <film.json> <video> | verdict <film> yes|no "<rule>"]]  channels: platforms, field, signature, taste, history
  log-craft ingest <bank> <clips or folders...>  log your own footage: Whisper transcript, shots, faces, fillers, retakes, ranges to keep
  log-craft bank <bank> [search "<words>" | rough <clip> [--punch 1.15]]  list, search by what was said or by tag, cut a clean talking-head pass
  log-craft study <field> <video...> [--no-voice]  measure a set of references: pace, beat sync, colour, shot size, sound, voice; writes fields/<field>/grammar.json and a board page
  log-craft scout [all|hunter|quote|hooks|articles|trends|brand ...]  read X through Aside: outliers, rising posts, hooks, Articles, trends, your own drift; reports in work/growth/<date>

  Add --json for machine-readable output.`

function flag(args: string[], name: string): string | undefined {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : undefined
}

function dropFlags(args: string[], bare: string[], valued: string[]): string[] {
  return args.filter((a, i) => !bare.includes(a) && !valued.includes(a) && !valued.includes(args[i - 1] ?? ""))
}

function openFile(file: string) {
  const args = process.platform === "win32" ? ["cmd", "/c", "start", "", file] : [process.platform === "darwin" ? "open" : "xdg-open", file]
  Bun.spawn(args, { stdout: "ignore", stderr: "ignore" })
}

/** Shows the style frames and asks which look to render, with the least recently used one as the default. */
async function pickLook(film: string, fallback: string, name?: string): Promise<string> {
  process.stderr.write("no look chosen: rendering style frames of each look...\n")
  const board = await styleFrames(film, undefined, name)
  openFile(board)
  const all = looks()
  process.stderr.write(`\nstyle frames: ${board}\n\n${all.map((l, i) => `  ${i + 1}. ${l.name.padEnd(8)} ${l.about}`).join("\n")}\n\n`)
  for (;;) {
    const answer = (prompt(`Which look? [1-${all.length}, Enter for ${fallback}]`) ?? "").trim()
    if (!answer) return fallback
    const hit = all[Number(answer) - 1] ?? all.find((l) => l.name === answer)
    if (hit) {
      process.stderr.write(`look: ${hit.name} (add "look": "${hit.name}" to the plan to keep it)\n`)
      return hit.name
    }
  }
}

function emit(json: boolean, value: unknown, text: string) {
  process.stdout.write(json ? JSON.stringify(value, null, 2) + "\n" : text + "\n")
}

async function main(argv: string[]) {
  useTools()
  const [command, target] = argv
  const json = argv.includes("--json")
  const quality = (flag(argv, "quality") ?? "looks") as "draft" | "looks" | "delivery"
  if (!command || command === "help" || command === "--help") return emit(false, null, usage)
  if (["providers", "generate", "plan"].includes(command)) {
    // OpenRouter's model list and prices: refreshed weekly, or now with --refresh. A failed refresh keeps the cache.
    const n = await refreshCatalog(argv.includes("--refresh")).catch((e: Error) => (say(`OpenRouter catalog not refreshed: ${e.message}`), null))
    if (n) say(`OpenRouter catalog: ${n} image and video models`)
  }
  if (command === "styles") {
    const styles = readdirSync(stylesDir).filter((d) => existsSync(join(stylesDir, d, "style.json")))
    const rows = styles.map((s) => JSON.parse(readFileSync(join(stylesDir, s, "style.json"), "utf8")) as { name: string; status: string; pacing?: string; aspect?: string })
    return emit(json, rows, rows.map((r) => `${r.name.padEnd(22)} ${r.status.padEnd(8)} ${r.aspect ?? ""} ${r.pacing ?? ""}`).join("\n"))
  }
  if (command === "templates") {
    const cat = listTemplates()
    const lines = [
      "Video frameworks",
      ...cat.frameworks.map((f) => `  ${f.ready ? "ok" : "--"}  ${f.id.padEnd(18)} ${f.aspect.padEnd(16)} ${f.label}`),
      "",
      `Motion templates (${cat.motionTemplates.length}): ${cat.motionTemplates.map((m) => m.name).join(", ") || "none"}`,
      `Skills (${cat.skills.length}): ${cat.skills.join(", ") || "none"}`,
    ]
    return emit(json, cat, lines.join("\n"))
  }
  if (command === "template") {
    const kind = target ?? ""
    const config = argv[2]
    if (!isVideoFramework(kind) || !config || config.startsWith("--")) {
      throw new Error("template <netflixTrailer|streamerVertical|streamerIrl> <config.json> [--out file.mp4] [--render] [--skip-validate]")
    }
    const res = await runTemplate(kind as VideoFramework, config, {
      render: argv.includes("--render"),
      out: flag(argv, "out"),
      skipValidate: argv.includes("--skip-validate"),
    })
    return emit(json, res, [`project ${res.project}`, `validated ${res.validated ? "ok" : "skipped"}`, ...(res.video ? [`video ${res.video}`] : [])].join("\n"))
  }
  if (command === "validate") {
    const kind = target
    const project = argv[2]
    if ((kind !== "netflixTrailer" && kind !== "streamerVertical") || !project || project.startsWith("--")) {
      throw new Error("validate <netflixTrailer|streamerVertical> <project.ecproj> [--video file.mp4]")
    }
    const res = await validateTemplate(kind, project, flag(argv, "video"))
    if (!res.ok) process.exitCode = 1
    return emit(json, res, `${res.ok ? "PASS" : "FAIL"} ${res.kind}: ${res.project}${res.output ? `\n${res.output}` : ""}`)
  }
  if (command === "scout") {
    const names = argv.slice(1).filter((a) => !a.startsWith("--"))
    const unknown = names.filter((a) => a !== "all" && !(a in jobs))
    if (unknown.length) throw new Error(`unknown scout job: ${unknown.join(", ")}\n\n${usage}`)
    const result = await scout(names.length === 0 || names.includes("all") ? "all" : (names as Job[]))
    if (result.failed.length) process.exitCode = 1
    return emit(json, result, [...result.files, ...result.failed.map((f) => `failed ${f}`)].join("\n"))
  }
  if (command === "demo") {
    const missing = (await doctor()).parts.filter((part) => ["python", "ffmpeg", "voice"].includes(part.id) && !part.ok)
    if (missing.length) throw new Error(`the demo needs ${missing.map((m) => m.id).join(", ")}: run  bun bin/logCraft.ts setup ${missing.map((m) => m.id).join(" ")}`)
    // An agent or a script can't answer the look question, so the demo gets one. In a terminal it still asks.
    const look = argv.includes("--look") || (process.stdin.isTTY && !argv.includes("--json")) ? [] : ["--look", "cinema"]
    // Rendered from a copy: compiling writes film.json and credits.json beside the plan, and demo/ is tracked by git.
    const copy = join(import.meta.dir, "..", "work", "demo")
    cpSync(join(import.meta.dir, "..", "demo"), copy, { recursive: true })
    return main(["plan", join(copy, "plan.json"), "--render", ...argv.slice(1), ...look])
  }
  if (command === "doctor") {
    const report = await doctor()
    const mark = (ok: boolean) => (ok ? "ok  " : "--  ")
    return emit(json, report, ["Parts", ...report.parts.map((p) => `  ${mark(p.ok)}${p.label}${p.ok ? "" : `: ${p.problem}${p.fix ? ` -> ${p.fix}` : ""}`}`), "", "Features", ...report.features.map((f) => `  ${mark(f.ready)}${f.name}${f.ready ? "" : ` (needs ${f.missing.join(", ")})`}`)].join("\n"))
  }
  if (command === "connect") {
    const { connect } = await import("../src/setup/connect")
    const r = connect()
    return emit(json, r, r.map((c) => `${c.app.padEnd(15)} ${c.status}${c.detail ? ` (${c.detail})` : ""}`).join("\n"))
  }
  if (command === "setup" || command === "install") {
    // `install` is the first-run path (install.sh, install.ps1): the recommended parts, then connect, then a welcome.
    const which = command === "install" ? ["recommended"] : argv.slice(1).filter((a) => !a.startsWith("--"))
    const ui = !json && (await import("../src/setup/ui"))
    if (!ui || !ui.pretty()) {
      const result = await setup(which)
      if (result.failed.length) process.exitCode = 1
      if (command === "install") {
        const { connect } = await import("../src/setup/connect")
        const connected = connect()
        return emit(json, { ...result, connected }, [...result.failed.map((f) => `failed ${f}`), ...connected.map((c) => `${c.app}: ${c.status}`)].join("\n") || "installed")
      }
      return emit(json, result, [...result.installed.map((i) => `installed ${i}`), ...result.skipped.map((s) => `skipped ${s}`), ...result.failed.map((f) => `failed ${f}`)].join("\n") || "nothing to do")
    }
    await ui.banner()
    const screen = ui.installScreen()
    let result: Awaited<ReturnType<typeof setup>>
    try {
      result = await setup(which, screen.events)
    } finally {
      screen.close()
    }
    const system = result.failed.find((f) => f.startsWith("system: "))
    if (system) process.stderr.write(`  ${ui.c.burn("First, your system needs a few libraries:")}\n  ${ui.c.chalk(system.slice(8))}\n\n`)
    if (result.failed.length) process.exitCode = 1
    if (command === "install") {
      const { connect } = await import("../src/setup/connect")
      const connected = connect()
      ui.welcome({ failed: result.failed, features: (await doctor()).features, connected })
    } else process.stderr.write(`\n  ${result.failed.length ? ui.c.burn(`${result.failed.length} failed`) : ui.c.teal("Done.")} ${ui.c.dim("bun bin/logCraft.ts doctor shows what's ready.")}\n\n`)
    return
  }
  if (command === "channel") {
    const [, name, action, ...rest] = argv.filter((a) => !a.startsWith("--"))
    if (!name) {
      const names = existsSync(channelsDir) ? readdirSync(channelsDir).filter((d) => existsSync(join(channelsDir, d, "channel.json"))) : []
      const rows = names.map(readChannel)
      return emit(json, rows, rows.map((c) => `${c.name.padEnd(20)} ${c.platforms.join(", ").padEnd(28)} field ${c.field ?? "none yet"}, ${readHistory(c.name).length} films`).join("\n"))
    }
    const c = readChannel(name)
    if (action === "record") {
      const [filmFile, video] = rest
      if (!filmFile || !video) throw new Error("channel <name> record <film.json> <video>")
      const { film, plan } = readFilm(resolve(filmFile))
      const measured = await measureRender(resolve(video))
      const print = { ...fingerprint(film, plan), video: resolve(video), palette: measured.measure.picture.palette.slice(0, 5).map((p) => p.hex), cutsPerMinute: Math.round(measured.summary.cutsPerMinute * 10) / 10 }
      record(c.name, print)
      return emit(json, print, `recorded "${film.title}" in ${c.title}'s history`)
    }
    if (action === "verdict") {
      const [film, verdict, ...rule] = rest
      if (!film || (verdict !== "yes" && verdict !== "no") || !rule.length) throw new Error('channel <name> verdict <film> yes|no "<the rule it teaches>"')
      c.taste.push({ date: new Date().toISOString().slice(0, 10), film, verdict, rule: rule.join(" ") })
      writeFileSync(join(channelsDir, c.name, "channel.json"), JSON.stringify(c, null, 1))
      return emit(json, c.taste, `${c.title}: ${c.taste.length} verdicts`)
    }
    const history = readHistory(c.name)
    return emit(json, { channel: c, history }, [`${c.title} (${c.platforms.join(", ")}), field ${c.field ?? "none yet"}`, `audience: ${c.audience}`, `voice: ${c.voice}`, ...c.signature.rules.map((r) => `rule: ${r}`), ...c.taste.map((t) => `taste ${t.date} ${t.verdict} on ${t.film}: ${t.rule}`), ...history.map((h) => `film ${h.date} ${h.film}: opens ${h.opening}, ${h.music.length} music sources, ${h.assets.length} assets, palette ${h.palette.join(" ")}`)].join("\n"))
  }
  if (command === "ingest") {
    const paths = argv.slice(2).filter((a) => !a.startsWith("--"))
    if (!target || !paths.length) throw new Error(`ingest needs a bank name and clips or folders\n\n${usage}`)
    const result = await ingest(target, paths)
    return emit(json, result, [`${result.logged.length} logged, ${result.skipped.length} already in the bank: ${result.bank}`, ...result.failed.map((f) => `failed ${f}`)].join("\n"))
  }
  if (command === "bank") {
    const [, name, action, ...rest] = argv.filter((a) => !a.startsWith("--"))
    if (!name) throw new Error(`bank <name> [search "<words>" | rough <clip>]\n\n${usage}`)
    const clips = readBank(name)
    if (action === "search") {
      const hits = search(clips, rest.join(" "))
      return emit(json, hits, hits.map((h) => `${h.clip.padEnd(24)} ${h.from.toFixed(1).padStart(7)}-${h.to.toFixed(1).padEnd(7)} ${h.text.slice(0, 90)}`).join("\n") || "nothing found")
    }
    if (action === "rough") {
      if (!rest[0]) throw new Error("bank <name> rough <clip>")
      const result = await rough(name, rest[0], { punch: Number(flag(argv, "punch") ?? 1.15) })
      return emit(json, result, `${result.video}: ${result.kept} pieces, ${result.cutSeconds} s`)
    }
    return emit(json, clips.map(({ segments, ...c }) => ({ ...c, words: segments.reduce((s, x) => s + x.words.length, 0) })), clips.map((c) => `${c.id.padEnd(24)} ${c.seconds.toFixed(0).padStart(5)} s  ${c.segments.length} lines, ${c.retakes.length} retakes, ${c.fillers.length} fillers, keep ${c.keep.reduce((s, [a, b]) => s + b - a, 0).toFixed(0)} s  [${c.tags.join(", ")}]`).join("\n"))
  }
  if (command === "study") {
    const videos = argv.slice(2).filter((a) => !a.startsWith("--"))
    if (!target || !videos.length) throw new Error(`study needs a field name and videos\n\n${usage}`)
    const result = await study(target, videos, { voice: !argv.includes("--no-voice") })
    return emit(json, result, `grammar ${result.grammar}\nboard ${result.board}`)
  }
  if (!target && command !== "looks" && command !== "providers") throw new Error(`${command} needs a path\n\n${usage}`)
  if (command === "remix") {
    const result = await remix(resolve(target), flag(argv, "name"))
    const a = result.analysis
    return emit(json, result, `style ${result.style}: ${a.durationSeconds} s ${a.aspect}, ${a.cuts.length} cuts (${a.cutsPerSecond}/s, ${a.pacing}), sheet ${a.sheet}`)
  }
  if (command === "build") {
    const project = await build(readBrief(resolve(target)), flag(argv, "name"))
    return emit(json, { project }, project)
  }
  if (command === "render") {
    const video = await render(resolve(target), quality)
    return emit(json, { video }, video)
  }
  if (command === "cut") {
    const formats = parseFormats(flag(argv, "formats"))
    const mode = (flag(argv, "mode") ?? "smart") as CutMode
    if (!["smart", "blur", "center"].includes(mode)) throw new Error(`cut --mode must be smart, blur or center (got ${mode})`)
    const res = await cutVideo(target, { formats, mode, outDir: flag(argv, "out") })
    return emit(json, res, res.outputs.map((o) => `${o.format.padEnd(5)} ${o.file} (${o.width}x${o.height}, ${o.mode})`).join("\n"))
  }
  if (command === "footage") {
    const result = await findFootage(resolve(target))
    return emit(json, result, `${result.count} candidates, review ${result.page}`)
  }
  if (command === "reverse") {
    const r = await reverse(target, flag(argv, "name"), { rea: !argv.includes("--no-rea") })
    const s = r.summary
    return emit(json, r, `${s.seconds} s, ${s.shots} shots (${s.cutsPerMinute} a minute), ${s.bpm ?? "no"} BPM, ${s.mono ? "black and white" : `colour in ${Math.round(s.colourFrames * 100)}% of frames`}, transitions ${Object.entries(s.transitions).map(([k, v]) => `${v} ${k}`).join(", ")}\n${r.rea ? `REA: ${r.rea.verdict}\nREA report ${r.rea.report}` : "REA: not run (log-craft setup templates installs it)"}\nboard ${r.board}\nbrief ${r.brief}\ndraft plan ${r.plan} (look ${r.look}; every shot needs a kind)`)
  }
  if (command === "rate") {
    const remake = argv[2]
    if (!remake || remake.startsWith("--")) throw new Error("rate <reference> <remake> [--name n]")
    const r = rate(resolve(target), resolve(remake), flag(argv, "name"))
    return emit(json, r, [`${r.score}/100 (${r.grade})`, ...r.parts.map(p => `  ${p.name} ${p.score ?? "n/a"}: ${p.measured}`), r.verdict, r.report, r.file].join("\n"))
  }
  if (command === "compare") {
    const video = argv[2]
    if (!video || video.startsWith("--")) throw new Error("compare <reference video> <your video>")
    const c = await compare(resolve(target), resolve(video), flag(argv, "name"))
    return emit(json, c, [`${c.score}/100`, ...c.parts.map((p) => `  ${String(p.score).padStart(3)}  ${p.name}: ${p.ours} (reference ${p.reference})`), `side by side ${c.sideBySide}`].join("\n"))
  }
  if (command === "providers") {
    const caps = (target && !target.startsWith("--") ? [target] : Object.keys(capabilities)) as Capability[]
    if (caps.some((c) => !(c in capabilities))) throw new Error(`capabilities: ${Object.keys(capabilities).join(", ")}`)
    const rows = caps.map((c) => ({ capability: c, about: capabilities[c], providers: providers(c).filter((p) => p.featured !== false || argv.includes("--all")).map((p) => ({ id: p.id, label: p.label, how: p.how, price: priceText(p), key: p.key?.name, license: p.license, ready: p.ready() ?? "ready", pro: !!p.key && p.price !== "free" && !process.env[p.key.name] && !gatewayReady() })) }))
    const line = (p: (typeof rows)[number]["providers"][number]) => `  ${p.ready === "ready" ? "ok" : "--"}  ${p.id.padEnd(36)} ${p.price.padEnd(30)} ${p.label}${p.pro ? " (via log-craft Pro)" : ""}${p.ready === "ready" ? "" : `\n      ${p.ready}`}`
    const credits = await gatewayBalance().catch((e: Error) => e.message)
    const pro = credits === null ? "" : `\n\nlog-craft Pro: ${typeof credits === "number" ? `$${credits.toFixed(2)} credit` : credits}`
    const hidden = argv.includes("--all") ? 0 : caps.reduce((n, c) => n + providers(c).filter((p) => p.featured === false).length, 0)
    const more = hidden ? `\n\n${hidden} more OpenRouter models: log-craft providers${target && !target.startsWith("--") ? ` ${target}` : ""} --all` : ""
    return emit(json, rows, rows.map((r) => `${r.capability}: ${r.about}\n${r.providers.map(line).join("\n")}`).join("\n\n") + more + pro)
  }
  if (command === "generate") {
    const capability = target as Capability
    const prompt = argv[2]
    if (!(capability in capabilities) || !prompt || prompt.startsWith("--")) throw new Error(`generate <capability> "<prompt>"; capabilities: ${Object.keys(capabilities).join(", ")}`)
    const list = (name: string) => flag(argv, name)?.split(",").map((x) => x.trim()).filter(Boolean)
    const out = flag(argv, "out")
    const base = out ? resolve(out).replace(/\.[a-z0-9]+$/i, "") : join(repoRoot, "out", "generated", `${capability}-${Date.now()}`)
    const prefs: Prefs = { only: list("provider"), ignore: list("ignore"), sort: flag(argv, "sort") as Prefs["sort"], maxCost: flag(argv, "max-cost") ? Number(flag(argv, "max-cost")) : undefined, spend: argv.includes("--spend"), usage: join(repoRoot, "out", "generated", "usage.jsonl") }
    const req = { prompt, seconds: flag(argv, "seconds") ? Number(flag(argv, "seconds")) : undefined, aspect: flag(argv, "aspect") as "16:9" | undefined, image: flag(argv, "image") ? resolve(flag(argv, "image")!) : undefined, voice: flag(argv, "voice") }
    const order = routePlan(capability, req, prefs)
    process.stderr.write(`log-craft: ${capability}: ${order.tries.map((p) => p.id).join(" > ") || "no provider ready"}\n`)
    mkdirSync(dirname(base), { recursive: true })
    const made = await route(capability, req, base, prefs)
    return emit(json, made, `${made.file}\n${made.provider}${made.ai ? " (AI-generated: label it when you post)" : ""}, ${made.license}\ncredit: ${made.credit}${made.cost ? `\ncost: $${made.cost}` : ""}`)
  }
  if (command === "looks") {
    const all = looks()
    return emit(json, all, all.map((l) => `${l.name.padEnd(8)} ${l.about}\n         from ${l.reference}`).join("\n"))
  }
  if (command === "frames") {
    if (!target) throw new Error("frames <film.json or plan.json> [--looks a,b]")
    let film = resolve(target)
    if (!JSON.parse(readFileSync(film, "utf8")).shots?.some((s: { at?: unknown }) => s.at !== undefined)) film = (await compilePlan(film, { name: flag(argv, "name") })).film
    const board = await styleFrames(film, flag(argv, "looks")?.split(","), flag(argv, "name"))
    return emit(json, { board }, `board ${board}\none row per look; set "look" in the plan to the one you want`)
  }
  if (command === "plan") {
    if (!target) throw new Error("plan <plan.json>")
    const made = await compilePlan(resolve(target), { name: flag(argv, "name"), spend: argv.includes("--spend"), look: flag(argv, "look") })
    for (const w of made.warnings) process.stderr.write(`log-craft: warning: ${w}\n`)
    if (argv.includes("--render") && !made.chosen) {
      if (json || !process.stdin.isTTY) throw new Error(`no look chosen. Run  log-craft frames ${relative(process.cwd(), resolve(target))}, show the owner the board, then set "look" in the plan or pass --look <${looks().map((l) => l.name).join("|")}>`)
      made.look = await pickLook(made.film, made.look, flag(argv, "name"))
      applyLook(made.film, made.look)
    }
    if (argv.includes("--render")) return main(["film", made.film, ...dropFlags(argv.slice(2), ["--render", "--spend"], ["--look"])])
    return emit(json, made, `film ${made.film}\ncredits ${made.credits}\n${made.shots} shots, ${made.seconds} s, drop ${made.drop ?? "none"}, ${made.found} pictures found, look ${made.look}\nnext: log-craft film ${relative(process.cwd(), made.film)} --quality draft`)
  }
  if (command === "film") {
    const story = storyOf(resolve(target))
    if (story && !story.ok && !argv.includes("--skip-story")) throw new Error(`the story doesn't pass the viral-story gates (${story.file}):\n  ${story.problems.join("\n  ")}\nRewrite it, or pass --skip-story if the owner wants to render anyway.`)
    if (!story && readFilmChannel(resolve(target))) process.stderr.write('log-craft: this channel film has no "story" (story.md with the five viral-story gates); render it only if the owner has signed off the script\n')
  }
  if (command === "film" && engineOf(resolve(target)) === "redEdit") {
    const format = flag(argv, "format") as RedFormat | undefined
    const res = await renderRedEdit(resolve(target), {
      name: flag(argv, "name"),
      quality,
      format,
      buildOnly: argv.includes("--build-only"),
    })
    return emit(json, res, res.video ? `video ${res.video}\nsheet ${res.sheet}` : `project ${res.project} (${res.seconds.toFixed(2)} s)`)
  }
  if (command === "film" && engineOf(resolve(target)) === "trailer") {
    const file = resolve(target)
    const trailer = readTrailer(file)
    const channel = trailer.channel ? readChannel(trailer.channel) : null
    const print = trailerFingerprint(file)
    if (channel) {
      const twins = vary(print, readHistory(channel.name))
      if (twins.length && !argv.includes("--allow-twin")) throw new Error(`"${trailer.title}" is a twin of an earlier ${channel.title} film:\n  ${twins.join("\n  ")}\nChange it, or pass --allow-twin if the owner wants that.`)
      for (const t of twins) process.stderr.write(`log-craft: twin (allowed): ${t}\n`)
    }
    const video = await renderTrailer(file, flag(argv, "name"), quality)
    const contact = await sheet(video)
    const measured = await measureRender(video)
    const notes = channel ? review(measured.summary, readGrammar(channel), channelPlatforms(channel)[0] ?? null) : []
    if (channel && quality !== "draft") record(channel.name, { ...print, video, palette: measured.measure.picture.palette.slice(0, 5).map((p) => p.hex), cutsPerMinute: Math.round(measured.summary.cutsPerMinute * 10) / 10 })
    // A remake: compare it with its reference.
    const against = typeof trailer.reference === "string" ? resolve(repoRoot, trailer.reference) : null
    const comparison = against && existsSync(against) ? await compare(against, video, flag(argv, "name") ?? basename(dirname(file))) : null
    const compared = comparison ? `\ncompared with the reference: ${comparison.score}/100 (${comparison.parts.filter((p) => p.score < 70).map((p) => `${p.name} ${p.ours} vs ${p.reference}`).join(", ") || "every part close"})\nside by side ${comparison.sideBySide}` : ""
    return emit(json, { video, sheet: contact, review: notes, comparison }, `video ${video}\nsheet ${contact}${notes.length ? `\nreview: ${notes.join("; ")}` : channel ? "\nreview: inside the field's grammar" : ""}${compared}`)
  }
  if (command === "film") {
    const { film, plan } = readFilm(resolve(target))
    const channel = film.channel ? readChannel(film.channel) : null
    const print = fingerprint(film, plan)
    if (channel) {
      const twins = vary(print, readHistory(channel.name))
      if (twins.length && !argv.includes("--allow-twin")) throw new Error(`"${film.title}" is a twin of an earlier ${channel.title} film:\n  ${twins.join("\n  ")}\nChange it, or pass --allow-twin if the owner wants that.`)
      for (const t of twins) process.stderr.write(`log-craft: twin (allowed): ${t}\n`)
    }
    const { project, score } = await buildFilm(resolve(target), flag(argv, "name"))
    const files = { voice: score.voice, music: score.music, master: score.master }
    if (argv.includes("--build-only")) {
      const sound = await checkSound(score.timeline, files, project)
      return emit(json, { project, sound }, `${project}\nsound ${sound.ok ? "ok" : sound.problems.join("; ")}`)
    }
    const ok = await check(project)
    if (!ok) process.stderr.write("log-craft: check reported problems; rendering anyway, read them above\n")
    const video = await render(project, quality)
    const contact = await sheet(video)
    const sound = await checkSound(score.timeline, { ...files, render: video }, project)
    const measured = await measureRender(video)
    const notes = channel ? review(measured.summary, readGrammar(channel), channelPlatforms(channel)[0] ?? null) : []
    if (channel) record(channel.name, { ...print, video, palette: measured.measure.picture.palette.slice(0, 5).map((p) => p.hex), cutsPerMinute: Math.round(measured.summary.cutsPerMinute * 10) / 10 })
    return emit(json, { project, video, sheet: contact, checkPassed: ok, sound, review: notes }, `video ${video}\nsheet ${contact}\nsound ${sound.ok ? "ok" : sound.problems.join("; ")}${notes.length ? `\nreview: ${notes.join("; ")}` : channel ? "\nreview: inside the field's grammar" : ""}`)
  }  if (command === "make") {
    const brief = readBrief(resolve(target))
    const project = await build(brief, flag(argv, "name"))
    const ok = await check(project)
    if (!ok) process.stderr.write("log-craft: check reported problems; rendering anyway, read them above\n")
    const rendered = await render(project, quality)
    const video = brief.style === "investigation" ? rendered : await finish(rendered)
    const contact = await sheet(video)
    return emit(json, { project, video, sheet: contact, checkPassed: ok }, `video ${video}\nsheet ${contact}`)
  }
  throw new Error(`unknown command: ${command}\n\n${usage}`)
}

function readFilmChannel(file: string): string | undefined {
  return (JSON.parse(readFileSync(file, "utf8")) as { channel?: string }).channel
}

// Bun 1.4.5 on Linux ignores process.exitCode when the process ends on its own, so a failure exits explicitly.
// Success is left to end naturally, so nothing still running (an opened file, a server) is cut off.
main(process.argv.slice(2)).then(() => {
  if (process.exitCode) process.exit(process.exitCode)
}, (error: Error) => {
  process.stderr.write(`log-craft: ${error.message}\n`)
  process.exit(1)
})
