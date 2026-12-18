// The launch-trailer engine: a film.json whose style says "engine": "trailer" is rendered frame by frame in Python
// (src/trailer/render.py with the still-makers in look.py), not through HyperFrames. Shots sit on the music's beat
// grid; see render.py for the spec.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import type { Fingerprint } from "../channel"
import { repoRoot, stylesDir, workDir } from "../shared/paths"
import { tools } from "../setup/tools"

export type TrailerShot = { at: number | string | [number, number, number]; kind: string; src?: string; text?: string; logos?: string[]; a?: TrailerShot; b?: TrailerShot; [key: string]: unknown }
export type Trailer = {
  title: string
  style: string
  channel?: string
  story?: string
  music: { file: string; beats?: string; gain?: number; drop?: number }
  shots: TrailerShot[]
  lookName?: string
  look?: Record<string, unknown>
  lines?: { src: string }[]
  fx?: { src: string }[]
  [key: string]: unknown
}

/** The engine a style names in its style.json ("trailer"), or "hyperframes" when it names none. */
export function engineOf(filmFile: string): string {
  const film = JSON.parse(readFileSync(filmFile, "utf8")) as { style: string }
  const styleFile = join(stylesDir, film.style, "style.json")
  if (!existsSync(styleFile)) return "hyperframes"
  return (JSON.parse(readFileSync(styleFile, "utf8")) as { engine?: string }).engine ?? "hyperframes"
}

export function readTrailer(filmFile: string): Trailer {
  return JSON.parse(readFileSync(filmFile, "utf8")) as Trailer
}

/** Resolves a path in the film the way render.py does: the film's folder first, then the repo root. */
function locate(filmFile: string, path: string): string {
  if (isAbsolute(path)) return path
  const near = resolve(dirname(filmFile), path)
  return existsSync(near) ? near : join(repoRoot, path)
}

function sources(shot: TrailerShot): string[] {
  return [...(shot.src ? [shot.src] : []), ...(shot.logos ?? []), ...(shot.a ? sources(shot.a) : []), ...(shot.b ? sources(shot.b) : [])]
}

/** What a trailer is made of, for the channel's history: the track, every picture and clip, and the first shot. */
export function trailerFingerprint(filmFile: string): Fingerprint {
  const t = readTrailer(filmFile)
  const assets = [...t.shots.flatMap(sources), ...(t.lines ?? []).map((l) => l.src)].map((p) => locate(filmFile, p))
  const first = t.shots.find((s) => s.at === 0) ?? t.shots[0]
  const opening = first ? `${first.kind}${first.src ? `:${locate(filmFile, first.src)}` : first.text ? `:${first.text}` : ""}` : "none"
  return { film: t.title, date: new Date().toISOString().slice(0, 10), music: [locate(filmFile, t.music.file)], assets: [...new Set(assets)], opening, palette: [], cutsPerMinute: null, look: typeof t.lookName === "string" ? t.lookName : undefined }
}

/** Renders the trailer. Draft (15 fps, fast encode) goes to work/trailer, anything else to out/<name>.mp4. */
export async function renderTrailer(filmFile: string, name?: string, quality = "looks"): Promise<string> {
  const draft = quality === "draft"
  const n = name ?? basename(dirname(resolve(filmFile)))
  const dir = draft ? join(workDir, "trailer") : join(repoRoot, "out")
  mkdirSync(dir, { recursive: true })
  const out = join(dir, draft ? `${n}-draft.mp4` : `${n}.mp4`)
  const python = existsSync(tools.python) ? tools.python : "python"
  const args = [python, "-X", "utf8", join(repoRoot, "src", "trailer", "render.py"), resolve(filmFile), out, ...(draft ? ["draft"] : [])]
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "inherit", env: process.env })
  const text = await new Response(child.stdout).text()
  if ((await child.exited) !== 0) throw new Error(`the trailer render failed: ${text.trim().split("\n").pop() ?? ""}`)
  return out
}

export type LookFile = { name: string; about: string; reference: string; look: Record<string, unknown> }
export const looksDir = join(stylesDir, "launchTrailer", "looks")

/** The trailer looks, each measured off a reference video. */
export function looks(): LookFile[] {
  return readdirSync(looksDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(looksDir, f), "utf8")) as LookFile)
}

export function readLook(name: string): LookFile {
  const found = looks().find((l) => l.name === name)
  if (!found) throw new Error(`no look called "${name}": ${looks().map((l) => l.name).join(", ")}`)
  return found
}

const recentFile = join(workDir, "trailer", "recentLooks.json")

/** The look used least recently (on this channel if it has history, else on this machine), so two films made
 * without a choice don't come out the same. */
export function freshLook(history: { look?: string }[] = [], used: string[] = existsSync(recentFile) ? (JSON.parse(readFileSync(recentFile, "utf8")) as string[]) : []): string {
  const names = looks().map((l) => l.name)
  const recent = [...history.map((h) => h.look).filter((l): l is string => Boolean(l)), ...used]
  const age = (n: string) => {
    const i = recent.lastIndexOf(n)
    return i < 0 ? -1 : i
  }
  return [...names].sort((a, b) => age(a) - age(b))[0]!
}

export function noteLook(name: string): void {
  mkdirSync(dirname(recentFile), { recursive: true })
  const recent = existsSync(recentFile) ? (JSON.parse(readFileSync(recentFile, "utf8")) as string[]) : []
  writeFileSync(recentFile, JSON.stringify([...recent, name].slice(-20)))
}

/** Style frames: the same few shots of a film in each look, as one board, in seconds. */
export async function styleFrames(filmFile: string, names?: string[], name?: string): Promise<string> {
  const chosen = (names?.length ? names : looks().map((l) => l.name)).map(readLook)
  const n = name ?? basename(dirname(resolve(filmFile)))
  const dir = join(workDir, "trailer")
  mkdirSync(dir, { recursive: true })
  const lookList = join(dir, `${n}-looks.json`)
  writeFileSync(lookList, JSON.stringify(chosen.map((l) => ({ name: l.name, look: l.look }))))
  const out = join(dir, `${n}-frames.png`)
  const python = existsSync(tools.python) ? tools.python : "python"
  const child = Bun.spawn([python, "-X", "utf8", join(repoRoot, "src", "trailer", "render.py"), resolve(filmFile), out, "frames", lookList], { stdout: "pipe", stderr: "inherit", env: process.env })
  const text = await new Response(child.stdout).text()
  if ((await child.exited) !== 0) throw new Error(`style frames failed: ${text.trim().split("\n").pop() ?? ""}`)
  return out
}
