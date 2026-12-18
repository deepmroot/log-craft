// HyperFrames pieces for the red announcement look: small text on a flat colour, and a headline card over a clip.
import type { Canvas, Scene } from "../build/types"
import type { Clip } from "../engines/types"
import { esc, scene } from "./look"
import { unit } from "./redPanels"

/** Small centred text on a flat ground, as the trend opens and closes. */
export function smallTextScene(id: string, seconds: number, text: string, ground: string, ink: string, c: Canvas): Scene {
  const style = `    #${id}-bg { position: absolute; inset: 0; background: ${ground}; }
    #${id}-t { position: absolute; left: 0; width: 100%; top: ${Math.round(c.height * 0.485)}px; text-align: center; font: 500 ${Math.round(unit(c.width, c.height) * (c.height > c.width ? 0.017 : 0.0125))}px Arial, Helvetica, sans-serif; letter-spacing: 0.01em; color: ${ink}; }`
  const body = `    <div id="${id}-bg"></div>\n    <div id="${id}-t">${esc(text)}</div>`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, `    tl.set({}, {}, ${seconds});`), assets: [] }
}

/** A real headline, quoted word for word, with where and when it ran. */
export type Headline = { kicker: string; headline: string; source: string }

/** An EffectCraft clip with a headline card that appears on a frame, multiplied into the red like the rest. */
export function clipWithCardScene(id: string, clip: Clip, asset: string, card: Headline, at: [number, number], from: number, c: Canvas): Scene {
  // A tall frame gets a wider card, so the headline stays readable on a phone.
  const tall = c.height > c.width
  const u = unit(c.width, c.height)
  const w = Math.round(c.width * (tall ? 0.7 : 0.25))
  const style = `    #${id}-clip { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    #${id}-card { position: absolute; left: ${Math.round(at[0] * c.width)}px; top: ${Math.round(at[1] * c.height)}px; width: ${w}px; padding: 14px 18px 16px; border-radius: 6px;
      background: rgba(255, 255, 255, 0.14); border: 1px solid rgba(0, 0, 0, 0.18); box-shadow: 0 8px 22px rgba(0, 0, 0, 0.22); mix-blend-mode: multiply;
      font-family: Arial, Helvetica, sans-serif; color: #140002; opacity: 0; }
    #${id}-card .k { font-size: ${Math.round(u * (tall ? 0.011 : 0.0068))}px; margin-bottom: 4px; }
    #${id}-card .h { font-size: ${Math.round(u * (tall ? 0.02 : 0.0122))}px; font-weight: 700; line-height: 1.12; }
    #${id}-card .s { font-size: ${Math.round(u * (tall ? 0.0095 : 0.0058))}px; margin-top: 8px; }`
  const body = `    <video id="${id}-clip" class="clip" src="${asset}" data-start="0" data-duration="${clip.seconds}" data-track-index="1" muted playsinline></video>
    <div id="${id}-card"><div class="k">${esc(card.kicker)}</div><div class="h">${esc(card.headline)}</div><div class="s">${esc(card.source)}</div></div>`
  const script = `    tl.set("#${id}-card", { opacity: 1 }, ${from.toFixed(4)});\n    tl.set({}, {}, ${clip.seconds});`
  return { id, seconds: clip.seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}
