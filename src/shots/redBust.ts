// Red bust shots, after Matt's red bust intro: a cut-out face in red duotone on a flat red ground,
// a soft light sweeping across it, push-ins to the eyes, and stacked eye strips. Rendered in EffectCraft.
import { join } from "node:path"
import type { Canvas } from "../build/types"
import { buildProject, renderClip } from "../engines/effectcraft"
import type { Clip, EngineStep } from "../engines/types"

export const fps = 30

/** The look's values, so a channel can change them without touching the shot. */
export type RedLook = {
  ground: string
  flash: string
  shadow: [number, number, number]
  highlight: [number, number, number]
  inBlack: number
  gamma: number
  sweep: { color: string; opacity: number; blur: number; angle: number; width: number }
}

export const redLook: RedLook = {
  ground: "#f2140d",
  flash: "#ff7a1a",
  shadow: [0.03, 0, 0],
  highlight: [1, 0.16, 0.09],
  inBlack: 0.2,
  gamma: 0.42,
  sweep: { color: "#ff6a3a", opacity: 32, blur: 160, angle: 18, width: 0.36 },
}

/** A person cut out of their background, and where their eyes are in its pixels. */
export type Face = { cutout: string; width: number; height: number; eyes: [number, number]; eyeSpan: number }

export type BustMove = "bust" | "eyes" | "strips"

export type BustShot = { move: BustMove; seconds: number; flashFrames?: number; push?: number; sweep?: boolean }

export function redBustSteps(shot: BustShot, face: Face, look: RedLook, c: Canvas): EngineStep[] {
  const { width: W, height: H } = c
  const steps: EngineStep[] = []
  const add = (command: string, params: Record<string, unknown> = {}) => steps.push({ command, params })
  const item = face.cutout.split(/[\\/]/).pop()!
  const push = shot.push ?? 1.07
  const end = shot.seconds

  // A bust is about one frame height of picture with the eyes at 40%; a close-up puts the eyes across 40% of the width.
  const bustScale = ((1.0 * H) / face.height) * 100
  const eyeScale = ((0.4 * W) / face.eyeSpan) * 100

  const facePlate = (name: string, scale: number, at: [number, number], grow: number) => {
    add("layer.addItem", { item, anchor: face.eyes, position: at })
    add("layer.rename", { name })
    add("effect.apply", { effect: "Levels", layers: [name] })
    add("prop.set", { layer: name, path: "effects/#1/inBlack", value: look.inBlack })
    add("prop.set", { layer: name, path: "effects/#1/gamma", value: look.gamma })
    add("effect.apply", { effect: "Tint", layers: [name] })
    add("prop.set", { layer: name, path: "effects/#2/black", value: [...look.shadow, 1] })
    add("prop.set", { layer: name, path: "effects/#2/white", value: [...look.highlight, 1] })
    add("prop.addKey", { layer: name, path: "transform/scale", value: [scale, scale], time: 0 })
    add("prop.addKey", { layer: name, path: "transform/scale", value: [scale * grow, scale * grow], time: end })
  }

  add("file.import", { paths: [face.cutout] })
  add("comp.new", { name: "shot", width: W, height: H, duration: end, frameRate: fps, background: look.ground })
  add("layer.newSolid", { name: "ground", color: look.ground, width: W, height: H })

  if (shot.move === "strips") {
    // Three bands of the eyes, stacked and nudged apart, each pushing in at its own rate.
    const band = face.eyeSpan * 0.42
    const [ex, ey] = face.eyes
    for (let k = 0; k < 3; k++) {
      const name = `strip${k + 1}`
      const y = H / 2 + (k - 1) * band * (eyeScale / 100)
      facePlate(name, eyeScale, [W / 2 + (k % 2 === 0 ? -1 : 1) * W * 0.03, y], 1 + (push - 1) * (k + 1))
      const x0 = ex - face.eyeSpan * 1.1
      const x1 = ex + face.eyeSpan * 1.1
      add("mask.new", { layer: name, vertices: [[x0, ey - band / 2], [x1, ey - band / 2], [x1, ey + band / 2], [x0, ey + band / 2]], closed: true })
    }
  } else {
    const close = shot.move === "eyes"
    const scale = close ? eyeScale : bustScale
    const at: [number, number] = close ? [W / 2, H / 2] : [W / 2, H * 0.4]
    facePlate("face", scale, at, push)
    if (shot.sweep !== false) {
      // A soft warm bar slides across, added on top and limited to the face by an alpha matte.
      const s = look.sweep
      add("layer.newSolid", { name: "light", color: s.color, width: Math.round(W * s.width), height: Math.round(H * 1.6) })
      add("effect.apply", { effect: "Fast Box Blur", layers: ["light"] })
      add("prop.set", { layer: "light", path: "effects/#1/radius", value: s.blur })
      add("prop.set", { layer: "light", path: "transform/rotation", value: s.angle })
      add("prop.set", { layer: "light", path: "transform/opacity", value: s.opacity })
      add("prop.addKey", { layer: "light", path: "transform/position", value: [-0.15 * W, H / 2], time: 0 })
      add("prop.addKey", { layer: "light", path: "transform/position", value: [1.15 * W, H / 2], time: end })
      add("layer.setBlendMode", { layers: ["light"], mode: "Add" })
      add("layer.addItem", { item, anchor: face.eyes, position: at })
      add("layer.rename", { name: "matte" })
      add("prop.addKey", { layer: "matte", path: "transform/scale", value: [scale, scale], time: 0 })
      add("prop.addKey", { layer: "matte", path: "transform/scale", value: [scale * push, scale * push], time: end })
      add("layer.setTrackMatte", { layer: "light", matte: "matte", kind: "alpha" })
    }
  }

  if (shot.flashFrames) {
    // An orange flash on the cut, gone after a few frames.
    add("layer.newSolid", { name: "flash", color: look.flash, width: W, height: H })
    add("prop.setExpression", { layer: "flash", path: "transform/opacity", expression: `// On for the first ${shot.flashFrames} frames.\ntime < ${(shot.flashFrames / fps).toFixed(4)} ? 70 : 0` })
  }
  return steps
}

export async function redBustShot(id: string, shot: BustShot, face: Face, dir: string, c: Canvas, look = redLook): Promise<Clip> {
  const project = join(dir, `${id}.ecproj`)
  await buildProject(project, redBustSteps(shot, face, look, c))
  return renderClip(project, "shot", { width: c.width, height: c.height, fps, seconds: shot.seconds }, join(dir, `${id}-clip.mp4`))
}
