// The footage bank: the owner's own clips, logged once and searched many times. `ingest` transcribes each clip with
// local Whisper (word timings), logs its shots (faces, shot size, sharpness, motion), finds fillers and retakes and keeps
// the ranges worth using. `search` finds clips and moments by what was said or what the shot is; `rough` cuts a clean
// talking-head pass (retakes and "um"s out, punch-ins alternating) to edit from. Media stays where it is; logs go to
// work/bank/<bank>/.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { basename, extname, join, resolve } from "node:path"
import { analyse } from "../remix"
import { ffmpeg } from "../score"
import { repoRoot, slug, workDir } from "../shared/paths"
import { mustRun, say } from "../shared/run"

export type Word = { w: string; from: number; to: number; p: number }
export type Segment = { from: number; to: number; text: string; words: Word[] }
export type Shot = { from: number; to: number; faceShare: number; size: "wide" | "medium" | "close" | "extremeClose" | "noFace"; faceAt: [number, number] | null; sharpness: number; motion: number; brightness: number }
export type ClipLog = {
  file: string
  id: string
  stamp: string
  seconds: number
  width: number
  height: number
  shots: Shot[]
  sound: { loudness: number | null; truePeak: number | null; clipping: boolean } | null
  segments: Segment[]
  fillers: { w: string; at: number }[]
  retakes: number[]
  keep: [number, number][]
  tags: string[]
}

const videoTypes = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".mts"])
const bankDir = (bank: string) => join(workDir, "bank", slug(bank))

function files(paths: string[]): string[] {
  return paths.flatMap((p) => {
    const full = resolve(p)
    if (!existsSync(full)) throw new Error(`no such file or folder: ${full}`)
    if (statSync(full).isDirectory()) return files(readdirSync(full).map((f) => join(full, f)))
    return videoTypes.has(extname(full).toLowerCase()) ? [full] : []
  })
}

/** Tags a clip from its log, so search can find "close-up of a face" or "b-roll" without anyone typing them. */
export function tagsOf(log: Omit<ClipLog, "tags">): string[] {
  const tags = new Set<string>()
  const talking = log.segments.reduce((s, x) => s + (x.to - x.from), 0) / Math.max(1, log.seconds)
  const faces = log.shots.reduce((s, x) => s + x.faceShare * (x.to - x.from), 0) / Math.max(1, log.seconds)
  if (talking > 0.4 && faces > 0.4) tags.add("talkingHead")
  if (talking < 0.15) tags.add("bRoll")
  if (faces < 0.1) tags.add("noPeople")
  for (const s of log.shots) if (s.size !== "noFace") tags.add(s.size)
  if (log.height > log.width) tags.add("vertical")
  else tags.add("horizontal")
  if (log.shots.some((s) => s.motion > 12)) tags.add("moving")
  if (log.shots.every((s) => s.motion < 3)) tags.add("locked")
  if (log.shots.some((s) => s.sharpness < 40)) tags.add("soft")
  if (log.sound?.clipping) tags.add("clippedAudio")
  if (log.retakes.length) tags.add("hasRetakes")
  return [...tags]
}

export async function ingest(bank: string, paths: string[]): Promise<{ bank: string; logged: string[]; skipped: string[]; failed: string[] }> {
  const dir = bankDir(bank)
  mkdirSync(dir, { recursive: true })
  const logged: string[] = []
  const skipped: string[] = []
  const failed: string[] = []
  for (const file of files(paths)) {
    try {
    const st = statSync(file)
    const stamp = `${st.size}-${Math.trunc(st.mtimeMs)}`
    const id = slug(basename(file, extname(file)))
    const out = join(dir, `${id}.json`)
    if (existsSync(out) && (JSON.parse(readFileSync(out, "utf8")) as ClipLog).stamp === stamp) {
      skipped.push(file)
      continue
    }
    say(`logging ${basename(file)} (Whisper and shots, about a minute per 3 minutes of footage)`)
    const work = join(dir, ".work", id)
    mkdirSync(work, { recursive: true })
    const { cuts } = await analyse(file, work, Infinity)
    writeFileSync(join(work, "cuts.json"), JSON.stringify(cuts))
    const raw = join(work, "log.json")
    await mustRun("python", ["-X", "utf8", `"${join(repoRoot, "src", "bank", "log.py")}"`, `"${file}"`, `"${raw}"`, `"${join(work, "cuts.json")}"`], { quiet: true })
    const body = JSON.parse(readFileSync(raw, "utf8")) as Omit<ClipLog, "file" | "id" | "stamp" | "tags">
    const log = { file, id, stamp, ...body }
    writeFileSync(out, JSON.stringify({ ...log, tags: tagsOf(log) }, null, 1))
    logged.push(file)
    } catch (e) {
      failed.push(`${basename(file)}: ${(e as Error).message.split("\n")[0]!.slice(0, 200)}`)
    }
  }
  return { bank: dir, logged, skipped, failed }
}

export function readBank(bank: string): ClipLog[] {
  const dir = bankDir(bank)
  if (!existsSync(dir)) throw new Error(`no bank "${bank}"; run log-craft ingest ${bank} <folder> first`)
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as ClipLog)
}

export type Hit = { clip: string; file: string; from: number; to: number; text: string; score: number; why: string }

const words = (t: string): string[] => t.toLowerCase().match(/[a-z0-9']+/g) ?? []

/** Finds moments by what was said (every query word scores, whole phrases score more) and clips by their tags. */
export function search(clips: ClipLog[], query: string, limit = 12): Hit[] {
  const q = words(query)
  const phrase = q.join(" ")
  const hits: Hit[] = []
  for (const c of clips) {
    const tagHit = c.tags.filter((t) => q.some((w) => t.toLowerCase().includes(w)))
    if (tagHit.length) hits.push({ clip: c.id, file: c.file, from: 0, to: c.seconds, text: `[${c.tags.join(", ")}]`, score: tagHit.length * 2, why: `tags ${tagHit.join(", ")}` })
    c.segments.forEach((s, i) => {
      if (c.retakes.includes(i)) return
      const said = words(s.text)
      const found = q.filter((w) => said.includes(w))
      if (!found.length) return
      const score = found.length / q.length + (said.join(" ").includes(phrase) && q.length > 1 ? 1 : 0)
      hits.push({ clip: c.id, file: c.file, from: s.from, to: s.to, text: s.text, score, why: `said ${found.join(", ")}` })
    })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit)
}

/** A clean first pass of a talking-head clip: the kept ranges in order, every other one punched in, as one MP4. */
export async function rough(bank: string, clipId: string, opts: { punch?: number; out?: string } = {}): Promise<{ video: string; kept: number; cutSeconds: number }> {
  const c = readBank(bank).find((x) => x.id === clipId)
  if (!c) throw new Error(`no clip "${clipId}" in bank "${bank}"`)
  if (!c.keep.length) throw new Error(`${clipId} has no speech to keep`)
  const punch = opts.punch ?? 1.15
  const W = c.width - (c.width % 2)
  const H = c.height - (c.height % 2)
  const graph: string[] = []
  c.keep.forEach(([a, b], i) => {
    const mid = (a + b) / 2
    const shot = c.shots.find((s) => s.from <= mid && mid < s.to)
    const face = shot?.faceAt && (shot.size === "medium" || shot.size === "close") ? shot.faceAt : null
    const zoom = i % 2 && face ? punch : 1
    const cw = Math.round(W / zoom / 2) * 2
    const ch = Math.round(H / zoom / 2) * 2
    const x = Math.round(Math.min(W - cw, Math.max(0, (face?.[0] ?? 0.5) * W - cw / 2)))
    const y = Math.round(Math.min(H - ch, Math.max(0, (face?.[1] ?? 0.4) * H - ch / 2)))
    graph.push(`[0:v]trim=${a}:${b},setpts=PTS-STARTPTS,crop=${cw}:${ch}:${x}:${y},scale=${W}:${H},setsar=1[v${i}]`)
    graph.push(`[0:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, b - a - 0.03).toFixed(3)}:d=0.03[a${i}]`)
  })
  graph.push(`${c.keep.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${c.keep.length}:v=1:a=1[v][a]`)
  const out = opts.out ?? join(repoRoot, "out", `${clipId}-rough.mp4`)
  const script = join(bankDir(bank), ".work", clipId, "rough.filter.txt")
  mkdirSync(join(bankDir(bank), ".work", clipId), { recursive: true })
  writeFileSync(script, graph.join(";\n"))
  await ffmpeg(["-v", "error", "-y", "-i", c.file, "-filter_complex_script", script, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
  const cutSeconds = c.keep.reduce((s, [a, b]) => s + b - a, 0)
  return { video: out, kept: c.keep.length, cutSeconds: Math.round(cutSeconds * 10) / 10 }
}
