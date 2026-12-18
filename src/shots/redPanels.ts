// Red panel shots for the "announcement" trend (Matt's red bust intro, youngmajority's teaser): cut-out people,
// moving footage or stills, kept dark in their own colour with red light on their edges, on a red ground.
// They are framed as busts, faces or eye bands, alone or cut into strips, slices and blocks. Each panel can hold the
// frame for part of the shot, so faces swap on the beat and bands build up one at a time. A dark red block can wipe
// the shot away, and a black logo and an orange flash can sit on top. Rendered in EffectCraft.
import { join } from "node:path"
import type { Canvas } from "../build/types"
import { buildProject, renderClip } from "../engines/effectcraft"
import type { Clip, EngineStep } from "../engines/types"
import { fps, type Face } from "./redBust"

/** How the people sit in the red. */
export type PanelLook = {
  ground: string
  groundGlow: string
  flash: string
  wipe: string
  /** Levels on each person: a low output white keeps them in shadow, in their own colour. */
  gamma: number
  outWhite: number
  /** How much of their colour gives way to a red-lit monochrome (0 to 100), and that monochrome's light end. */
  desaturate: number
  tintWhite: [number, number, number, number]
  /** Red light caught on their edges (an inner glow). */
  rim: { color: [number, number, number, number]; size: number; opacity: number }
}

export const announceLook: PanelLook = {
  ground: "#e8001c",
  groundGlow: "#ff3b4e",
  flash: "#ff7a1a",
  wipe: "#9e0012",
  gamma: 0.72,
  outWhite: 0.42,
  desaturate: 55,
  tintWhite: [1, 0.55, 0.47, 1],
  // Off: EffectCraft's Inner Glow bleeds outside the cut-out as a dark halo (checked 2026-12-02).
  rim: { color: [1, 0.1, 0.16, 1], size: 38, opacity: 0 },
}

/**
 * A person: a still or a cut-out clip, and where their eyes are. For a clip, the eyes are where they sit on average.
 * `lit` marks a Blender render that is already lit and graded for the red: it skips the panel's own darkening.
 */
export type Person = Face & { clip?: boolean; lit?: boolean }

export type Framing = "full" | "bust" | "face" | "eyes"

/** The eyes' span as a share of the frame width for each framing. */
const eyeShare: Record<Framing, number> = { full: 0.032, bust: 0.07, face: 0.2, eyes: 0.4 }

/**
 * One person in a shot. Shares of the frame: `at` is where the eyes sit, `rect` the box they are cut to.
 * `from`/`to` (seconds in the shot) limit when they are on screen; `offset` is where a clip starts playing.
 * `fit` shows a full figure whole: it fills that share of the frame height and stands just above the bottom edge
 * (`at` then sets only where it stands across the frame). `bottom` moves its feet (0.97 of the frame height by
 * default); a figure whose photo is cut above the feet goes past 1, so the cut sits below the frame.
 */
export type Panel = { face: Person; framing: Framing; at?: [number, number]; rect?: [number, number, number, number]; push?: number; zoom?: number; from?: number; to?: number; offset?: number; mirror?: boolean; fit?: number; bottom?: number }

export type PanelShot = {
  seconds: number
  panels: Panel[]
  logo?: { file: string; size: [number, number]; at: [number, number]; height: number; from?: number }
  flashFrames?: number
  /** A dark red block sweeps across over the last few frames, from this side. */
  wipe?: "left" | "right"
}

/**
 * The length faces are sized against: the frame width for 16:9, and about the height for tall frames, so a bust
 * reads the same size on a phone as on a landscape screen.
 */
export const unit = (W: number, H: number) => Math.max(W, H * 0.9)

const defaultAt: Record<Framing, [number, number]> = { full: [0.5, 0.3], bust: [0.5, 0.36], face: [0.5, 0.44], eyes: [0.5, 0.5] }

export function panelSteps(shot: PanelShot, look: PanelLook, c: Canvas): EngineStep[] {
  const { width: W, height: H } = c
  const steps: EngineStep[] = []
  const add = (command: string, params: Record<string, unknown> = {}) => steps.push({ command, params })
  const end = shot.seconds
  const name = (file: string) => file.split(/[\\/]/).pop()!

  const files = [...new Set([...shot.panels.map((p) => p.face.cutout), ...(shot.logo ? [shot.logo.file] : [])])]
  add("file.import", { paths: files })
  add("comp.new", { name: "shot", width: W, height: H, duration: end, frameRate: fps, background: look.ground })
  add("layer.newSolid", { name: "ground", color: look.ground, width: W, height: H })
  // A soft lighter patch, top left, as on a lit backdrop.
  add("layer.newSolid", { name: "glow", color: look.groundGlow, width: Math.round(W * 0.9), height: Math.round(H * 0.9) })
  add("effect.apply", { effect: "Fast Box Blur", layers: ["glow"] })
  add("prop.set", { layer: "glow", path: "effects/#1/radius", value: 400 })
  add("prop.set", { layer: "glow", path: "transform/position", value: [W * 0.22, H * 0.1] })
  add("prop.set", { layer: "glow", path: "transform/opacity", value: 45 })

  shot.panels.forEach((p, k) => {
    const layer = `p${k + 1}`
    const at = p.at ?? defaultAt[p.framing]
    const fitScale = p.fit ? (p.fit * H) / p.face.height : 0
    const pos: [number, number] = p.fit ? [at[0] * W, H * ((p.bottom ?? 0.97) - p.fit) + p.face.eyes[1] * fitScale] : [at[0] * W, at[1] * H]
    const from = p.from ?? 0
    const to = Math.min(end, p.to ?? end)
    // A person who stands in the frame (no box) is never cut off above the bottom edge:
    // if the picture ends too soon, they are scaled up around their eyes until it reaches the bottom.
    const framed = ((eyeShare[p.framing] * unit(W, H) * (p.zoom ?? 1)) / p.face.eyeSpan) * 100
    const scale = p.fit ? fitScale * 100 : p.rect ? framed : Math.max(framed, ((H + 4 - pos[1]) / (p.face.height - p.face.eyes[1])) * 100)
    const sx = p.mirror ? -scale : scale
    const push = p.push ?? 1.05
    const span = from > 0 || to < end ? { in: Number(from.toFixed(4)), out: Number(to.toFixed(4)) } : {}
    add("layer.addItem", { item: name(p.face.cutout), anchor: p.face.eyes, position: pos, ...(p.face.clip ? { time: Number((from - (p.offset ?? 0)).toFixed(4)) } : {}), ...span })
    add("layer.rename", { name: layer })
    if (!p.face.lit) {
      add("effect.apply", { effect: "Levels", layers: [layer] })
      add("prop.set", { layer, path: "effects/#1/gamma", value: look.gamma })
      add("prop.set", { layer, path: "effects/#1/outWhite", value: look.outWhite })
      add("effect.apply", { effect: "Tint", layers: [layer] })
      add("prop.set", { layer, path: "effects/#2/white", value: look.tintWhite })
      add("prop.set", { layer, path: "effects/#2/amount", value: look.desaturate })
    }
    // Red light caught on their edges.
    if (look.rim.opacity > 0) {
      add("layer.style.innerGlow", { layers: [layer] })
      add("prop.set", { layer, path: "layerStyles/innerGlow/color", value: look.rim.color })
      add("prop.set", { layer, path: "layerStyles/innerGlow/size", value: look.rim.size })
      add("prop.set", { layer, path: "layerStyles/innerGlow/opacity", value: look.rim.opacity })
    }
    add("prop.addKey", { layer, path: "transform/scale", value: [sx, scale], time: from })
    add("prop.addKey", { layer, path: "transform/scale", value: [sx * push, scale * push], time: to })
    // Masks live in the layer's pixels: map the frame box back through the starting scale.
    const toLayer = (x: number, y: number): [number, number] => [p.face.eyes[0] + (x - pos[0]) / (sx / 100), p.face.eyes[1] + (y - pos[1]) / (scale / 100)]
    if (p.rect) {
      const [x0, y0, x1, y1] = [p.rect[0] * W, p.rect[1] * H, (p.rect[0] + p.rect[2]) * W, (p.rect[1] + p.rect[3]) * H]
      add("mask.new", { layer, vertices: [toLayer(x0, y0), toLayer(x1, y0), toLayer(x1, y1), toLayer(x0, y1)], closed: true })
    }
  })

  if (shot.logo) {
    const l = shot.logo
    add("layer.addItem", { item: name(l.file), position: [l.at[0] * W, l.at[1] * H] })
    add("layer.rename", { name: "logo" })
    // Black, multiplied, filling the asked height; it appears on a frame, no fade.
    add("effect.apply", { effect: "Levels", layers: ["logo"] })
    add("prop.set", { layer: "logo", path: "effects/#1/outWhite", value: 0 })
    add("layer.setBlendMode", { layers: ["logo"], mode: "Multiply" })
    const ls = ((l.height * H) / l.size[1]) * 100
    add("prop.addKey", { layer: "logo", path: "transform/scale", value: [ls, ls], time: 0 })
    add("prop.addKey", { layer: "logo", path: "transform/scale", value: [ls * 1.03, ls * 1.03], time: end })
    if (l.from) add("prop.setExpression", { layer: "logo", path: "transform/opacity", expression: `time < ${l.from.toFixed(4)} ? 0 : 100` })
  }

  if (shot.wipe) {
    // Four frames: a dark red block slides over the whole frame.
    const frames = 4 / fps
    const sign = shot.wipe === "left" ? -1 : 1
    add("layer.newSolid", { name: "wipe", color: look.wipe, width: W, height: H })
    add("prop.addKey", { layer: "wipe", path: "transform/position", value: [W / 2 + sign * W, H / 2], time: Math.max(0, end - frames) })
    add("prop.addKey", { layer: "wipe", path: "transform/position", value: [W / 2, H / 2], time: end - 1 / fps })
  }

  if (shot.flashFrames) {
    add("layer.newSolid", { name: "flash", color: look.flash, width: W, height: H })
    add("prop.setExpression", { layer: "flash", path: "transform/opacity", expression: `// On for the first ${shot.flashFrames} frames.\ntime < ${(shot.flashFrames / fps).toFixed(4)} ? 65 : 0` })
  }
  return steps
}

export async function panelShot(id: string, shot: PanelShot, dir: string, c: Canvas, look = announceLook): Promise<Clip> {
  const project = join(dir, `${id}.ecproj`)
  await buildProject(project, panelSteps(shot, look, c))
  return renderClip(project, "shot", { width: c.width, height: c.height, fps, seconds: shot.seconds }, join(dir, `${id}-clip.mp4`))
}
