import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, extname, join, resolve } from "node:path"
import { captureArticle, capturePage, captureElement, closeBrowser } from "../gather/web"
import { mustRun, say } from "../shared/run"
import { hyperframesVersion, slug, workDir } from "../shared/paths"
import { articleScene, grainScene, photoScene, searchScene, titleScene } from "../shots"
import { clipScene } from "../shots/clip"
import { investigationLook } from "../shots/look"
import { oledSearchShot } from "../shots/oledSearch"
import { articleShot, captionScene, numberShot, photoShot, searchShot, titleShot, type Cue } from "../shots/trueCrime"
import { makeSounds } from "../sound"
import { speak, type Voiceover } from "../voice"
import type { Brief, Canvas, Scene, Shot } from "./types"

const defaultSeconds = { article: 2.6, photo: 2.2, search: 2.6, title: 2.2, number: 2.2, oledSearch: 5 } as const
const builtStyles = ["investigation", "trueCrime", "documentary"]

export function readBrief(file: string): Brief {
  const brief = JSON.parse(readFileSync(file, "utf8")) as Brief
  if (!brief.shots?.length) throw new Error("brief has no shots")
  if (!builtStyles.includes(brief.style)) throw new Error(`style "${brief.style}" isn't built yet (built: ${builtStyles.join(", ")})`)
  return brief
}

async function ffmpeg(args: string[]): Promise<void> {
  await mustRun("ffmpeg", ["-v", "error", "-y", ...args], { quiet: true })
}

async function pixelate(src: string, out: string): Promise<void> {
  await ffmpeg(["-i", `"${src}"`, "-vf", `"scale=iw/10:-2:flags=area,scale=iw*10:-2:flags=neighbor"`, `"${out}"`])
}

async function soften(src: string, out: string): Promise<void> {
  await ffmpeg(["-i", `"${src}"`, "-vf", `"gblur=sigma=18"`, `"${out}"`])
}

function timings(brief: Brief, voice?: Voiceover): number[] {
  if (!voice) return brief.shots.map((s) => s.seconds ?? defaultSeconds[s.kind])
  return brief.shots.map((_, i) => {
    const start = i === 0 ? 0 : voice.lineStarts[i]!
    const end = i + 1 < brief.shots.length ? voice.lineStarts[i + 1]! : voice.seconds + 1.1
    return Math.round(Math.max(0.8, end - start) * 1000) / 1000
  })
}

export async function build(brief: Brief, name?: string): Promise<string> {
  const c: Canvas = { width: brief.width ?? 1080, height: brief.height ?? 1920 }
  const project = join(workDir, "projects", name ?? slug(brief.title))
  const assets = join(project, "assets")
  const comps = join(project, "compositions")
  mkdirSync(assets, { recursive: true })
  mkdirSync(comps, { recursive: true })
  const crime = brief.style === "trueCrime" || brief.style === "documentary"
  const look = investigationLook
  const lines = brief.shots.map((s) => s.line ?? "")
  const voice = crime && lines.every((l) => l.trim()) ? await speak(lines, assets, brief.voice) : undefined
  if (crime && !voice && lines.some((l) => l.trim())) say("some shots have no line, so there's no voiceover; give every shot a line")
  const seconds = timings(brief, voice)
  const scenes: Scene[] = []
  const cues: Cue[] = []
  let clock = 0
  try {
    for (const [i, shot] of brief.shots.entries()) {
      const id = `s${i + 1}`
      const length = seconds[i]!
      say(`shot ${i + 1}/${brief.shots.length}: ${shot.kind} (${length.toFixed(2)} s)`)
      const made = await makeShot(shot, id, i, length, assets, crime, look, c)
      for (const cue of made.cues ?? []) cues.push({ at: clock + cue.at, sound: cue.sound })
      clock += length
      scenes.push(made)
    }
  } finally {
    await closeBrowser()
  }
  const total = Math.round(scenes.reduce((a, s) => a + s.seconds, 0) * 1000) / 1000
  const extras: Scene[] = []
  if (!crime) extras.push(grainScene("grain", total, c))
  if (voice) extras.push(captionScene("captions", total, voice.words, c))
  for (const s of [...scenes, ...extras]) writeFileSync(join(comps, `${s.id}.html`), s.html)
  let at = 0
  const hosts = scenes.map((s, k) => {
    const line = `      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${at.toFixed(3)}" data-duration="${s.seconds}" data-track-index="1" data-track-kind="graphics" data-width="${c.width}" data-height="${c.height}" style="z-index:${k + 1}"></div>`
    at += s.seconds
    return line
  })
  extras.forEach((s, k) => hosts.push(`      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="0" data-duration="${total}" data-track-index="${3 + k}" data-track-kind="${s.id === "captions" ? "captions" : "graphics"}" data-width="${c.width}" data-height="${c.height}" style="z-index:${scenes.length + 2 + k}"></div>`))
  const audio: string[] = []
  if (crime) {
    const sfx = await makeSounds(assets, total, brief.musicPrompt)
    const bedVolume = sfx.bedIsMusic ? (voice ? 0.3 : 0.8) : voice ? 0.55 : 0.9
    audio.push(`      <audio id="bed" src="${sfx.bed}" data-start="0" data-duration="${total}" data-volume="${bedVolume}" data-fade-in="0.4" data-fade-out="1.2" data-track-index="8"></audio>`)
    const volume = { whoosh: 0.55, hit: 0.85, tick: 0.35, flash: 0.45, stamp: 1 } as const
    cues.forEach((cue, n) => audio.push(`      <audio id="sfx${n}" src="${sfx[cue.sound]}" data-start="${Math.max(0, cue.at - (cue.sound === "whoosh" ? 0.12 : 0)).toFixed(3)}" data-volume="${volume[cue.sound]}" data-track-index="${20 + n}"></audio>`))
  }
  if (voice) audio.push(`      <audio id="voice" src="assets/${basename(voice.file)}" data-start="0.15" data-volume="1.6" data-track-index="7"></audio>`)
  if (brief.music && existsSync(brief.music)) {
    const file = `music${extname(brief.music)}`
    copyFileSync(resolve(brief.music), join(assets, file))
    audio.push(`      <audio id="music" src="assets/${file}" data-start="0" data-duration="${total}" data-volume="${voice ? 0.35 : 0.8}" data-fade-in="0.3" data-fade-out="1.2" data-track-index="12"></audio>`)
  }
  const ground = crime ? "#efece6" : look.ground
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
      html, body { width: ${c.width}px; height: ${c.height}px; overflow: hidden; background: ${ground}; }
      #root { position: relative; width: 100%; height: 100%; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${c.width}" data-height="${c.height}">
${hosts.join("\n")}
${audio.join("\n")}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`,
  )
  writeFileSync(
    join(project, "package.json"),
    JSON.stringify({ name: basename(project).toLowerCase(), private: true, type: "module", scripts: { dev: `npx --yes hyperframes@${hyperframesVersion} preview`, check: `npx --yes hyperframes@${hyperframesVersion} check`, render: `npx --yes hyperframes@${hyperframesVersion} render` } }, null, 2),
  )
  writeFileSync(join(project, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }, null, 2))
  writeFileSync(join(project, "brief.json"), JSON.stringify(brief, null, 2))
  say(`project ready: ${project} (${scenes.length} shots, ${total} s${voice ? ", voiceover" : ""})`)
  return project
}

async function makeShot(shot: Shot, id: string, i: number, length: number, assets: string, crime: boolean, look: typeof investigationLook, c: Canvas): Promise<Scene & { cues?: Cue[] }> {
  if (shot.kind === "article") {
    const file = `${id}-page.png`
    if (crime) {
      const cap = await captureArticle(shot.url, join(assets, file), shot.highlight)
      await soften(join(assets, file), join(assets, `${id}-blur.png`))
      return articleShot(id, length, cap, `assets/${file}`, `assets/${id}-blur.png`, c, shot.stamp)
    }
    const cap = await capturePage(shot.url, join(assets, file), shot.highlight)
    return articleScene(id, i, length, cap, `assets/${file}`, look, c)
  }
  if (shot.kind === "photo") {
    const file = `${id}-photo${shot.image ? extname(shot.image) : ".png"}`
    if (shot.image) copyFileSync(resolve(shot.image), join(assets, file))
    else if (shot.url) await captureElement(shot.url, join(assets, file), shot.selector)
    else throw new Error(`photo shot ${i + 1} needs url or image`)
    const px = `${id}-px.png`
    await pixelate(join(assets, file), join(assets, px))
    const focus = shot.focus ?? { x: 0.5, y: 0.38 }
    return crime ? photoShot(id, length, `assets/${file}`, `assets/${px}`, focus, c, shot.stamp) : photoScene(id, i, length, `assets/${file}`, `assets/${px}`, focus, look, c)
  }
  if (shot.kind === "oledSearch") {
    const { clip, cues } = await oledSearchShot(id, length, shot.query, assets, c)
    return { ...clipScene(id, clip, `assets/${basename(clip.file)}`, c), cues }
  }
  if (shot.kind === "search") return crime ? searchShot(id, length, shot.query, c) : searchScene(id, i, length, shot.query, look, c)
  if (shot.kind === "number") {
    if (!crime) throw new Error("number shots are trueCrime only for now")
    return numberShot(id, length, shot.value, shot.prefix ?? "", shot.label, c, shot.plain)
  }
  return crime ? titleShot(id, length, shot.text, shot.sub, c) : titleScene(id, i, length, shot.text, shot.sub, look, c)
}
