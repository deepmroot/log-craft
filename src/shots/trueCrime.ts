import type { Canvas, Scene } from "../build/types"
import type { ArticleCapture, Rect } from "../gather/web"
import type { Word } from "../voice"
import { esc } from "./look"

export type Cue = { at: number; sound: "whoosh" | "hit" | "tick" | "flash" | "stamp" }
export type CrimeScene = Scene & { cues: Cue[] }

const look = {
  ground: "#efece6",
  paper: "#fbfaf7",
  ink: "#141414",
  marker: "#ffde1f",
  red: "#d81f1f",
  serif: "EB Garamond",
  sans: "Inter",
  stamp: "Archivo Black",
}

type Cam = { rx: number; ry: number; rz: number; s: number; x: number; y: number; px: number; py: number }
type Leg = { at: number; seconds: number; from: Cam; to: Cam; ease: string; blur: "none" | "focus" | "hero" }

function scene(id: string, c: Canvas, style: string, body: string, script: string): string {
  return `<template>
  <style>
    #root { position: absolute; inset: 0; overflow: hidden; background: ${look.ground}; }
${style}
  </style>
  <div id="root" data-composition-id="${id}" data-width="${c.width}" data-height="${c.height}" data-motion-blur="on" data-motion-blur-shutter="300">
${body}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${script}
    window.__timelines["${id}"] = tl;
  </script>
</template>
`
}

function flash(id: string, at: number, strength = 0.7): string {
  return `    tl.set("#${id}-flash", { opacity: ${strength} }, ${at.toFixed(3)});
    tl.set("#${id}-flash", { opacity: 0 }, ${(at + 1 / 30).toFixed(3)});`
}

function punches(id: string, seconds: number): { style: string; script: string; cues: Cue[] } {
  const angles = [{ s: 1.14, r: -3, x: -30, y: 20 }, { s: 0.94, r: 2, x: 25, y: -15 }, { s: 1.2, r: -1.5, x: 0, y: 30 }, { s: 1.0, r: 0, x: 0, y: 0 }]
  const lines: string[] = []
  const cues: Cue[] = []
  const count = Math.floor(seconds / 0.95)
  for (let n = 1; n < count; n++) {
    const at = (seconds / count) * n
    const a = angles[(n - 1) % angles.length]!
    lines.push(`    tl.set("#${id}-punch", { scale: ${a.s}, rotation: ${a.r}, x: ${a.x}, y: ${a.y} }, ${at.toFixed(3)});`, flash(id, at, 0.35))
    cues.push({ at, sound: "flash" })
  }
  return { style: `    #${id}-punch { position: absolute; inset: 0; transform-origin: 50% 45%; }`, script: lines.join(String.fromCharCode(10)), cues }
}

function overlays(id: string): { style: string; body: string } {
  return {
    style: `    #${id}-vig { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 58%, rgba(60,40,20,0.28) 100%); pointer-events: none; }
    #${id}-flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; }`,
    body: `    <div id="${id}-vig" data-layout-ignore></div>
    <div id="${id}-flash" data-layout-ignore></div>`,
  }
}

function mask(band: Rect, height: number, soft: number): string {
  const top = Math.max(0, band.y - soft)
  const a = Math.max(0, band.y)
  const b = Math.min(height, band.y + band.height)
  const bottom = Math.min(height, band.y + band.height + soft)
  return `linear-gradient(to bottom, #000 0px, #000 ${top.toFixed(0)}px, transparent ${a.toFixed(0)}px, transparent ${b.toFixed(0)}px, #000 ${bottom.toFixed(0)}px, #000 ${height}px)`
}

function union(rects: Rect[]): Rect {
  return rects.reduce((a, r) => ({ x: Math.min(a.x, r.x), y: Math.min(a.y, r.y), width: Math.max(a.x + a.width, r.x + r.width) - Math.min(a.x, r.x), height: Math.max(a.y + a.height, r.y + r.height) - Math.min(a.y, r.y) }))
}

type Aim = { x: number; y: number; px: number; py: number }

function aim(point: { x: number; y: number }, _plate: { w: number; h: number }, _scale: number, _c: Canvas, offset = { x: 0, y: 0 }): Aim {
  return { x: Math.round(-point.x + offset.x), y: Math.round(-point.y + offset.y), px: Math.round(point.x), py: Math.round(point.y) }
}

function stamp(id: string, text: string): { style: string; body: string } {
  return {
    style: `    #${id}-stamp { position: absolute; left: 50%; top: 72%; width: 0; height: 0; }
    #${id}-stampInner { position: absolute; left: -430px; top: -110px; width: 860px; height: 220px; transform-origin: 50% 50%; border: 14px solid ${look.red}; border-radius: 16px; color: ${look.red}; font-family: "${look.stamp}"; font-size: 138px; line-height: 192px; text-align: center; letter-spacing: 0.04em; background: rgba(251,250,247,0.9); box-shadow: 0 24px 70px rgba(0,0,0,0.3); opacity: 0; }`,
    body: `    <div id="${id}-stamp"><div id="${id}-stampInner">${esc(text)}</div></div>`,
  }
}

function slam(id: string, at: number): string {
  return `    tl.fromTo("#${id}-stampInner", { scale: 2.6, rotation: -3, opacity: 0 }, { scale: 1, rotation: -10, opacity: 1, duration: 0.1, ease: "power4.in" }, ${at.toFixed(3)});
    tl.fromTo("#${id}-shake", { x: 0 }, { x: 16, duration: 0.03, yoyo: true, repeat: 3, ease: "none" }, ${(at + 0.1).toFixed(3)});`
}

export function articleShot(id: string, seconds: number, cap: ArticleCapture, page: string, blurred: string, c: Canvas, stampText?: string): CrimeScene {
  const plate = { w: cap.width, h: cap.height }
  const focus = cap.highlight.length ? union(cap.highlight) : { x: plate.w * 0.08, y: plate.h * 0.1, width: plate.w * 0.8, height: 120 }
  const fc = { x: focus.x + focus.width / 2, y: focus.y + focus.height / 2 }
  const wide = (c.width * 1.06) / plate.w
  const line = cap.highlight.length ? cap.highlight.reduce((a, r) => (r.width > a.width ? r : a)) : focus
  const lc = { x: line.x + line.width / 2, y: line.y + line.height / 2 }
  const macro = Math.min(3.6, (c.width * 1.45) / Math.max(line.width, 160))
  const hero = cap.hero
  const legs: Leg[] = []
  const hc = hero ? { x: hero.x + hero.width / 2, y: hero.y + hero.height * 0.42 } : undefined
  const hs = hero ? Math.min(3.2, (c.width * 1.5) / hero.width) : 1
  const lineStart = { x: line.x + Math.min(line.width * 0.25, 260), y: lc.y }
  const lineEnd = { x: line.x + line.width - Math.min(line.width * 0.25, 260), y: lc.y }
  type Make = () => Omit<Leg, "at" | "seconds">
  const wideLeg: Make = () => ({ from: { rx: 14, ry: -6, rz: -5, s: wide * 1.05, ...aim({ x: plate.w / 2, y: fc.y + 120 }, plate, wide * 1.05, c) }, to: { rx: 9, ry: -3, rz: -3, s: wide * 1.25, ...aim({ x: plate.w / 2, y: fc.y + 120 }, plate, wide * 1.25, c, { x: 0, y: 40 }) }, ease: "power2.out", blur: "none" })
  const macroLeg: Make = () => ({ from: { rx: 24, ry: 10, rz: -4, s: macro * 0.9, ...aim(lc, plate, macro * 0.9, c) }, to: { rx: 18, ry: 5, rz: -3, s: macro, ...aim(lc, plate, macro, c, { x: -90, y: 0 }) }, ease: "power1.out", blur: "focus" })
  const panLeg: Make = () => ({ from: { rx: 10, ry: -26, rz: 3, s: macro * 1.2, ...aim(lineStart, plate, macro * 1.2, c, { x: 120, y: 0 }) }, to: { rx: 8, ry: -20, rz: 2, s: macro * 1.3, ...aim(lineEnd, plate, macro * 1.3, c, { x: -120, y: 0 }) }, ease: "power1.inOut", blur: "focus" })
  const heroLeg: Make = () => ({ from: { rx: 4, ry: -10, rz: 2, s: hs * 0.85, ...aim(hc!, plate, hs * 0.85, c) }, to: { rx: 2, ry: -6, rz: 1, s: hs, ...aim(hc!, plate, hs, c) }, ease: "power1.inOut", blur: "hero" })
  const tightLeg: Make = () => ({ from: { rx: 30, ry: 4, rz: 6, s: macro * 1.7, ...aim(lineEnd, plate, macro * 1.7, c) }, to: { rx: 26, ry: 2, rz: 5, s: macro * 1.85, ...aim(lineEnd, plate, macro * 1.85, c, { x: -70, y: 0 }) }, ease: "none", blur: "focus" })
  const tiltLeg: Make = () => ({ from: { rx: 38, ry: 14, rz: -14, s: wide * 1.9, ...aim(fc, plate, wide * 1.9, c) }, to: { rx: 32, ry: 10, rz: -11, s: wide * 2.2, ...aim(fc, plate, wide * 2.2, c, { x: 0, y: -40 }) }, ease: "power1.out", blur: "focus" })
  const order: Make[] = [wideLeg, macroLeg, panLeg, ...(hero ? [heroLeg] : []), tightLeg, tiltLeg]
  const count = Math.max(2, Math.min(order.length + 2, Math.round(seconds / 0.85)))
  const each = seconds / count
  for (let n = 0; n < count; n++) {
    const make = n < order.length ? order[n]! : order[1 + ((n - order.length) % (order.length - 1))]!
    legs.push({ at: n * each, seconds: each, ...make() })
  }
  const a = legs[0]!.seconds
  const b = legs[1]!.seconds
  const o = overlays(id)
  const st = stampText ? stamp(id, stampText) : { style: "", body: "" }
  const bands = cap.highlight
    .map((r, n) => `            <div class="${id}-band" id="${id}-band${n}" style="left:${(r.x - 10).toFixed(0)}px;top:${(r.y + r.height * 0.12).toFixed(0)}px;width:${(r.width + 20).toFixed(0)}px;height:${(r.height * 0.82).toFixed(0)}px"></div>`)
    .join("\n")
  const style = `    #${id}-shake { position: absolute; inset: 0; }
    #${id}-stage { position: absolute; inset: 0; perspective: 1800px; }
    #${id}-pivot { position: absolute; left: ${c.width / 2}px; top: ${c.height / 2}px; width: 0; height: 0; transform-style: preserve-3d; }
    #${id}-plate { position: absolute; left: 0; top: 0; width: ${plate.w}px; height: ${plate.h}px; background: ${look.paper}; box-shadow: 0 50px 140px rgba(40,30,20,0.35); }
    #${id}-plate img { position: absolute; left: 0; top: 0; width: ${plate.w}px; height: ${plate.h}px; }
    #${id}-dofFocus { -webkit-mask-image: ${mask({ ...focus, y: focus.y - 30, height: focus.height + 60 }, plate.h, 240)}; mask-image: ${mask({ ...focus, y: focus.y - 30, height: focus.height + 60 }, plate.h, 240)}; opacity: 0; }
    ${hero ? `#${id}-dofHero { -webkit-mask-image: ${mask(hero, plate.h, 160)}; mask-image: ${mask(hero, plate.h, 160)}; opacity: 0; }` : ""}
    .${id}-band { position: absolute; background: ${look.marker}; mix-blend-mode: multiply; transform-origin: left center; }
${o.style}
${st.style}`
  const body = `    <div id="${id}-shake">
      <div id="${id}-stage">
        <div id="${id}-pivot">
        <div id="${id}-plate">
          <img id="${id}-page" src="${page}" alt="">
${bands}
          <img id="${id}-dofFocus" src="${blurred}" alt="">
          ${hero ? `<img id="${id}-dofHero" src="${blurred}" alt="">` : ""}
        </div>
        </div>
      </div>
    </div>
${o.body}
${st.body}`
  const lines: string[] = []
  const cues: Cue[] = [{ at: 0, sound: "whoosh" }]
  legs.forEach((leg, n) => {
    const f = leg.from
    const t = leg.to
    lines.push(`    tl.set("#${id}-plate", { transformOrigin: "${f.px}px ${f.py}px", rotationX: ${f.rx}, rotationY: ${f.ry}, rotationZ: ${f.rz}, scale: ${f.s.toFixed(3)}, x: ${f.x}, y: ${f.y} }, ${leg.at.toFixed(3)});`)
    lines.push(`    tl.to("#${id}-plate", { rotationX: ${t.rx}, rotationY: ${t.ry}, rotationZ: ${t.rz}, scale: ${t.s.toFixed(3)}, x: ${t.x}, y: ${t.y}, duration: ${leg.seconds.toFixed(3)}, ease: "${leg.ease}" }, ${leg.at.toFixed(3)});`)
    lines.push(`    tl.set("#${id}-dofFocus", { opacity: ${leg.blur === "focus" ? 1 : 0} }, ${leg.at.toFixed(3)});`)
    if (hero) lines.push(`    tl.set("#${id}-dofHero", { opacity: ${leg.blur === "hero" ? 1 : 0} }, ${leg.at.toFixed(3)});`)
    if (n > 0) {
      lines.push(flash(id, leg.at, 0.45))
      cues.push({ at: leg.at, sound: "flash" })
    }
  })
  cap.highlight.forEach((_, n) => lines.push(`    tl.fromTo("#${id}-band${n}", { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: "power2.inOut" }, ${(a + 0.15 + n * 0.2).toFixed(3)});`))
  if (stampText) {
    const at = Math.min(seconds - 0.4, (legs[2] ? legs[2].at + legs[2].seconds : a + b) - 0.3)
    lines.push(slam(id, at))
    cues.push({ at: at + 0.09, sound: "stamp" }, { at: at + 0.09, sound: "hit" })
  }
  lines.push(`    tl.fromTo("#${id}-stage", { y: 1500 }, { y: 0, duration: 0.2, ease: "power4.out" }, 0);`)
  return { id, seconds, html: scene(id, c, style, body, lines.join("\n")), assets: [], cues }
}

export function photoShot(id: string, seconds: number, photo: string, pixel: string, focus: { x: number; y: number }, c: Canvas, stampText?: string): CrimeScene {
  const a = seconds * 0.34
  const b = seconds * 0.4
  const d = seconds - a - b
  const o = overlays(id)
  const st = stampText ? stamp(id, stampText) : { style: "", body: "" }
  const fx = (focus.x * 100).toFixed(1)
  const fy = (focus.y * 100).toFixed(1)
  const style = `    #${id}-shake { position: absolute; inset: 0; }
    #${id}-stage { position: absolute; inset: 0; perspective: 1600px; }
    #${id}-print { position: absolute; left: 90px; top: 360px; width: ${c.width - 180}px; height: ${c.height - 720}px; transform-origin: ${fx}% ${fy}%; background: #fff; padding: 22px; box-shadow: 0 40px 120px rgba(40,30,20,0.4); }
    #${id}-print img { position: absolute; left: 22px; top: 22px; width: calc(100% - 44px); height: calc(100% - 44px); object-fit: cover; object-position: ${fx}% ${fy}%; }
    #${id}-px { image-rendering: pixelated; opacity: 0; }
${o.style}
${st.style}`
  const body = `    <div id="${id}-shake">
      <div id="${id}-stage">
        <div id="${id}-print">
          <img id="${id}-photo" src="${photo}" alt="">
          <img id="${id}-px" src="${pixel}" alt="">
        </div>
      </div>
    </div>
${o.body}
${st.body}`
  const script = `    tl.set("#${id}-print", { rotationX: 12, rotationY: -14, rotationZ: -3, scale: 0.92 }, 0);
    tl.to("#${id}-print", { rotationX: 8, rotationY: -8, rotationZ: -2, scale: 1.02, duration: ${a.toFixed(3)}, ease: "power2.out" }, 0);
    tl.set("#${id}-print", { rotationX: 0, rotationY: 6, rotationZ: 1, scale: 2.1 }, ${a.toFixed(3)});
    tl.to("#${id}-print", { rotationY: 3, scale: 2.5, duration: ${b.toFixed(3)}, ease: "power1.out" }, ${a.toFixed(3)});
${flash(id, a, 0.5)}
    tl.set("#${id}-print", { rotationY: 0, rotationZ: 0, scale: 4.2 }, ${(a + b).toFixed(3)});
    tl.set("#${id}-px", { opacity: 1 }, ${(a + b).toFixed(3)});
    tl.to("#${id}-print", { scale: 4.6, duration: ${d.toFixed(3)}, ease: "none" }, ${(a + b).toFixed(3)});
${stampText ? slam(id, a + b + 0.05) : ""}
    tl.fromTo("#${id}-stage", { x: -1300 }, { x: 0, duration: 0.2, ease: "power4.out" }, 0);`
  const cues: Cue[] = [{ at: 0, sound: "whoosh" }, { at: a, sound: "flash" }, { at: a + b, sound: "hit" }]
  return { id, seconds, html: scene(id, c, style, body, script), assets: [], cues }
}

export function numberShot(id: string, seconds: number, value: number, prefix: string, label: string, c: Canvas, plain = false): CrimeScene {
  const o = overlays(id)
  const pn = punches(id, seconds)
  const digits = `${prefix}${plain ? value : value.toLocaleString("en-US")}`.length
  const size = Math.min(230, Math.floor((c.width * 1.9) / digits))
  const style = `    #${id}-stage { position: absolute; inset: 0; perspective: 1600px; }
    #${id}-card { position: absolute; left: 0; width: ${c.width}px; top: ${c.height * 0.36}px; text-align: center; transform-origin: 50% 50%; }
    #${id}-num { font-family: "${look.serif}"; font-size: ${size}px; line-height: 1; color: ${look.ink}; letter-spacing: -0.02em; white-space: nowrap; }
    #${id}-bar { margin: 22px auto 0; height: 30px; width: ${c.width - 160}px; background: ${look.marker}; transform-origin: left center; mix-blend-mode: multiply; }
    #${id}-label { margin-top: 34px; font-family: "${look.sans}"; font-weight: 900; font-size: 42px; letter-spacing: 0.18em; color: #5a544b; }
${o.style}
${pn.style}`
  const body = `    <div id="${id}-punch" data-layout-allow-overflow>
    <div id="${id}-stage">
      <div id="${id}-card">
        <div id="${id}-num">${esc(prefix)}0</div>
        <div id="${id}-bar"></div>
        <div id="${id}-label">${esc(label)}</div>
      </div>
    </div>
    </div>
${o.body}`
  const countEnd = Math.min(1.5, seconds - 0.4)
  const script = `    const ${id}Count = { v: ${plain ? Math.max(0, value - 60) : 0} };
    tl.to(${id}Count, { v: ${value}, duration: ${countEnd.toFixed(2)}, ease: "power3.out", onUpdate: () => { document.getElementById("${id}-num").textContent = "${prefix}" + ${plain ? `String(Math.round(${id}Count.v))` : `Math.round(${id}Count.v).toLocaleString("en-US")`}; } }, 0.05);
    tl.fromTo("#${id}-card", { rotationX: 18, rotationY: -12, scale: 0.94 }, { rotationX: 6, rotationY: -4, scale: 1.08, duration: ${seconds.toFixed(2)}, ease: "power1.out" }, 0);
    tl.fromTo("#${id}-bar", { scaleX: 0 }, { scaleX: 1, duration: 0.4, ease: "power2.inOut" }, ${(countEnd - 0.25).toFixed(2)});
    tl.fromTo("#${id}-label", { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" }, ${(countEnd - 0.1).toFixed(2)});
${pn.script}`
  return { id, seconds, html: scene(id, c, style, body, script), assets: [], cues: [{ at: 0, sound: "whoosh" }, { at: countEnd, sound: "hit" }, ...pn.cues] }
}

export function searchShot(id: string, seconds: number, query: string, c: Canvas): CrimeScene {
  const chars = [...query]
  const typeEnd = Math.min(seconds - 0.5, 0.25 + chars.length * 0.05)
  const step = (typeEnd - 0.25) / Math.max(chars.length, 1)
  const spans = chars.map((ch, n) => `<span class="${id}-ch" id="${id}-c${n}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")
  const o = overlays(id)
  const style = `    #${id}-stage { position: absolute; inset: 0; perspective: 1600px; background: #fff; }
    #${id}-cam { position: absolute; inset: 0; transform-origin: 30% 50%; }
    #${id}-box { position: absolute; left: 70px; width: ${c.width - 140}px; top: ${c.height / 2 - 56}px; height: 112px; border-radius: 56px; border: 2px solid #dfe1e5; background: #fff; box-shadow: 0 2px 12px rgba(32,33,36,0.18); display: flex; align-items: center; padding: 0 46px; font-family: "${look.sans}"; font-size: 40px; color: #202124; white-space: nowrap; overflow: hidden; }
    .${id}-ch { opacity: 0; }
    #${id}-caret { display: inline-block; width: 3px; height: 46px; background: #202124; margin-left: 2px; }
${o.style}`
  const body = `    <div id="${id}-stage">
      <div id="${id}-cam">
        <div id="${id}-box">${spans}<span id="${id}-caret"></span></div>
      </div>
    </div>
${o.body}`
  const typing = chars.map((_, n) => `    tl.set("#${id}-c${n}", { opacity: 1 }, ${(0.25 + n * step).toFixed(3)});`).join("\n")
  const script = `    tl.set("#${id}-cam", { scale: 2.8, x: 760, rotationY: 18, rotationZ: -3 }, 0);
    tl.to("#${id}-cam", { x: -620, rotationY: 10, duration: ${typeEnd.toFixed(3)}, ease: "none" }, 0);
    tl.set("#${id}-cam", { scale: 1.12, x: 0, rotationY: -6, rotationZ: -1 }, ${typeEnd.toFixed(3)});
${flash(id, typeEnd, 0.4)}
    tl.to("#${id}-cam", { scale: 1.22, rotationY: -2, duration: ${(seconds - typeEnd).toFixed(3)}, ease: "power2.out" }, ${typeEnd.toFixed(3)});
${typing}
    tl.fromTo("#${id}-stage", { y: -1500 }, { y: 0, duration: 0.2, ease: "power4.out" }, 0);`
  const cues: Cue[] = [{ at: 0, sound: "whoosh" }, ...chars.map((_, n) => n).filter((n) => n % 2 === 0).map((n) => ({ at: 0.25 + n * step, sound: "tick" as const })), { at: typeEnd, sound: "flash" }]
  return { id, seconds, html: scene(id, c, style, body, script), assets: [], cues }
}

export function titleShot(id: string, seconds: number, text: string, sub: string | undefined, c: Canvas): CrimeScene {
  const pn = punches(id, seconds)
  const letters = [...text]
  const spans = letters.map((ch, n) => `<span class="${id}-l" id="${id}-l${n}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")
  const size = Math.min(260, Math.floor((c.width * 1.7) / Math.max(letters.length, 4)))
  const o = overlays(id)
  const style = `    #${id}-stage { position: absolute; inset: 0; perspective: 1600px; }
    #${id}-card { position: absolute; left: 0; width: ${c.width}px; top: ${c.height * 0.38}px; text-align: center; transform-origin: 50% 50%; }
    #${id}-text { position: relative; display: inline-block; font-family: "${look.serif}"; font-size: ${size}px; line-height: 1; color: ${look.ink}; white-space: nowrap; }
    #${id}-text span { position: relative; z-index: 1; }
    #${id}-mark { position: absolute; left: -20px; right: -20px; top: 30%; bottom: 4%; background: ${look.marker}; transform-origin: left center; z-index: 0; }
    .${id}-l { opacity: 0; }
    #${id}-sub { margin-top: 40px; font-family: "${look.sans}"; font-weight: 900; font-size: 38px; letter-spacing: 0.2em; color: ${look.red}; }
${o.style}
${pn.style}`
  const body = `    <div id="${id}-punch" data-layout-allow-overflow>
    <div id="${id}-stage">
      <div id="${id}-card">
        <div id="${id}-text"><div id="${id}-mark"></div>${spans}</div>
        ${sub ? `<div id="${id}-sub">${esc(sub)}</div>` : ""}
      </div>
    </div>
    </div>
${o.body}`
  const flicker = letters.map((_, n) => `    tl.set("#${id}-l${n}", { opacity: 1 }, ${(0.06 + ((n * 37) % letters.length) * 0.02).toFixed(3)});`).join("\n")
  const script = `${flicker}
    tl.fromTo("#${id}-card", { rotationX: 14, rotationY: -10, scale: 1.14 }, { rotationX: 4, rotationY: -3, scale: 1.0, duration: ${seconds.toFixed(2)}, ease: "power2.out" }, 0);
    tl.fromTo("#${id}-mark", { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: "power2.inOut" }, 0.35);
${pn.script}`
  return { id, seconds, html: scene(id, c, style, body, script), assets: [], cues: [{ at: 0.06, sound: "hit" }, ...pn.cues] }
}

export function captionScene(id: string, seconds: number, words: Word[], c: Canvas): Scene {
  const groups: Word[][] = []
  let cur: Word[] = []
  words.forEach((w, n) => {
    cur.push(w)
    const next = words[n + 1]
    if (cur.length >= 3 || /[.,:;?!]$/.test(w.text) || !next || next.start - w.end > 0.18) {
      groups.push(cur)
      cur = []
    }
  })
  const markup: string[] = []
  const lines: string[] = []
  groups.forEach((g, k) => {
    const start = Math.max(0, g[0]!.start - 0.04)
    const end = Math.min((groups[k + 1]?.[0]!.start ?? seconds + 0.04) - 0.05, g[g.length - 1]!.end + 0.25)
    const spans = g.map((w, j) => `<span class="cw" id="${id}-w${k}_${j}">${esc(w.text.replace(/[.,:;]$/, "").toUpperCase())}</span>`).join(" ")
    markup.push(`    <div class="cg" id="${id}-g${k}">${spans}</div>`)
    lines.push(`    tl.fromTo("#${id}-g${k}", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.09, ease: "back.out(2.4)" }, ${start.toFixed(3)});`)
    g.forEach((w, j) => lines.push(`    tl.set("#${id}-w${k}_${j}", { color: "${look.marker}" }, ${w.start.toFixed(3)});`, `    tl.set("#${id}-w${k}_${j}", { color: "#ffffff" }, ${Math.max(w.end, w.start + 0.1).toFixed(3)});`))
    lines.push(`    tl.set("#${id}-g${k}", { opacity: 0 }, ${end.toFixed(3)});`)
  })
  const html = `<template>
  <style>
    #root { position: absolute; inset: 0; overflow: visible; }
    .cg { position: absolute; left: 0; width: 100%; top: ${Math.round(c.height * 0.79)}px; padding: 0 90px; text-align: center; opacity: 0; font-family: "${look.sans}"; font-weight: 900; font-size: 74px; line-height: 1.05; letter-spacing: -0.01em; color: #fff; -webkit-text-stroke: 12px #111; paint-order: stroke fill; text-shadow: 0 8px 24px rgba(0,0,0,0.45); }
    .cw { display: inline-block; }
  </style>
  <div id="root" data-composition-id="${id}" data-width="${c.width}" data-height="${c.height}">
${markup.join("\n")}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${lines.join("\n")}
    window.__timelines["${id}"] = tl;
  </script>
</template>
`
  return { id, seconds, html, assets: [] }
}
