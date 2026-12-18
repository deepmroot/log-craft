import type { Canvas, Scene } from "../build/types"
import type { PageCapture, Rect } from "../gather/web"
import { esc, scene, whipIn, whipOut, type Look } from "./look"

const directions = ["up", "left", "down", "right"] as const

function dir(i: number) {
  return directions[i % directions.length]!
}

export function articleScene(id: string, i: number, seconds: number, cap: PageCapture, asset: string, look: Look, c: Canvas): Scene {
  const focus: Rect = cap.highlight.length
    ? cap.highlight.reduce((a, r) => ({ x: Math.min(a.x, r.x), y: Math.min(a.y, r.y), width: Math.max(a.x + a.width, r.x + r.width) - Math.min(a.x, r.x), height: Math.max(a.y + a.height, r.y + r.height) - Math.min(a.y, r.y) }))
    : { x: cap.width * 0.1, y: cap.height * 0.3, width: cap.width * 0.8, height: 60 }
  const fx = focus.x + focus.width / 2
  const fy = focus.y + focus.height / 2
  const left = c.width / 2 - fx
  const top = c.height / 2 - fy
  const bands = cap.highlight
    .map((r, k) => `      <div class="${id}-band" id="${id}-band${k}" style="left:${(r.x - 6).toFixed(0)}px;top:${(r.y - 4).toFixed(0)}px;width:${(r.width + 12).toFixed(0)}px;height:${(r.height + 8).toFixed(0)}px"></div>`)
    .join("\n")
  const style = `    #${id}-stage { position: absolute; inset: 0; perspective: 2400px; perspective-origin: 50% 50%; background: ${look.ground}; }
    #${id}-wrap { position: absolute; inset: 0; }
    #${id}-plate { position: absolute; left: ${left.toFixed(0)}px; top: ${top.toFixed(0)}px; width: ${cap.width}px; height: ${cap.height}px; transform-origin: ${fx.toFixed(0)}px ${fy.toFixed(0)}px; box-shadow: 0 40px 120px rgba(0,0,0,0.25); background: #fff; }
    #${id}-plate img { position: absolute; left: 0; top: 0; width: ${cap.width}px; height: ${cap.height}px; }
    .${id}-band { position: absolute; background: ${look.marker}; mix-blend-mode: multiply; transform-origin: left center; }`
  const body = `    <div id="${id}-stage">
      <div id="${id}-wrap">
        <div id="${id}-plate">
          <img id="${id}-page" src="${asset}" alt="">
${bands}
        </div>
      </div>
    </div>`
  const sweeps = cap.highlight
    .map((_, k) => `    tl.fromTo("#${id}-band${k}", { scaleX: 0 }, { scaleX: 1, duration: 0.42, ease: "power2.inOut" }, ${(0.35 + k * 0.3).toFixed(2)});`)
    .join("\n")
  const script = `    tl.fromTo("#${id}-plate", { rotationX: ${look.tiltX}, rotationZ: ${look.tiltZ}, scale: ${look.push} }, { rotationX: ${(look.tiltX * 0.35).toFixed(1)}, rotationZ: ${(look.tiltZ * 0.35).toFixed(1)}, scale: ${(look.push * 1.45).toFixed(2)}, duration: ${seconds}, ease: "power1.inOut" }, 0);
${whipIn(`#${id}-wrap`, dir(i))}
${sweeps}
${whipOut(`#${id}-wrap`, dir(i + 1), seconds)}`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}

export function photoScene(id: string, i: number, seconds: number, asset: string, pixelAsset: string, focus: { x: number; y: number }, look: Look, c: Canvas): Scene {
  const style = `    #${id}-stage { position: absolute; inset: 0; background: ${look.ground}; }
    #${id}-wrap { position: absolute; inset: 0; }
    #${id}-cam { position: absolute; inset: 0; transform-origin: ${(focus.x * 100).toFixed(1)}% ${(focus.y * 100).toFixed(1)}%; }
    #${id}-cam img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: ${(focus.x * 100).toFixed(1)}% ${(focus.y * 100).toFixed(1)}%; }
    #${id}-px { image-rendering: pixelated; opacity: 0; }`
  const body = `    <div id="${id}-stage">
      <div id="${id}-wrap">
        <div id="${id}-cam">
          <img id="${id}-photo" src="${asset}" alt="">
          <img id="${id}-px" src="${pixelAsset}" alt="">
        </div>
      </div>
    </div>`
  const script = `    tl.fromTo("#${id}-cam", { scale: 1 }, { scale: 1.9, duration: ${(seconds * 0.55).toFixed(2)}, ease: "power2.in" }, 0);
    tl.to("#${id}-cam", { scale: 3.4, duration: ${(seconds * 0.45).toFixed(2)}, ease: "power1.out" }, ${(seconds * 0.55).toFixed(2)});
    tl.fromTo("#${id}-px", { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "none" }, ${(seconds * 0.72).toFixed(2)});
${whipIn(`#${id}-wrap`, dir(i))}
${whipOut(`#${id}-wrap`, dir(i + 1), seconds)}`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}

export function searchScene(id: string, i: number, seconds: number, query: string, look: Look, c: Canvas): Scene {
  const chars = [...query]
  const charWidth = 40
  const typeEnd = Math.min(seconds - 0.5, 0.4 + chars.length * 0.07)
  const spans = chars.map((ch, k) => `<span class="${id}-ch" id="${id}-c${k}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")
  const style = `    #${id}-stage { position: absolute; inset: 0; background: #fbfbfa; }
    #${id}-wrap { position: absolute; inset: 0; }
    #${id}-cam { position: absolute; left: 0; top: 0; width: ${c.width}px; height: ${c.height}px; transform-origin: 50% 50%; }
    #${id}-box { position: absolute; left: 90px; top: ${c.height / 2 - 70}px; height: 140px; min-width: 900px; padding: 0 60px; border-radius: 70px; background: #fff; box-shadow: 0 8px 40px rgba(0,0,0,0.12); display: flex; align-items: center; font-family: ${look.sans}; font-size: 68px; color: #202124; white-space: nowrap; }
    .${id}-ch { opacity: 0; }
    #${id}-caret { display: inline-block; width: 4px; height: 76px; background: #202124; margin-left: 4px; }`
  const body = `    <div id="${id}-stage">
      <div id="${id}-wrap">
        <div id="${id}-cam">
          <div id="${id}-box">${spans}<span id="${id}-caret"></span></div>
        </div>
      </div>
    </div>`
  const typing = chars.map((_, k) => `    tl.set("#${id}-c${k}", { opacity: 1 }, ${(0.4 + k * ((typeEnd - 0.4) / Math.max(chars.length, 1))).toFixed(3)});`).join("\n")
  const blinks: string[] = []
  for (let t = typeEnd; t < seconds - 0.2; t += 0.5) {
    blinks.push(`    tl.set("#${id}-caret", { opacity: 0 }, ${t.toFixed(2)});`, `    tl.set("#${id}-caret", { opacity: 1 }, ${(t + 0.25).toFixed(2)});`)
  }
  const textEnd = 150 + chars.length * charWidth
  const centreX = (end: number, scale: number) => (c.width / 2 - (c.width / 2 + (end - c.width / 2) * scale)).toFixed(0)
  const script = `    tl.fromTo("#${id}-cam", { scale: 1.9, x: ${centreX(150, 1.9)} }, { scale: 1.9, x: ${centreX(textEnd, 1.9)}, duration: ${typeEnd.toFixed(2)}, ease: "none" }, 0);
    tl.to("#${id}-cam", { scale: 1.05, x: ${centreX(Math.max(c.width / 2, textEnd / 2 + 45), 1.05)}, duration: ${(seconds - typeEnd).toFixed(2)}, ease: "power3.out" }, ${typeEnd.toFixed(2)});
${typing}
${blinks.join("\n")}
${whipIn(`#${id}-wrap`, dir(i))}
${whipOut(`#${id}-wrap`, dir(i + 1), seconds)}`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}

export function titleScene(id: string, i: number, seconds: number, text: string, sub: string | undefined, look: Look, c: Canvas): Scene {
  const words = text.split(/\s+/)
  const half = Math.ceil(words.length / 2)
  const first = words.slice(0, half).join(" ")
  const second = words.slice(half).join(" ")
  const style = `    #${id}-stage { position: absolute; inset: 0; perspective: 1500px; background: ${look.ground}; }
    #${id}-wrap { position: absolute; inset: 0; }
    #${id}-card { position: absolute; left: 60px; top: ${c.height * 0.27}px; width: ${c.width - 120}px; transform-origin: 30% 40%; font-family: ${look.serif}; color: ${look.ink}; }
    #${id}-l1, #${id}-l2 { position: relative; display: inline-block; font-size: 205px; line-height: 0.98; white-space: nowrap; letter-spacing: -0.02em; }
    #${id}-l1 span, #${id}-l2 span { position: relative; z-index: 1; }
    #${id}-mark { position: absolute; left: -16px; right: -16px; top: 18%; bottom: 8%; background: ${look.marker}; transform-origin: left center; z-index: 0; }
    #${id}-sub { margin-top: 60px; font-family: ${look.sans}; font-weight: 700; font-size: 54px; letter-spacing: 0.06em; color: #3a3a3a; }`
  const body = `    <div id="${id}-stage">
      <div id="${id}-wrap">
        <div id="${id}-card">
          <div id="${id}-l1"><div id="${id}-mark"></div><span>${esc(first)}</span></div><br>
          <div id="${id}-l2"><span>${esc(second)}</span></div>
          ${sub ? `<div id="${id}-sub">${esc(sub)}</div>` : ""}
        </div>
      </div>
    </div>`
  const script = `    tl.fromTo("#${id}-card", { rotationX: 16, rotationY: -14, scale: 1.05 }, { rotationX: 4, rotationY: -4, scale: 1.22, duration: ${seconds}, ease: "power1.inOut" }, 0);
    tl.fromTo("#${id}-mark", { scaleX: 0 }, { scaleX: 1, duration: 0.45, ease: "power2.inOut" }, 0.3);
${whipIn(`#${id}-wrap`, dir(i))}
${whipOut(`#${id}-wrap`, dir(i + 1), seconds)}`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, script), assets: [] }
}

export function grainScene(id: string, seconds: number, c: Canvas): Scene {
  const steps: string[] = []
  for (let k = 0, t = 0; t < seconds; k++, t += 1 / 12) steps.push(`    tl.set("#${id}-turb", { attr: { seed: ${(k * 7) % 97} } }, ${t.toFixed(3)});`)
  const style = `    #${id}-svg { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.16; mix-blend-mode: multiply; }
    #${id}-vig { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(40,30,20,0.35) 100%); }`
  const body = `    <svg id="${id}-svg" viewBox="0 0 ${c.width} ${c.height}" preserveAspectRatio="none" data-layout-ignore>
      <filter id="${id}-f"><feTurbulence id="${id}-turb" type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="1"/><feColorMatrix type="saturate" values="0"/></filter>
      <rect width="100%" height="100%" filter="url(#${id}-f)"/>
    </svg>
    <div id="${id}-vig" data-layout-ignore></div>`
  return { id, seconds, html: scene(id, c.width, c.height, style, body, steps.join("\n")), assets: [] }
}
