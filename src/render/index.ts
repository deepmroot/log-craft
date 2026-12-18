import { mkdirSync } from "node:fs"
import { basename, join } from "node:path"
import { mustRun, run, say } from "../shared/run"
import { hyperframesVersion, repoRoot } from "../shared/paths"

const hf = ["--yes", `hyperframes@${hyperframesVersion}`]

export async function check(project: string): Promise<boolean> {
  say("checking the project (hyperframes check)")
  const result = await run("npx", [...hf, "check", `"${project}"`])
  return result.code === 0
}

export async function render(project: string, quality: "draft" | "looks" | "delivery" = "looks", workers = "2"): Promise<string> {
  const outDir = join(repoRoot, "out")
  mkdirSync(outDir, { recursive: true })
  const out = join(outDir, `${basename(project)}.mp4`)
  say(`rendering ${basename(project)} (${quality}, ${workers} workers)`)
  await mustRun("npx", [...hf, "render", `"${project}"`, "-o", `"${out}"`, "-q", quality, "-w", workers])
  say(`rendered: ${out}`)
  return out
}

export async function sheet(video: string): Promise<string> {
  const out = video.replace(/\.mp4$/, "-sheet.png")
  await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${video}"`, "-vf", `"fps=2,scale=270:-2,tile=8x5"`, "-frames:v", "1", `"${out}"`], { quiet: true })
  say(`contact sheet: ${out}`)
  return out
}

export const defaultGrade = "format=rgb24,rgbashift=rh=-3:bh=3,format=yuv420p,unsharp=5:5:0.7,eq=contrast=1.07:saturation=1.14:gamma=0.98,noise=alls=10:allf=t+u,vignette=PI/6"

export async function finish(video: string, grade = defaultGrade): Promise<string> {
  const out = video.replace(/\.mp4$/, "-final.mp4")
  say("finishing: grain, colour fringe, sharpen, contrast")
  await mustRun(
    "ffmpeg",
    ["-v", "error", "-y", "-i", `"${video}"`, "-vf", `"${grade}"`, "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", `"${out}"`],
    { quiet: true },
  )
  say(`finished: ${out}`)
  return out
}
