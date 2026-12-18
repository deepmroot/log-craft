// A name card for the red bust look, drawn in HyperFrames: black type snapping in letter by letter on the red ground.
import type { Canvas, Scene } from "../build/types"
import { esc, scene } from "./look"
import { fps, redLook, type RedLook } from "./redBust"

export function redCardScene(id: string, seconds: number, title: string, sub: string, c: Canvas, look: RedLook = redLook): Scene {
  const letters = [...title]
  // Two letters a frame, then the line under it, then a hold.
  const step = 0.5 / fps
  const style = `    #${id}-bg { position: absolute; inset: 0; background: ${look.ground}; }
    #${id}-t { position: absolute; left: 0; width: 100%; top: ${c.height * 0.44}px; text-align: center; font: 900 ${Math.round(c.width * 0.055)}px "Arial Black", Arial, sans-serif; letter-spacing: 0.06em; color: #0a0000; }
    #${id}-t span { opacity: 0; }
    #${id}-s { position: absolute; left: 0; width: 100%; top: ${c.height * 0.44 + c.width * 0.075}px; text-align: center; font: 700 ${Math.round(c.width * 0.017)}px Arial, sans-serif; letter-spacing: 0.5em; color: #0a0000; opacity: 0; }`
  const body = `    <div id="${id}-bg"></div>
    <div id="${id}-t">${letters.map((ch, i) => `<span id="${id}-c${i}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")}</div>
    <div id="${id}-s">${esc(sub)}</div>`
  const typed = letters.length * step
  const script = [
    ...letters.map((_, i) => `    tl.set("#${id}-c${i}", { opacity: 1 }, ${(i * step).toFixed(4)});`),
    `    tl.set("#${id}-s", { opacity: 1 }, ${(typed + 4 / fps).toFixed(4)});`,
    `    tl.fromTo("#${id}-t", { scale: 1 }, { scale: 1.04, duration: ${seconds}, ease: "none" }, 0);`,
    `    tl.set({}, {}, ${seconds});`,
  ].join("\n")
  return { id, seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}

export function solidScene(id: string, seconds: number, color: string, c: Canvas): Scene {
  const style = `    #${id}-bg { position: absolute; inset: 0; background: ${color}; }`
  return { id, seconds, html: scene(id, c.width, c.height, style, `    <div id="${id}-bg"></div>`, `    tl.set({}, {}, ${seconds});`), assets: [] }
}
