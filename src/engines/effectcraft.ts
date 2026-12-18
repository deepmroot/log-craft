import { spawn } from "node:child_process"
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { repoRoot } from "../shared/paths"
import { mustRun, say } from "../shared/run"
import { effectcraftPath } from "../setup/tools"
import type { Clip, EngineStep } from "./types"


// Pieces keep memory flat on long renders; one process per piece, one at a time.
const pieceSeconds = 3

export function cliPath(): string {
  const path = effectcraftPath()
  if (!existsSync(path)) throw new Error(`EffectCraft CLI not found at ${path}; run: log-craft setup effectcraft (or set EFFECTCRAFT_CLI)`)
  return path
}

function cli(args: string[]): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(cliPath(), args, { shell: false })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (d) => (stdout += d))
    child.stderr.on("data", (d) => (stderr += d))
    child.on("error", fail)
    child.on("close", (code) => (code === 0 ? done(stdout) : fail(new Error(`effectcraft ${args[0]} exited ${code}: ${(stderr || stdout).trim().slice(-600)}`))))
  })
}

export async function version(): Promise<string> {
  return (await cli(["--version"])).trim().replace("effectcraft-cli", "effectcraft")
}

/** Runs the steps in order and saves the result as `project`. */
export async function buildProject(project: string, steps: EngineStep[]): Promise<void> {
  mkdirSync(dirname(project), { recursive: true })
  const file = project.replace(/\.ecproj$/, ".steps.json")
  writeFileSync(file, JSON.stringify([{ command: "file.newProject", params: {} }, ...steps, { command: "file.saveAs", params: { path: project } }], null, 1))
  await cli(["run", "--commands", file])
}

async function frameCount(file: string): Promise<number> {
  const { stdout } = await mustRun("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", `"${file}"`], { quiet: true })
  return Number(stdout.trim().split(/[\s,]/)[0])
}

/** Renders a comp to H.264 in pieces, joins them and checks the frame count. */
export async function renderClip(project: string, comp: string, size: { width: number; height: number; fps: number; seconds: number }, out: string): Promise<Clip> {
  const total = Math.round(size.seconds * size.fps)
  const perPiece = pieceSeconds * size.fps
  const pieces: string[] = []
  const started = Date.now()
  for (let from = 0; from < total; from += perPiece) {
    const to = Math.min(total, from + perPiece)
    const piece = out.replace(/\.mp4$/, `.piece${pieces.length}.mp4`)
    await cli(["render", project, "--comp", comp, "--out", piece, "--format", "h264", "--bitrate", "40000", "--audio", "off", "--start", (from / size.fps).toFixed(6), "--end", (to / size.fps).toFixed(6)])
    const got = await frameCount(piece)
    if (got !== to - from) throw new Error(`effectcraft rendered ${got} frames for ${comp} ${from}-${to}, expected ${to - from}`)
    pieces.push(piece)
  }
  const inputs = pieces.flatMap((p) => ["-i", `"${p}"`])
  const join = `${pieces.map((_, n) => `[${n}:v]fps=${size.fps},setpts=N/${size.fps}/TB[p${n}]`).join(";")};${pieces.map((_, n) => `[p${n}]`).join("")}concat=n=${pieces.length}:v=1:a=0[v]`
  await mustRun("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", `"${join}"`, "-map", `"[v]"`, "-c:v", "libx264", "-crf", "14", "-g", String(size.fps), "-keyint_min", String(size.fps), "-pix_fmt", "yuv420p", "-movflags", "+faststart", `"${out}"`], { quiet: true })
  const got = await frameCount(out)
  if (got !== total) throw new Error(`joined clip has ${got} frames, expected ${total}`)
  for (const p of pieces) rmSync(p)
  say(`effectcraft: ${comp}, ${total} frames in ${((Date.now() - started) / 1000).toFixed(1)} s`)
  return { file: out, seconds: size.seconds, width: size.width, height: size.height, fps: size.fps, engine: await version() }
}
