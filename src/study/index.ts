// `log-craft study <field> <video...>`: measures a set of reference videos and writes the field's grammar, the numbers
// a channel and the edit read instead of guessing (pace, beat sync, colour, shot size, sound, voice, hook).
// grammar.json goes to fields/<field>/ (tracked); the per-video measures and the board page stay in work/study/<field>/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, extname, join, relative, resolve } from "node:path"
import { analyse, type Analysis } from "../remix"
import { repoRoot, slug, workDir } from "../shared/paths"
import { mustRun, say } from "../shared/run"

export type Measure = {
  picture: {
    brightness: number
    key: "low" | "mid" | "high"
    contrast: number
    saturation: number
    colourfulShare: number
    mainHues: string[]
    palette: { hex: string; share: number }[]
    letterbox: number
    faceShare: number
    shotSizes: Record<"wide" | "medium" | "close" | "extremeClose", number>
    subjectX: { left: number; centre: number; right: number } | null
    motion: number
  }
  sound: { tempo: number; onsetsPerSecond: number; cutsOnBeat: number | null; loudness: number | null; silentShare: number; energyCurve: number[] } | null
  voice: { words: number; wordsPerMinute: number; speechShare: number; firstWordAt: number | null; transcript: string } | null
}

export type Reference = { file: string; analysis: Analysis; measure: Measure }

export type Range = { median: number; min: number; max: number }

export type Grammar = {
  field: string
  references: string[]
  studied: string
  aspect: Analysis["aspect"]
  pace: { seconds: Range; averageShotSeconds: Range; cutsPerMinute: Range; curve: number[]; cutsOnBeat: Range | null }
  hook: { firstCutAt: Range; cutsInFirst3s: Range; firstWordAt: Range | null }
  picture: { brightness: Range; key: string; contrast: Range; saturation: Range; colourfulShare: Range; mainHues: string[]; palette: string[]; letterbox: Range; motion: Range }
  composition: { faceShare: Range; shotSizes: Record<string, number> }
  sound: { tempo: Range; loudness: Range; onsetsPerSecond: Range; silentShare: Range; energyCurve: number[] } | null
  voice: { wordsPerMinute: Range; speechShare: Range } | null
  text: null
  notes: string[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function range(values: number[]): Range {
  const v = [...values].sort((a, b) => a - b)
  if (!v.length) return { median: 0, min: 0, max: 0 }
  const mid = v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2
  return { median: r2(mid), min: r2(v[0]!), max: r2(v[v.length - 1]!) }
}

/** Cuts per tenth of the video, scaled so the busiest tenth is 1: how the pace moves through the piece. */
export function paceCurve(cuts: number[], seconds: number): number[] {
  const bins = Array.from({ length: 10 }, () => 0)
  for (const c of cuts) bins[Math.min(9, Math.floor((c / Math.max(seconds, 0.01)) * 10))]!++
  const top = Math.max(1, ...bins)
  return bins.map((b) => r2(b / top))
}

const mean = (rows: number[][]) => rows[0]!.map((_, i) => r2(rows.reduce((s, r) => s + r[i]!, 0) / rows.length))
const most = <T,>(xs: T[]) => [...new Map(xs.map((x) => [x, xs.filter((y) => y === x).length])).entries()].sort((a, b) => b[1] - a[1])[0]![0]

export function grammarOf(field: string, refs: Reference[]): Grammar {
  const seconds = refs.map((r) => Math.min(r.analysis.durationSeconds, 180))
  const sounds = refs.map((r) => r.measure.sound).filter((s): s is NonNullable<Measure["sound"]> => !!s)
  const voices = refs.map((r) => r.measure.voice).filter((v): v is NonNullable<Measure["voice"]> => !!v && v.words > 10)
  const pics = refs.map((r) => r.measure.picture)
  const hues = pics.flatMap((p) => p.mainHues)
  const palette = pics
    .flatMap((p) => p.palette)
    .sort((a, b) => b.share - a.share)
    .map((p) => p.hex)
    .filter((h, i, all) => all.indexOf(h) === i)
    .slice(0, 8)
  const shotSizes = Object.fromEntries((["wide", "medium", "close", "extremeClose"] as const).map((k) => [k, r2(pics.reduce((s, p) => s + p.shotSizes[k] * p.faceShare, 0) / Math.max(0.01, pics.reduce((s, p) => s + p.faceShare, 0)))]))
  const notes: string[] = []
  const beat = sounds.map((s) => s.cutsOnBeat).filter((b): b is number => b !== null)
  if (beat.length && range(beat).median >= 0.5) notes.push("cuts land on the beat")
  if (range(pics.map((p) => p.letterbox)).median > 0.05) notes.push("letterboxed")
  if (range(pics.map((p) => p.colourfulShare)).median < 0.08) notes.push("nearly monochrome")
  if (new Set(hues).size === 1) notes.push(`one accent colour: ${hues[0]}`)
  if (!voices.length) notes.push("no narration: music and picture carry it")
  return {
    field,
    references: refs.map((r) => relative(repoRoot, r.file).replace(/\\/g, "/")),
    studied: new Date().toISOString().slice(0, 10),
    aspect: most(refs.map((r) => r.analysis.aspect)),
    pace: {
      seconds: range(seconds),
      averageShotSeconds: range(refs.map((r) => r.analysis.averageShotSeconds)),
      cutsPerMinute: range(refs.map((r) => r.analysis.cutsPerSecond * 60)),
      curve: mean(refs.map((r, i) => paceCurve(r.analysis.cuts, seconds[i]!))),
      cutsOnBeat: beat.length ? range(beat) : null,
    },
    hook: {
      firstCutAt: range(refs.map((r) => r.analysis.cuts[0] ?? r.analysis.durationSeconds)),
      cutsInFirst3s: range(refs.map((r) => r.analysis.cuts.filter((c) => c < 3).length)),
      firstWordAt: voices.length ? range(voices.map((v) => v.firstWordAt ?? 0)) : null,
    },
    picture: {
      brightness: range(pics.map((p) => p.brightness)),
      key: most(pics.map((p) => p.key)),
      contrast: range(pics.map((p) => p.contrast)),
      saturation: range(pics.map((p) => p.saturation)),
      colourfulShare: range(pics.map((p) => p.colourfulShare)),
      mainHues: [...new Set(hues)].sort((a, b) => hues.filter((h) => h === b).length - hues.filter((h) => h === a).length),
      palette,
      letterbox: range(pics.map((p) => p.letterbox)),
      motion: range(pics.map((p) => p.motion)),
    },
    composition: { faceShare: range(pics.map((p) => p.faceShare)), shotSizes },
    sound: sounds.length
      ? {
          tempo: range(sounds.map((s) => s.tempo)),
          loudness: range(sounds.map((s) => s.loudness).filter((l): l is number => l !== null)),
          onsetsPerSecond: range(sounds.map((s) => s.onsetsPerSecond)),
          silentShare: range(sounds.map((s) => s.silentShare)),
          energyCurve: mean(sounds.map((s) => s.energyCurve)),
        }
      : null,
    voice: voices.length ? { wordsPerMinute: range(voices.map((v) => v.wordsPerMinute)), speechShare: range(voices.map((v) => v.speechShare)) } : null,
    text: null,
    notes,
  }
}

async function measure(file: string, dir: string, voice: boolean, fresh = false): Promise<Reference> {
  const cached = join(dir, "measure.json")
  const analysis = !fresh && existsSync(join(dir, "analysis.json")) ? (JSON.parse(readFileSync(join(dir, "analysis.json"), "utf8")) as Analysis) : await analyse(file, dir)
  if (fresh || !existsSync(cached)) {
    say(`measuring ${basename(file)}${voice ? " (with Whisper, this takes a minute)" : ""}`)
    writeFileSync(join(dir, "cuts.json"), JSON.stringify(analysis.cuts))
    await mustRun("python", ["-X", "utf8", `"${join(repoRoot, "src", "study", "measure.py")}"`, `"${file}"`, `"${cached}"`, `"${join(dir, "cuts.json")}"`, String(Math.min(analysis.durationSeconds, 180)), ...(voice ? [] : ["--no-voice"])], { quiet: true })
  }
  return { file, analysis, measure: JSON.parse(readFileSync(cached, "utf8")) as Measure }
}

const show = (r: Range, unit = "") => `${r.median}${unit} <small>(${r.min} to ${r.max})</small>`

function board(g: Grammar, refs: Reference[], dir: string): string {
  const row = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`
  const bars = (xs: number[]) => `<span class="bars">${xs.map((x) => `<i style="height:${Math.round(x * 100)}%"></i>`).join("")}</span>`
  const table = [
    row("Aspect", g.aspect),
    row("Length", show(g.pace.seconds, " s")),
    row("Average shot", show(g.pace.averageShotSeconds, " s")),
    row("Cuts a minute", show(g.pace.cutsPerMinute)),
    row("Pace through the piece", bars(g.pace.curve)),
    row("Cuts on the beat", g.pace.cutsOnBeat ? show(g.pace.cutsOnBeat) : "no music"),
    row("First cut", show(g.hook.firstCutAt, " s")),
    row("Cuts in the first 3 s", show(g.hook.cutsInFirst3s)),
    row("First word", g.hook.firstWordAt ? show(g.hook.firstWordAt, " s") : "no narration"),
    row("Brightness / key", `${show(g.picture.brightness)} ${g.picture.key}`),
    row("Contrast", show(g.picture.contrast)),
    row("Saturation", show(g.picture.saturation)),
    row("Colourful pixels", show(g.picture.colourfulShare)),
    row("Main hues", g.picture.mainHues.join(", ") || "none"),
    row("Palette", g.picture.palette.map((h) => `<b class="sw" style="background:${h}" title="${h}"></b>`).join("")),
    row("Letterbox", show(g.picture.letterbox)),
    row("Motion", show(g.picture.motion)),
    row("Frames with a face", show(g.composition.faceShare)),
    row("Shot sizes (of face frames)", Object.entries(g.composition.shotSizes).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(", ")),
    row("Tempo", g.sound ? show(g.sound.tempo, " BPM") : "silent"),
    row("Loudness", g.sound ? show(g.sound.loudness, " LUFS") : "silent"),
    row("Energy through the piece", g.sound ? bars(g.sound.energyCurve) : ""),
    row("Voice", g.voice ? `${show(g.voice.wordsPerMinute, " wpm")}, speech ${show(g.voice.speechShare)}` : "none"),
    row("On-screen text", "not measured: install tesseract to add it"),
    row("Notes", g.notes.join("; ") || ""),
  ].join("")
  const cards = refs
    .map((r) => `<figure><img src="${relative(dir, r.analysis.sheet).replace(/\\/g, "/")}"><figcaption>${basename(r.file)}: ${r.analysis.durationSeconds} s, ${r.analysis.cuts.length} cuts, ${r.measure.sound?.tempo ?? "-"} BPM, ${r.measure.voice?.wordsPerMinute ?? "-"} wpm</figcaption></figure>`)
    .join("")
  return `<!doctype html><meta charset="utf-8"><title>${g.field}: field grammar</title><style>body{background:#111;color:#ddd;font:15px/1.5 Inter,system-ui,sans-serif;margin:32px;max-width:1400px}h1{font-weight:600}table{border-collapse:collapse;margin:16px 0 32px}th{text-align:left;font-weight:500;color:#999;padding:6px 18px 6px 0;vertical-align:top}td{padding:6px 0}small{color:#777}.sw{display:inline-block;width:28px;height:28px;margin-right:4px;border-radius:4px;border:1px solid #333}.bars{display:inline-flex;gap:3px;align-items:flex-end;height:36px}.bars i{display:block;width:14px;background:#7aa2ff;min-height:2px}figure{margin:0 0 28px}figure img{max-width:100%;border:1px solid #222}figcaption{color:#999;margin-top:6px}</style><h1>${g.field}</h1><p>${g.references.length} references, studied ${g.studied}. Say yes, or tell me what's wrong, before a channel uses it.</p><table>${table}</table>${cards}`
}

export async function study(field: string, videos: string[], opts: { voice?: boolean } = {}): Promise<{ grammar: string; board: string }> {
  if (videos.length === 0) throw new Error("study needs at least one video")
  const name = slug(field)
  const dir = join(workDir, "study", name)
  const refs: Reference[] = []
  for (const v of videos) {
    const file = resolve(v)
    if (!existsSync(file)) throw new Error(`no such video: ${file}`)
    const sub = join(dir, slug(basename(file, extname(file))))
    mkdirSync(sub, { recursive: true })
    refs.push(await measure(file, sub, opts.voice !== false))
  }
  const g = grammarOf(name, refs)
  const fieldDir = join(repoRoot, "fields", name)
  mkdirSync(fieldDir, { recursive: true })
  const grammar = join(fieldDir, "grammar.json")
  writeFileSync(grammar, JSON.stringify(g, null, 1))
  const page = join(dir, "board.html")
  writeFileSync(page, board(g, refs, dir))
  return { grammar, board: page }
}

/** Measures a finished render (no Whisper) for the channel's review and history. */
export async function measureRender(video: string): Promise<{ analysis: Analysis; measure: Measure; summary: { seconds: number; cutsPerMinute: number; brightness: number; saturation: number; loudness: number | null; firstCutAt: number | null } }> {
  const dir = join(workDir, "study", "renders", slug(basename(video, extname(video))))
  mkdirSync(dir, { recursive: true })
  const { analysis, measure: m } = await measure(video, dir, false, true)
  const seconds = Math.min(analysis.durationSeconds, 180)
  return { analysis, measure: m, summary: { seconds: analysis.durationSeconds, cutsPerMinute: (analysis.cuts.length / seconds) * 60, brightness: m.picture.brightness, saturation: m.picture.saturation, loudness: m.sound?.loudness ?? null, firstCutAt: analysis.cuts[0] ?? null } }
}