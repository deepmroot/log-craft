import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { ffmpeg, makeScore, type Score, type ScorePlan } from "../score"
import { hyperframesVersion, repoRoot, slug, stylesDir, workDir } from "../shared/paths"
import { say } from "../shared/run"
import { speak, type VoiceSettings } from "../voice"
import { filmPage } from "./page"
import { clock } from "./time"
import { resolveLook, type Look, type LookPatch } from "../look"
import { readChannel, type Fingerprint } from "../channel"
import type { Film } from "./types"

const fromRoot = (path: string) => (isAbsolute(path) ? path : join(repoRoot, path))

export function readFilm(file: string): { film: Film; plan: ScorePlan; look: Look } {
  const film = JSON.parse(readFileSync(file, "utf8")) as Film
  const plan = JSON.parse(readFileSync(resolve(dirname(file), film.score), "utf8")) as ScorePlan
  for (const s of Object.values(plan.sources)) s.file = fromRoot(s.file)
  if (plan.narration.file) plan.narration.file = fromRoot(plan.narration.file)
  if (plan.coldOpen) plan.coldOpen.file = fromRoot(plan.coldOpen.file)
  film.assetsDir = fromRoot(film.assetsDir)
  const style = JSON.parse(readFileSync(join(stylesDir, film.style, "style.json"), "utf8")) as { look?: LookPatch }
  const ids = film.shots.map((s) => s.id)
  const twice = ids.find((id, n) => ids.indexOf(id) !== n)
  if (twice) throw new Error(`two shots are called "${twice}"`)
  const channel = film.channel ? readChannel(film.channel) : undefined
  return { film, plan, look: resolveLook(style.look, channel?.signature.look, film.look) }
}

/** Trims a clip to its clean range and slows it to fill the shot. */
async function fit(src: string, out: string, seconds: number, [a, b]: [number, number]): Promise<void> {
  const length = b - a
  const factor = Math.max(1, seconds / length)
  let vf = `trim=${a}:${a + Math.min(length, seconds)},setpts=(PTS-STARTPTS)*${factor.toFixed(4)}`
  if (factor > 1.15) vf += ",minterpolate=fps=30:mi_mode=blend"
  await ffmpeg(["-v", "error", "-y", "-i", src, "-vf", `${vf},fps=30`, "-an", "-c:v", "libx264", "-crf", "17", "-g", "30", "-keyint_min", "30", "-pix_fmt", "yuv420p", out])
}

export async function buildFilm(file: string, name?: string): Promise<{ project: string; score: Score }> {
  const { film, plan, look } = readFilm(file)
  const project = join(workDir, "projects", name ?? slug(film.title))
  if (resolve(project, "assets") === resolve(film.assetsDir)) throw new Error("the film's project would overwrite its own source assets; pass another --name")
  const assets = join(project, "assets")
  mkdirSync(assets, { recursive: true })
  if (!plan.narration.segments) {
    if (!plan.narration.voice) throw new Error("the narration needs a recorded take (file and segments) or a voice to record one")
    const take = await speak(plan.narration.lines, film.assetsDir, plan.narration.voice, plan.narration.voiceSettings as VoiceSettings | undefined, "narration")
    plan.narration.file = take.file
    plan.narration.segments = take.segments
  }
  const score = await makeScore(plan, assets)
  const t = score.timeline
  const cuts: { src: string; out: string; seconds: number; range: [number, number] }[] = []
  const page = filmPage(film, clock(t), t.seconds, look, (id, src, seconds, range) => {
    const clean = range ?? film.assets[src]?.clean
    if (!clean) throw new Error(`${src} has no clean range; check the clip for scene changes and add "clean" to its asset`)
    const out = `cut_${id}.mp4`
    cuts.push({ src, out, seconds, range: clean })
    return out
  })
  for (const s of film.shots) {
    if (s.kind !== "photo" && s.kind !== "paper") continue
    const from = join(film.assetsDir, s.src)
    if (!existsSync(from)) throw new Error(`missing picture: ${from}`)
    copyFileSync(from, join(assets, s.src))
  }
  for (const c of cuts) {
    if (c.seconds / (c.range[1] - c.range[0]) > 2) say(`${c.out}: ${c.src} is slowed ${(c.seconds / (c.range[1] - c.range[0])).toFixed(1)}x to fill the shot`)
    await fit(join(film.assetsDir, c.src), join(assets, c.out), c.seconds, c.range)
  }
  writeFileSync(join(project, "index.html"), page)
  writeFileSync(join(project, "hyperframes.json"), JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }))
  writeFileSync(join(project, "timeline.json"), JSON.stringify({ seconds: t.seconds, finalAt: t.finalAt, place: t.place }, null, 1))
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: basename(project).toLowerCase(), private: true, scripts: { check: `npx --yes hyperframes@${hyperframesVersion} check`, render: `npx --yes hyperframes@${hyperframesVersion} render` } }, null, 2))
  say(`film ready: ${project} (${film.shots.length} shots, ${t.seconds} s)`)
  return { project, score }
}

/** What a film is made of, for the channel's history: its music, its footage and pictures, and how it opens. */
export function fingerprint(film: Film, plan: ScorePlan): Fingerprint {
  const assets = film.shots.flatMap((s) => ("src" in s ? [s.src] : []))
  const first = [...film.shots].sort((a, b) => (typeof a.from === "number" ? a.from : 0) - (typeof b.from === "number" ? b.from : 0))[0]
  const opening = first ? `${first.kind}${"src" in first ? `:${first.src}` : "text" in first ? `:${first.text}` : ""}` : "none"
  return { film: film.title, date: new Date().toISOString().slice(0, 10), music: Object.values(plan.sources).map((s) => s.file), assets: [...new Set(assets)], opening, palette: [], cutsPerMinute: null }
}