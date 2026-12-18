// Camera curves, per-word framing and the soft subpixel grid are adapted from the Kinahan
// project in matthewdonsemail-lab/listeningkit-templates#14 (MIT, Copyright (c) 2026 ListeningKit).
import { join } from "node:path"
import type { Canvas } from "../build/types"
import { buildProject, renderClip } from "../engines/effectcraft"
import type { Clip, EngineStep } from "../engines/types"
import { captureSearchHome, type SearchHome } from "../gather/web"
import { mustRun } from "../shared/run"
import type { Cue } from "./trueCrime"

const fps = 30
const zoom = 1500
const screenW = 4800
const screenH = 2700
const homeSeconds = 0.9
const holdShare = 0.32

type Word = { from: number; to: number; left: number; right: number }

function words(query: string, stops: number[], minChars: number): Word[] {
  const out: Word[] = []
  for (const m of query.matchAll(/\S+/g)) {
    const from = m.index
    const to = from + m[0].length
    const last = out[out.length - 1]
    if (last && last.to - last.from < minChars) {
      last.to = to
      last.right = stops[to]!
    } else out.push({ from, to, left: stops[from]!, right: stops[to]! })
  }
  return out
}

function offset(yaw: number, pitch: number): [number, number, number] {
  const y = (yaw * Math.PI) / 180
  const p = (pitch * Math.PI) / 180
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)]
}

const u = "var u=Math.max(0,Math.min(1,(time-inPoint)/(outPoint-inPoint)));"
const expoInOut = `${u}var a=3.5,p=((Math.exp(a*(2*u-1))-Math.exp(-a*(2*u-1)))/(Math.exp(a)-Math.exp(-a))+1)/2;`
const settle = `${u}var p=1-Math.pow(1-u,3);`

export function oledSearchSteps(query: string, seconds: number, home: SearchHome, files: { page: string; mask: string }, c: Canvas): { steps: EngineStep[]; cues: Cue[] } {
  const typeEnd = seconds - Math.max(1.2, seconds * holdShare)
  const perChar = (typeEnd - homeSeconds) / query.length
  if (perChar <= 0.02) throw new Error(`oledSearch needs more time: ${query.length} characters in ${seconds} s`)
  const shots = words(query, home.stops, Math.ceil(0.38 / perChar))
  const cx = c.width / 2
  const cy = c.height / 2
  // Screenshot px to the main comp's world: the screen comp sits centred, 1 px to 1 px.
  const worldX = (x: number) => cx + x - home.width / 2
  const worldY = (y: number) => cy + y - home.height / 2
  const textX = home.box.x
  const midY = home.box.y + home.box.height / 2
  const lineX = (x: number) => worldX(textX + x)
  const lineY = worldY(midY)
  const page = files.page.split(/[\\/]/).pop()!
  const mask = files.mask.split(/[\\/]/).pop()!
  const steps: EngineStep[] = []
  const add = (command: string, params: Record<string, unknown> = {}) => steps.push({ command, params })

  add("file.import", { paths: [files.page] })
  add("file.import", { paths: [files.mask] })
  add("comp.new", { name: "screen", width: screenW, height: screenH, duration: seconds, frameRate: fps, background: "#ffffff" })
  add("layer.newSolid", { name: "paper", color: "#ffffff", width: screenW, height: screenH })
  add("layer.addItem", { item: page })
  add("layer.newText", { name: "typed", text: query, justify: "left", font: "Arial", size: home.fontPx, fill: "#202124", position: [(screenW - home.width) / 2 + textX, (screenH - home.height) / 2 + midY + home.fontPx * 0.36] })
  add("prop.setExpression", {
    layer: "typed",
    path: "text/sourceText",
    expression: `// Types the query one character at a time, then blinks the caret.\nvar q=${JSON.stringify(query)},n=Math.max(0,Math.min(q.length,Math.floor((time-${homeSeconds})/${perChar.toFixed(5)})+1)),s="";if(time<${homeSeconds})n=0;for(var i=0;i<n;i++)s+=q.charAt(i);s+(Math.floor(time*2.4)%2==0||time<${typeEnd.toFixed(3)}?"|":"")`,
  })

  add("comp.new", { name: "shot", width: c.width, height: c.height, duration: seconds, frameRate: fps, background: "#0c0d10" })
  add("layer.addItem", { item: "screen" })
  add("layer.setSwitch", { layers: ["screen"], switch: "threeD", value: true })
  add("layer.setSwitch", { layers: ["screen"], switch: "collapse", value: true })
  add("layer.addItem", { item: mask })
  add("layer.setBlendMode", { layers: [mask], mode: "Multiply" })
  add("layer.newAdjustment", { name: "drive" })
  add("effect.apply", { effect: "Levels", layers: ["drive"] })
  add("prop.set", { layer: "drive", path: "effects/#1/inWhite", value: 0.84 })
  add("prop.set", { layer: "drive", path: "effects/#1/gamma", value: 1.6 })
  add("effect.apply", { effect: "Glow", layers: ["drive"] })
  for (const [path, value] of [["threshold", 88], ["radius", 5], ["intensity", 0.22]] as const) add("prop.set", { layer: "drive", path: `effects/#2/${path}`, value })
  add("layer.newAdjustment", { name: "look" })
  add("effect.apply", { effect: "Exposure", layers: ["look"] })

  const cuts: number[] = []
  const cues: Cue[] = [{ at: 0, sound: "whoosh" }]
  const camera = (name: string, from: number, to: number, setup: string, dir: [number, number, number], aperture: number, roll: number, soft = 0.6) => {
    add("layer.newCamera", { name, type: "twoNode", zoom, dof: true, focusDistance: zoom, aperture, position: [cx, cy, -zoom], poi: [cx, cy, 0] })
    add("layer.timing", { layers: [name], in: 0 })
    add("layer.timing", { layers: [name], out: Number(to.toFixed(4)) })
    add("layer.timing", { layers: [name], in: Number(from.toFixed(4)) })
    add("prop.setExpression", { layer: name, path: "transform/poi", expression: `${setup}[x,y,0]` })
    add("prop.setExpression", { layer: name, path: "transform/position", expression: `${setup}[x+d*(${dir[0].toFixed(4)}),y+d*(${dir[1].toFixed(4)}),d*(${dir[2].toFixed(4)})]` })
    add("prop.setExpression", { layer: name, path: "transform/rotation", expression: `// Canted, easing a little toward level.
${u}${roll}*(1-0.3*u)` })
    add("prop.setExpression", { layer: name, path: "cameraOptions/focusDistance", expression: `// Rack focus: soft on the cut, sharp within 10 frames.\n${setup}var r=Math.min(0.333,0.75*(outPoint-inPoint)),k=Math.min(1,(time-inPoint)/r);k=1-Math.pow(1-k,3);d*(1+${soft}*(1-k))` })
    if (from > 0) cuts.push(from)
  }
  const homeX = lineX(150)
  const homeY = lineY + 50
  camera("home", 0, homeSeconds, `// The page at an angle, pushing in.\n${expoInOut}var d=760-170*p,x=${homeX.toFixed(1)}+60*(p-0.5),y=${homeY.toFixed(1)};`, offset(25, -6), 90, -12, 0.12)
  const angles = [[-25, 6], [25, -6], [-25, -8], [25, 6], [-25, 8], [24, -5]] as const
  let from = homeSeconds
  shots.forEach((w, n) => {
    const to = n === shots.length - 1 ? typeEnd : homeSeconds + w.to * perChar
    const [yaw, pitch] = angles[n % angles.length]!
    const width = w.right - w.left
    const d = Math.max(170, (width / 0.66) * (zoom / c.width))
    const pan = (n % 2 === 0 ? -1 : 1) * Math.max(30, width * 0.35)
    camera(`word${n + 1}`, from, to, `${expoInOut}var d=${d.toFixed(1)},x=${lineX((w.left + w.right) / 2).toFixed(1)}+(${pan.toFixed(1)})*(p-0.5),y=${lineY.toFixed(1)};`, offset(yaw, pitch), 50, n % 2 === 0 ? 10 : -10)
    from = to
  })
  const line = home.stops[query.length]!
  const wide = Math.max(620, (line / 0.72) * (zoom / c.width))
  camera("whole", typeEnd, seconds, `// Pulls back to the whole question and keeps drifting.\n${settle}var d=${(wide * 0.82).toFixed(1)}+${(wide * 0.18).toFixed(1)}*p,x=${lineX(line / 2).toFixed(1)}+30*(u-0.5),y=${lineY.toFixed(1)};`, offset(16, -5), 90, -9)
  cuts.sort((a, b) => a - b)
  add("prop.setExpression", {
    layer: "look",
    path: "effects/#1/master/exposure",
    expression: `// Steady, with a 3-frame lift on each cut.\nvar cuts=[${cuts.map((t) => t.toFixed(4)).join(",")}],f=0;for(var i=0;i<cuts.length;i++){var k=(time-cuts[i])/0.1;if(k>=0&&k<1)f=0.35*(1-k)*(1-k)}0.3+f`,
  })
  for (let k = 0; k < query.length; k++) if (query[k] !== " ") cues.push({ at: homeSeconds + k * perChar, sound: "tick" })
  cues.push({ at: typeEnd, sound: "hit" })
  return { steps, cues }
}

export async function oledSearchShot(id: string, seconds: number, query: string, dir: string, c: Canvas): Promise<{ clip: Clip; cues: Cue[] }> {
  const page = join(dir, `${id}-search.png`)
  const mask = join(dir, `${id}-oled.png`)
  const home = await captureSearchHome(page, query)
  await mustRun("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `"color=black:s=${c.width}x${c.height},format=rgb24,geq=r='if(eq(mod(Y,6),5),150,if(eq(floor(mod(X,6)/2),0),255,90))':g='if(eq(mod(Y,6),5),150,if(eq(floor(mod(X,6)/2),1),255,90))':b='if(eq(mod(Y,6),5),150,if(eq(floor(mod(X,6)/2),2),255,90))'"`, "-frames:v", "1", `"${mask}"`], { quiet: true })
  const { steps, cues } = oledSearchSteps(query, seconds, home, { page, mask }, c)
  const project = join(dir, `${id}.ecproj`)
  await buildProject(project, steps)
  const clip = await renderClip(project, "shot", { width: c.width, height: c.height, fps, seconds }, join(dir, `${id}-clip.mp4`))
  return { clip, cues }
}
