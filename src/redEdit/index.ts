// Declarative `redEdit` style engine: turns a JSON film spec into a HyperFrames + EffectCraft red-chiaroscuro edit
// using the existing redPanels, redOverlay, clip, faces, lockup and hybrid (redFinish) primitives.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import type { Canvas, Scene } from "../build/types"
import type { Clip } from "../engines/types"
import { conform, finish, redFinish, type Finish } from "../hybrid"
import { check, render, sheet } from "../render"
import { repoRoot, workDir } from "../shared/paths"
import { say } from "../shared/run"
import { clipScene } from "../shots/clip"
import { matteFace, prepareFace, sculptFace } from "../shots/faces"
import { lockup } from "../shots/lockup"
import { clipWithCardScene, smallTextScene, type Headline } from "../shots/redOverlay"
import { announceLook, panelShot, type Framing, type Panel, type PanelShot, type Person } from "../shots/redPanels"

export type RedFormat = "wide" | "tall" | "feed"

export const redFormats: Record<RedFormat, Canvas> = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
  feed: { width: 1080, height: 1350 },
}

export type RedPersonSpec = { src: string; mode?: "bust" | "full" | "still" }
export type RedLogoSpec = { svg: string; name: string }

export type RedPanelItem = {
  who: string
  framing?: Framing
  at?: [number, number]
  rect?: [number, number, number, number]
  push?: number
  zoom?: number
  fit?: number
  from?: number
  to?: number
  mirror?: boolean
}

export type RedShotSpec =
  | {
      kind: "panel"
      seconds: number
      wipe?: "left" | "right"
      flashFrames?: number
      panels: RedPanelItem[]
      logo?: { id: string; at?: [number, number]; height?: number; from?: number }
      headline?: { card: Headline; at?: [number, number]; from?: number }
    }
  | { kind: "text"; seconds: number; text: string; ground?: string; ink?: string }
  | { kind: "clip"; seconds: number; src: string; headline?: { card: Headline; at?: [number, number]; from?: number } }

export type RedEditFilm = {
  title: string
  style: "redEdit"
  channel?: string
  story?: string
  format?: RedFormat
  fps?: number
  audio?: { file: string; from?: number; volume?: number }
  finish?: Partial<Finish>
  people?: Record<string, RedPersonSpec>
  logos?: Record<string, RedLogoSpec>
  shots: RedShotSpec[]
}

export function readRedEdit(file: string): RedEditFilm {
  const abs = resolve(file)
  if (!existsSync(abs)) throw new Error(`redEdit film not found: ${abs}`)
  const data = JSON.parse(readFileSync(abs, "utf8")) as RedEditFilm
  if (data.style !== "redEdit") throw new Error(`expected style "redEdit", got "${data.style}"`)
  if (!Array.isArray(data.shots) || !data.shots.length) throw new Error(`redEdit film has no shots: ${abs}`)
  for (const [i, s] of data.shots.entries()) {
    if (!["panel", "text", "clip"].includes(s.kind)) throw new Error(`shot ${i}: unknown redEdit kind "${(s as { kind: string }).kind}"`)
    if (typeof s.seconds !== "number" || s.seconds <= 0) throw new Error(`shot ${i}: seconds must be > 0`)
  }
  return data
}

const resolveFrom = (baseDir: string, p: string) => (existsSync(resolve(baseDir, p)) ? resolve(baseDir, p) : resolve(repoRoot, p))

export async function renderRedEdit(
  filmPath: string,
  options: { name?: string; quality?: "draft" | "looks" | "delivery"; format?: RedFormat; buildOnly?: boolean } = {},
): Promise<{ project: string; seconds: number; video?: string; sheet?: string }> {
  const abs = resolve(filmPath)
  const baseDir = dirname(abs)
  const film = readRedEdit(abs)
  const fmt: RedFormat = options.format ?? film.format ?? "wide"
  if (!(fmt in redFormats)) throw new Error(`redEdit format must be wide, tall or feed, got ${fmt}`)
  const c = redFormats[fmt]
  const tall = c.height > c.width
  const fps = film.fps ?? 30
  const stem = options.name ?? basename(baseDir)
  const projectName = fmt === "wide" ? `${stem}-redEdit` : `${stem}-redEdit-${fmt}`
  const project = join(workDir, "projects", projectName)
  const assets = join(project, "assets")
  const prep = join(workDir, "redEdit", stem)
  mkdirSync(assets, { recursive: true })
  mkdirSync(prep, { recursive: true })

  const people: Record<string, Person> = {}
  for (const [who, spec] of Object.entries(film.people ?? {})) {
    const file = resolveFrom(baseDir, spec.src)
    const face = await prepareFace(file, prep)
    if (spec.mode === "still") {
      people[who] = await matteFace(face, file, prep)
    } else {
      people[who] = { ...(await sculptFace(face, file, prep, 2, spec.mode === "full" ? 0 : 8, spec.mode ?? "bust")), lit: true }
    }
  }

  const logos: Record<string, { file: string; size: [number, number] }> = {}
  for (const [id, spec] of Object.entries(film.logos ?? {})) {
    const outPng = join(prep, `${id}Lockup.png`)
    const size = await lockup(resolveFrom(baseDir, spec.svg), spec.name, outPng)
    logos[id] = { file: outPng, size }
  }

  const across = (x: number) => (tall ? 0.5 + (x - 0.5) * 0.35 : x)
  const scenes: Scene[] = []

  for (const [i, s] of film.shots.entries()) {
    const id = `r${String(i + 1).padStart(2, "0")}`
    if (s.kind === "text") {
      scenes.push(smallTextScene(id, s.seconds, s.text, s.ground ?? announceLook.ground, s.ink ?? "#140002", c))
    } else if (s.kind === "clip") {
      const srcFile = resolveFrom(baseDir, s.src)
      const rel = `assets/${id}-${basename(srcFile)}`
      copyFileSync(srcFile, join(project, rel))
      const clip: Clip = { file: srcFile, seconds: s.seconds, width: c.width, height: c.height, fps, engine: "clip" }
      if (s.headline) {
        scenes.push(clipWithCardScene(id, clip, rel, s.headline.card, s.headline.at ?? (tall ? [0.15, 0.12] : [0.06, 0.12]), s.headline.from ?? 0.2, c))
      } else {
        scenes.push(clipScene(id, clip, rel, c))
      }
    } else if (s.kind === "panel") {
      const panels: Panel[] = s.panels.map((p) => {
        const face = people[p.who]
        if (!face) throw new Error(`shot ${i}: unknown person "${p.who}" (define it in "people")`)
        return {
          face,
          framing: p.framing ?? "bust",
          at: p.at ? [across(p.at[0]), p.at[1]] : [0.5, 0.5],
          rect: p.rect,
          push: p.push,
          zoom: p.zoom,
          fit: p.fit,
          from: p.from,
          to: p.to,
          mirror: p.mirror,
        }
      })
      const lg = s.logo ? logos[s.logo.id] : undefined
      if (s.logo && !lg) throw new Error(`shot ${i}: unknown logo "${s.logo.id}" (define it in "logos")`)
      const shot: PanelShot = {
        seconds: s.seconds,
        panels,
        wipe: s.wipe,
        flashFrames: s.flashFrames,
        logo: lg
          ? {
              file: lg.file,
              size: lg.size,
              at: tall ? [0.5, 0.1] : (s.logo?.at ?? [0.5, 0.14]),
              height: (s.logo?.height ?? 0.08) * (tall ? 0.6 : 1),
              from: s.logo?.from,
            }
          : undefined,
      }
      const clip = await panelShot(id, shot, prep, c, announceLook)
      const rel = `assets/${id}-clip.mp4`
      copyFileSync(clip.file, join(project, rel))
      if (s.headline) {
        scenes.push(clipWithCardScene(id, clip, rel, s.headline.card, s.headline.at ?? (tall ? [0.15, 0.12] : [0.06, 0.12]), s.headline.from ?? 0.2, c))
      } else {
        scenes.push(clipScene(id, clip, rel, c))
      }
    }
  }

  const sound = film.audio ? { file: resolveFrom(baseDir, film.audio.file), from: film.audio.from, volume: film.audio.volume } : undefined
  const seconds = conform(project, scenes, c, sound)
  say(`redEdit: conformed ${scenes.length} shots (${fmt}, ${seconds.toFixed(2)} s)`)

  if (options.buildOnly) return { project, seconds }

  const ok = await check(project)
  if (!ok) say("redEdit: hyperframes check reported issues; continuing to render")
  const quality = options.quality ?? "looks"
  const rawVideo = await render(project, quality)
  const out = join(repoRoot, "out", `${projectName}-${quality}.mp4`)
  const video = await finish(rawVideo, seconds, fps, c, { ...redFinish, ...(film.finish ?? {}) }, out)
  const contact = await sheet(video)
  return { project, seconds, video, sheet: contact }
}
