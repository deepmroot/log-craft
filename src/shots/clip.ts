import type { Canvas, Scene } from "../build/types"
import type { Clip } from "../engines/types"
import { scene } from "./look"

/** Puts a clip any engine rendered on the HyperFrames timeline. */
export function clipScene(id: string, clip: Clip, asset: string, c: Canvas): Scene {
  const style = `    #${id}-clip { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }`
  const body = `    <video id="${id}-clip" class="clip" src="${asset}" data-start="0" data-duration="${clip.seconds}" data-track-index="1" muted playsinline></video>`
  const script = `    tl.set({}, {}, ${clip.seconds});`
  return { id, seconds: clip.seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}
