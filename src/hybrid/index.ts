// Hybrid films: each shot is made by the engine that does it best (EffectCraft clips, HyperFrames scenes),
// HyperFrames lays them on one timeline with the sound, and EffectCraft gives the whole film one finish.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { basename, extname, join } from "node:path"
import type { Canvas, Scene } from "../build/types"
import { buildProject, renderClip } from "../engines/effectcraft"
import type { EngineStep } from "../engines/types"
import { hyperframesVersion } from "../shared/paths"
import { mustRun, say } from "../shared/run"

export type Sound = { file: string; from?: number; volume?: number }

/** Writes a HyperFrames project that plays the scenes one after another over the sound. */
export function conform(project: string, scenes: Scene[], c: Canvas, sound?: Sound): number {
  const comps = join(project, "compositions")
  const assets = join(project, "assets")
  mkdirSync(comps, { recursive: true })
  mkdirSync(assets, { recursive: true })
  for (const s of scenes) writeFileSync(join(comps, `${s.id}.html`), s.html)
  const total = Math.round(scenes.reduce((a, s) => a + s.seconds, 0) * 1000) / 1000
  let at = 0
  const hosts = scenes.map((s, k) => {
    const line = `      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${at.toFixed(4)}" data-duration="${s.seconds}" data-track-index="1" data-width="${c.width}" data-height="${c.height}" style="z-index:${k + 1}"></div>`
    at += s.seconds
    return line
  })
  let audio = ""
  if (sound) {
    const file = `sound${extname(sound.file)}`
    copyFileSync(sound.file, join(assets, file))
    audio = `      <audio id="sound" src="assets/${file}" data-start="0" data-media-start="${sound.from ?? 0}" data-duration="${total}" data-volume="${sound.volume ?? 1}" data-fade-out="0.4" data-track-index="8"></audio>`
  }
  writeFileSync(
    join(project, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${c.width}, height=${c.height}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${c.width}px; height: ${c.height}px; overflow: hidden; background: #000; }
      #root { position: relative; width: 100%; height: 100%; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${c.width}" data-height="${c.height}">
${hosts.join("\n")}
${audio}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`,
  )
  writeFileSync(join(project, "hyperframes.json"), JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }))
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: basename(project).toLowerCase(), private: true, scripts: { check: `npx --yes hyperframes@${hyperframesVersion} check`, render: `npx --yes hyperframes@${hyperframesVersion} render` } }, null, 2))
  return total
}

/** The film-wide finish: grain, halation and vignette, values from the channel's look. */
export type Finish = { grain: number; grainSize: number; glowThreshold: number; glowRadius: number; glowIntensity: number; vignette: number }

// A bright red ground glows everywhere, so the red look keeps its halation faint.
export const redFinish: Finish = { grain: 0.6, grainSize: 1.2, glowThreshold: 85, glowRadius: 24, glowIntensity: 0.12, vignette: 25 }

export function finishSteps(video: string, seconds: number, fps: number, c: Canvas, f: Finish): EngineStep[] {
  const steps: EngineStep[] = []
  const add = (command: string, params: Record<string, unknown> = {}) => steps.push({ command, params })
  const set = (path: string, value: unknown) => add("prop.set", { layer: "grade", path, value })
  add("file.import", { paths: [video] })
  add("comp.new", { name: "finish", width: c.width, height: c.height, duration: seconds, frameRate: fps, background: "#000000" })
  add("layer.addItem", { item: basename(video) })
  add("layer.newAdjustment", { name: "grade" })
  add("effect.apply", { effect: "Glow", layers: ["grade"] })
  set("effects/#1/threshold", f.glowThreshold)
  set("effects/#1/radius", f.glowRadius)
  set("effects/#1/intensity", f.glowIntensity)
  add("effect.apply", { effect: "Add Grain", layers: ["grade"] })
  set("effects/#2/tweaking/intensity", f.grain)
  set("effects/#2/tweaking/size", f.grainSize)
  set("effects/#2/color/monochromatic", true)
  add("effect.apply", { effect: "Vignette", layers: ["grade"] })
  set("effects/#3/amount", f.vignette)
  return steps
}

/** Renders the finish in EffectCraft and puts the conform's sound back on. */
export async function finish(video: string, seconds: number, fps: number, c: Canvas, f: Finish, out: string): Promise<string> {
  const dir = join(out.replace(/\.mp4$/, ""), "..", `${basename(out, ".mp4")}-finish`)
  mkdirSync(dir, { recursive: true })
  const project = join(dir, "finish.ecproj")
  await buildProject(project, finishSteps(video, seconds, fps, c, f))
  const clip = await renderClip(project, "finish", { width: c.width, height: c.height, fps, seconds }, join(dir, "picture.mp4"))
  await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${clip.file}"`, "-i", `"${video}"`, "-map", "0:v", "-map", "1:a?", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", `"${out}"`], { quiet: true })
  say(`finished in EffectCraft: ${out}`)
  return out
}
