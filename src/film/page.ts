import type { Look } from "../look"
import type { Film, FilmShot, Size, When } from "./types"

const f2 = (n: number) => n.toFixed(2)
const f3 = (n: number) => n.toFixed(3)
const f0 = (n: number) => n.toFixed(0)
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;")

/** `cut(shot, src, seconds, range)` returns the asset name of a clip trimmed (and slowed) to fit. */
export function filmPage(film: Film, at: (w: When) => number, total: number, look: Look, cut: (id: string, src: string, seconds: number, range?: [number, number]) => string): string {
  const { width: W, height: H, bar: BAR } = look
  const z = look.sizes
  const blocks: string[] = []
  const js: string[] = []
  let depth = 10
  const nz = () => ++depth
  const chars = (id: string, text: string) => [...text].map((c, i) => `<span class="ch" id="${id}c${i}">${c === " " ? "&nbsp;" : esc(c)}</span>`).join("")
  const typeOn = (id: string, text: string, from: number, seconds: number) => {
    const n = [...text].length
    const step = seconds / Math.max(n, 1)
    js.push(Array.from({ length: n }, (_, i) => `tl.set("#${id}c${i}",{opacity:1},${f3(from + i * step)});`).join("\n"))
  }
  const caret = (id: string, a: number, b: number) => {
    let on = true
    for (let t = a; t < b - 0.05; t += look.typing.caretBlink) {
      js.push(`tl.set("#${id}",{opacity:${on ? 1 : 0}},${f2(t)});`)
      on = !on
    }
  }
  const layer = (id: string, a: number, b: number, inner: string, clear = false) =>
    blocks.push(`<div id="${id}" class="clip layer${clear ? " clear" : ""}" data-start="${f3(a)}" data-duration="${f3(b - a)}" data-track-index="1" style="z-index:${nz()}">${inner}</div>`)
  const scrim = (over?: boolean) => (over ? '<div class="scrim"></div>' : "")

  const draw = (s: FilmShot): void => {
    const a = at(s.from)
    const b = at(s.to)
    if (!(b > a)) throw new Error(`shot ${s.id} ends before it starts (${a} to ${b})`)
    const { id } = s
    switch (s.kind) {
      case "archive": {
        const clip = cut(id, s.src, b - a, s.range)
        const [s0, s1] = s.scale ?? look.camera.archive
        const [x0, x1] = s.pan ?? [0, 0]
        blocks.push(`<div class="cam" id="${id}cam" style="z-index:${nz()}"><video id="${id}" class="clip fill" src="assets/${clip}" data-start="${f3(a)}" data-duration="${f3(b - a)}" data-track-index="1" muted playsinline></video></div>`)
        js.push(`tl.fromTo("#${id}cam",{scale:${s0},x:${x0}},{scale:${s1},x:${x1},duration:${f3(b - a)},ease:"none"},${f3(a)});`)
        if (s.fadeIn) js.push(`tl.fromTo("#${id}cam",{opacity:0},{opacity:1,duration:${s.fadeIn},ease:"power1.out"},${f3(a)});`)
        return
      }
      case "photo": {
        const [ox, oy] = s.focus ?? [50, 50]
        const [s0, s1] = s.scale ?? look.camera.photo
        const [x0, x1] = s.pan ?? [0, 0]
        layer(id, a, b, `<img id="${id}i" class="fill" src="assets/${s.src}" style="object-position:${ox}% ${oy}%;transform-origin:${ox}% ${oy}%">`)
        js.push(`tl.fromTo("#${id}i",{scale:${s0},x:${x0}},{scale:${s1},x:${x1},duration:${f3(b - a)},ease:"none"},${f3(a)});`)
        if (s.fadeOut) js.push(`tl.to("#${id}i",{opacity:0,duration:${s.fadeOut},ease:"power1.in"},${f3(b - s.fadeOut)});`)
        return
      }
      case "type": {
        const delay = s.delay ?? look.typing.delay
        layer(id, a, b, `${scrim(s.over)}<div class="type ${s.size ?? "small"}">${chars(id, s.text)}<span class="caret" id="${id}k"></span></div>`, s.over)
        const want = s.typeIn ?? Math.min(look.typing.max, look.typing.perChar * [...s.text].length + look.typing.lead)
        typeOn(id, s.text, a + delay, Math.max(0.25, Math.min(want, b - a - delay - look.holdAfterTyping)))
        caret(`${id}k`, a, b)
        return
      }
      case "lines": {
        const gap = s.gap ?? 0.5
        const size: Size = s.size ?? "small"
        layer(id, a, b, `${scrim(s.over)}<div class="type ${size} stack">${s.rows.map((r, k) => `<div class="row">${chars(`${id}r${k}`, r)}</div>`).join("")}</div>`, s.over)
        const wants = s.rows.map((r) => Math.min(1.6, 0.045 * [...r].length + 0.2))
        const budget = Math.max(0.6, b - a - 0.1 - look.holdAfterTyping)
        const scale = Math.min(1, budget / (wants.reduce((x, y) => x + y, 0) + gap * (s.rows.length - 1)))
        let t = a + 0.1
        s.rows.forEach((r, k) => {
          typeOn(`${id}r${k}`, r, t, wants[k]! * scale)
          t += (wants[k]! + gap) * scale
        })
        return
      }
      case "paper": {
        const r = s.highlight
        const cx = r.x + r.width / 2
        const cy = r.y + r.height / 2
        layer(id, a, b, `<div class="pivot"><div id="${id}p" class="plate" style="width:${s.width}px;height:${s.height}px;transform-origin:${f0(cx)}px ${f0(cy)}px;left:${f0(-cx)}px;top:${f0(-cy)}px"><img src="assets/${s.src}" style="width:100%;height:100%"><div id="${id}g" class="glow" style="left:${f0(r.x - 14)}px;top:${f0(r.y - 8)}px;width:${f0(r.width + 28)}px;height:${f0(r.height + 16)}px"></div></div></div><div class="vigHard"></div>`)
        js.push(`tl.fromTo("#${id}p",{scale:1.1,rotationX:18,rotationZ:-4},{scale:2.1,rotationX:8,rotationZ:-2,duration:${f3(b - a)},ease:"power1.inOut"},${f3(a)});`)
        js.push(`tl.fromTo("#${id}g",{opacity:0},{opacity:1,duration:0.8,ease:"power2.out"},${f3(a + 0.6)});`)
        return
      }
      case "neural": {
        const counts = [5, 8, 8, 6, 3]
        const nodes = counts.flatMap((n, k) => Array.from({ length: n }, (_, j) => ({ k, x: W * (0.18 + 0.16 * k), y: H / 2 + (j - (n - 1) / 2) * 92 })))
        const edges = nodes.flatMap((p) => nodes.filter((q) => q.k === p.k + 1).map((q) => [p, q] as const))
        const svg = [`<svg class="fill" viewBox="0 0 ${W} ${H}">`]
        edges.forEach(([p, q], n) => svg.push(`<line id="${id}e${n}" x1="${f0(p.x)}" y1="${f0(p.y)}" x2="${f0(q.x)}" y2="${f0(q.y)}" stroke="${look.colors.neural}" stroke-width="1.2" opacity="0.08"/>`))
        nodes.forEach((p, n) => svg.push(`<circle id="${id}n${n}" cx="${f0(p.x)}" cy="${f0(p.y)}" r="13" fill="#0b0f16" stroke="${look.colors.neural}" stroke-width="2" opacity="0.35"/>`))
        layer(id, a, b, svg.join("") + "</svg>")
        let t = a + 0.3
        for (let round = 0; round < (s.bright ? 2 : 1); round++)
          for (let k = 0; k < counts.length; k++) {
            nodes.forEach((p, n) => {
              if (p.k === k) js.push(`tl.to("#${id}n${n}",{opacity:1,fill:"#cfe1ff",duration:0.15},${f3(t)});tl.to("#${id}n${n}",{fill:"#0b0f16",opacity:0.6,duration:0.5},${f3(t + 0.25)});`)
            })
            edges.forEach(([p], n) => {
              if (p.k === k) js.push(`tl.to("#${id}e${n}",{opacity:${s.bright ? 0.55 : 0.35},duration:0.15},${f3(t + 0.1)});tl.to("#${id}e${n}",{opacity:0.12,duration:0.6},${f3(t + 0.35)});`)
            })
            t += s.bright ? 0.32 : 0.55
          }
        js.push(`tl.fromTo("#${id}",{scale:1},{scale:1.08,duration:${f3(b - a)},ease:"none"},${f3(a)});`)
        return
      }
      case "attention": {
        const words = s.text.split(/\s+/)
        const xs = words.map((_, i) => W * 0.1 + i * ((W * 0.8) / (words.length - 1)))
        const y = H * 0.62
        const svg = [`<svg class="fill" viewBox="0 0 ${W} ${H}">`]
        let arcs = 0
        words.forEach((_, i) =>
          words.forEach((_, j) => {
            if (i >= j) return
            const h = 60 + (j - i) * 52
            svg.push(`<path id="${id}a${arcs++}" d="M${f0(xs[i]!)},${y - 40} Q${f0((xs[i]! + xs[j]!) / 2)},${y - 40 - h * 2} ${f0(xs[j]!)},${y - 40}" fill="none" stroke="${look.colors.attention}" stroke-width="2" opacity="0"/>`)
          }),
        )
        words.forEach((w, i) => svg.push(`<text id="${id}w${i}" x="${f0(xs[i]!)}" y="${f0(y)}" text-anchor="middle" font-family="${look.mono}" font-size="38" fill="${look.ink}" opacity="0">${esc(w)}</text>`))
        layer(id, a, b, svg.join("") + "</svg>")
        words.forEach((_, i) => js.push(`tl.to("#${id}w${i}",{opacity:1,duration:0.2},${f3(a + 0.1 + i * 0.12)});`))
        const span = Math.max(0.5, b - a - 1.6)
        for (let n = 0; n < arcs; n++) {
          const t = a + 1 + (span * n) / arcs
          js.push(`tl.to("#${id}a${n}",{opacity:0.75,duration:0.25},${f3(t)});tl.to("#${id}a${n}",{opacity:0.3,duration:0.8},${f3(t + 0.3)});`)
        }
        return
      }
      case "dots": {
        const n = s.count ?? 4200
        layer(id, a, b, `<canvas id="${id}c" class="fill" width="${W}" height="${H}"></canvas>`)
        js.push(`(function(){const c=document.getElementById("${id}c"),x=c.getContext("2d");let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;const pts=[];for(let i=0;i<${n};i++)pts.push([r()*${W},${BAR}+r()*${H - 2 * BAR},1.0+r()*2.4]);const st={p:0};const draw=()=>{x.clearRect(0,0,${W},${H});const n=Math.floor(st.p*${n});x.fillStyle="${look.ink}";for(let i=0;i<n;i++){x.globalAlpha=0.55+0.45*((i*13)%7)/7;x.beginPath();x.arc(pts[i][0],pts[i][1],pts[i][2],0,6.283);x.fill();}};tl.to(st,{p:1,duration:${f3(b - a - 0.6)},ease:"power1.in",onUpdate:draw},${f3(a + 0.2)});})();`)
        return
      }
      case "counter": {
        layer(id, a, b, `<div class="type huge2" id="${id}n">0</div><div class="type label">${esc(s.label)}</div>`)
        js.push(`(function(){const o={v:0};tl.to(o,{v:${s.value},duration:${f2(Math.min(2.2, b - a - 0.4))},ease:"power3.out",onUpdate:()=>{document.getElementById("${id}n").textContent=Math.round(o.v).toLocaleString("en-US");}},${f3(a + 0.1)});})();`)
        return
      }
      case "chat": {
        layer(id, a, b, `<div class="chat"><div class="msg user" id="${id}u">${esc(s.question)}</div><div class="msg ai">${chars(`${id}x`, s.answer)}<span class="caret" id="${id}k"></span></div></div>`)
        js.push(`tl.fromTo("#${id}u",{opacity:0,y:20},{opacity:1,y:0,duration:0.3,ease:"power2.out"},${f3(a + 0.15)});`)
        typeOn(`${id}x`, s.answer, a + 0.9, Math.min(b - a - 1.3, 0.055 * [...s.answer].length))
        caret(`${id}k`, a, b)
        return
      }
      case "backdrop":
        blocks.push(`<video id="${id}" class="clip fill" src="assets/${cut(id, s.src, b - a)}" data-start="${f2(a)}" data-duration="${f2(b - a)}" data-track-index="0" muted playsinline style="z-index:2"></video>`)
        blocks.push(`<div id="${id}Fade" class="clip fill black" data-start="${f2(a)}" data-duration="${f2(b - a)}" data-track-index="2" style="z-index:3"></div>`)
        js.push(`tl.fromTo("#${id}Fade",{opacity:1},{opacity:0,duration:${s.fadeIn},ease:"power1.out"},${f2(a)});tl.to("#${id}Fade",{opacity:1,duration:${s.fadeOut},ease:"power1.in"},${s.fadeOutAt});`)
        return
      case "black":
        blocks.push(`<div id="${id}" class="clip layer black" data-start="${f3(a)}" data-duration="${f3(b - a)}" data-track-index="1" style="z-index:${nz()}"></div>`)
        return
      default:
        throw new Error(`unknown shot kind ${(s as { kind: string }).kind}`)
    }
  }
  film.shots.forEach(draw)
  const grain = Array.from({ length: Math.trunc(total * look.grainFps) }, (_, k) => `tl.set("#turb",{attr:{seed:${(k * 7) % 97}}},${f3(k / look.grainFps)});`).join("")
  return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=${W}, height=${H}">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${look.ground}}
#root{position:relative;width:100%;height:100%;background:${look.ground}}
.fill{position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover}
.black{background:#000}
.layer{position:absolute;inset:0;overflow:hidden;background:${look.ground}}
.cam{position:absolute;inset:0}
.type{position:absolute;left:0;width:100%;text-align:center;font-family:"${look.mono}";color:${look.ink};letter-spacing:${look.letterSpacing}}
.small{top:${H / 2 + z.small.top}px;font-size:${z.small.size}px}
.lower{top:${H - BAR + z.lower.top}px;font-size:${z.lower.size}px}
.clear{background:transparent!important}
.scrim{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0.72) 0%,rgba(0,0,0,0.55) 60%,rgba(0,0,0,0.35) 100%)}
.mid{top:${H / 2 + z.mid.top}px;font-size:${z.mid.size}px}
.big{top:${H / 2 + z.big.top}px;font-size:${z.big.size}px}
.huge{top:${H / 2 + z.huge.top}px;font-size:${z.huge.size}px;letter-spacing:0.08em}
.huge2{top:${H / 2 + z.huge2.top}px;font-size:${z.huge2.size}px;letter-spacing:0.04em}
.title{top:${H / 2 + z.title.top}px;font-size:${z.title.size}px;letter-spacing:0.5em}
.label{top:${H / 2 + z.label.top}px;font-size:${z.label.size}px;letter-spacing:0.3em;color:${look.dim}}
.stack{top:auto;bottom:auto;display:flex;flex-direction:column;justify-content:center;height:${H}px;top:0;line-height:1.6}
.row{min-height:1.6em}
.ch{opacity:0}
.caret{display:inline-block;width:0.55em;height:0.95em;margin-left:0.08em;background:${look.ink};vertical-align:-0.12em;opacity:0}
.chat{position:absolute;left:50%;top:50%;width:900px;transform:translate(-50%,-50%);font-family:"${look.sans}";font-size:34px;line-height:1.45}
.msg{padding:22px 28px;border-radius:22px;margin:18px 0;max-width:80%}
.user{margin-left:auto;background:${look.colors.userBubble};color:${look.colors.userInk};opacity:0;width:fit-content}
.ai{color:${look.ink}}
.pivot{position:absolute;left:${W / 2}px;top:${H / 2}px;width:0;height:0;perspective:1800px}
.plate{position:absolute;background:#fff}
.glow{position:absolute;background:${look.colors.glow};mix-blend-mode:multiply;box-shadow:0 0 40px ${look.colors.glowShadow}}
.vigHard{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 30%,rgba(0,0,0,0.85) 85%);pointer-events:none}
#bars div{position:absolute;left:0;width:${W}px;height:${BAR}px;background:#000}
#grain{position:absolute;inset:0;width:100%;height:100%;opacity:${look.grain};mix-blend-mode:screen;pointer-events:none}
#vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,${look.vignette}) 100%);pointer-events:none}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${W}" data-height="${H}">
${blocks.join("\n")}
<svg id="grain" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="z-index:900" data-layout-ignore><filter id="gf"><feTurbulence id="turb" type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#gf)"/></svg>
<div id="vig" style="z-index:901" data-layout-ignore></div>
<div id="bars" style="position:absolute;inset:0;z-index:902;pointer-events:none" data-layout-ignore><div style="top:0"></div><div style="top:${H - BAR}px"></div></div>
<audio id="audio" src="assets/master.wav" data-start="0" data-volume="1" data-track-index="5"></audio>
</div>
<script>
window.__timelines=window.__timelines||{};
const tl=gsap.timeline({paused:true});
${js.join("\n")}
${grain}
tl.set({},{},${total});
window.__timelines["main"]=tl;
</script></body></html>`
}
