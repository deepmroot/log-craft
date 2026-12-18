import { mkdirSync, writeFileSync, existsSync } from "node:fs"
import { basename, extname, join } from "node:path"
import { mustRun, run, say } from "../shared/run"
import { stylesDir, workDir, slug } from "../shared/paths"

export type Analysis = {
  source: string
  durationSeconds: number
  width: number
  height: number
  aspect: "vertical" | "square" | "horizontal"
  hasAudio: boolean
  cuts: number[]
  cutsPerSecond: number
  averageShotSeconds: number
  pacing: "frantic" | "fast" | "medium" | "slow" | "still"
  sheet: string
}

async function probe(file: string) {
  const { stdout } = await mustRun(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", `"${file}"`],
    { quiet: true },
  )
  const json = JSON.parse(stdout) as { format: { duration: string }; streams: { codec_type: string; width?: number; height?: number }[] }
  const video = json.streams.find((s) => s.codec_type === "video")
  return {
    duration: Number(json.format.duration),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    hasAudio: json.streams.some((s) => s.codec_type === "audio"),
  }
}

async function detectCuts(file: string, threshold: number, limitSeconds: number): Promise<number[]> {
  const { stderr } = await run(
    "ffmpeg",
    ["-hide_banner", "-t", String(limitSeconds), "-i", `"${file}"`, "-vf", `"select='gt(scene,${threshold})',showinfo"`, "-an", "-f", "null", "-"],
    { quiet: true },
  )
  const times = [...stderr.matchAll(/pts_time:([0-9.]+)/g)].map((m) => Number(m[1]))
  const merged: number[] = []
  for (const t of times) if (!merged.length || t - merged[merged.length - 1]! > 0.12) merged.push(Math.round(t * 1000) / 1000)
  return merged
}

function pacingOf(cutsPerSecond: number): Analysis["pacing"] {
  if (cutsPerSecond >= 1.5) return "frantic"
  if (cutsPerSecond >= 0.6) return "fast"
  if (cutsPerSecond >= 0.25) return "medium"
  if (cutsPerSecond >= 0.05) return "slow"
  return "still"
}

export async function analyse(file: string, outDir: string, maxSeconds = 180): Promise<Analysis> {
  if (!existsSync(file)) throw new Error(`no such video: ${file}`)
  mkdirSync(outDir, { recursive: true })
  say(`probing ${basename(file)}`)
  const p = await probe(file)
  const limit = Math.min(p.duration, maxSeconds)
  say(`finding cuts in the first ${Math.round(limit)} s`)
  const cuts = await detectCuts(file, 0.3, limit)
  const cutsPerSecond = cuts.length / Math.max(limit, 1)
  const sheet = join(outDir, "sheet.png")
  const fps = (24 / Math.max(limit, 1)).toFixed(4)
  say("building the frame sheet (24 frames)")
  await mustRun(
    "ffmpeg",
    ["-v", "error", "-y", "-t", String(limit), "-i", `"${file}"`, "-vf", `"fps=${fps},scale=320:-2,tile=6x4"`, "-frames:v", "1", `"${sheet}"`],
    { quiet: true },
  )
  const ratio = p.width / Math.max(p.height, 1)
  const analysis: Analysis = {
    source: file,
    durationSeconds: Math.round(p.duration * 100) / 100,
    width: p.width,
    height: p.height,
    aspect: ratio < 0.9 ? "vertical" : ratio > 1.1 ? "horizontal" : "square",
    hasAudio: p.hasAudio,
    cuts,
    cutsPerSecond: Math.round(cutsPerSecond * 100) / 100,
    averageShotSeconds: Math.round((limit / (cuts.length + 1)) * 100) / 100,
    pacing: pacingOf(cutsPerSecond),
    sheet,
  }
  writeFileSync(join(outDir, "analysis.json"), JSON.stringify(analysis, null, 2))
  return analysis
}

export async function remix(file: string, name?: string): Promise<{ style: string; analysis: Analysis }> {
  const style = name ?? slug(basename(file, extname(file)))
  const out = join(workDir, "remix", style)
  const analysis = await analyse(file, out)
  const dir = join(stylesDir, style)
  mkdirSync(dir, { recursive: true })
  const recipe = join(dir, "style.json")
  if (!existsSync(recipe)) {
    writeFileSync(
      recipe,
      JSON.stringify(
        {
          name: style,
          status: "draft",
          reference: file,
          aspect: analysis.aspect,
          pacing: analysis.pacing,
          averageShotSeconds: analysis.averageShotSeconds,
          moves: [],
          look: { grain: false, grade: "", palette: [] },
          notes: "Fill moves and look by watching the reference and its sheet (work/remix/<style>/sheet.png).",
        },
        null,
        2,
      ),
    )
  }
  say(`style draft: ${recipe}`)
  return { style, analysis }
}
