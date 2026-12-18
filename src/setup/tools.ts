// Everything log-craft runs lives in tools/ inside the repo (gitignored), put there by `log-craft setup`: a Python
// venv with the vision and audio packages, the depth and face models, ffmpeg, Blender, EffectCraft, Node and log-cli.
// `useTools()` puts those folders first on PATH, so every spawn (ffmpeg, python, blender, yt-dlp, npx) finds the
// bundled copy before anything installed on the machine. An env var (BLENDER, EFFECTCRAFT_CLI) still wins.
import { existsSync, readdirSync } from "node:fs"
import { delimiter, join } from "node:path"
import { repoRoot } from "../shared/paths"

export const toolsDir = join(repoRoot, "tools")
export const windows = process.platform === "win32"
const exe = (name: string) => (windows ? `${name}.exe` : name)

export const tools = {
  uv: join(toolsDir, "uv", exe("uv")),
  python: join(toolsDir, "python", windows ? "Scripts" : "bin", exe("python")),
  pythonBin: join(toolsDir, "python", windows ? "Scripts" : "bin"),
  models: join(toolsDir, "models"),
  depthModel: join(toolsDir, "models", "depthAnythingV2Small.onnx"),
  faceModel: join(toolsDir, "models", "faceLandmarker.task"),
  kokoroModel: join(toolsDir, "models", "kokoro-v1.0.fp16.onnx"),
  kokoroVoices: join(toolsDir, "models", "kokoro-voices-v1.0.bin"),
  ffmpegBin: join(toolsDir, "ffmpeg", "bin"),
  blenderDir: join(toolsDir, "blender"),
  rust: join(toolsDir, "rust"),
  effectcraftRepo: join(toolsDir, "effectcraft"),
  effectcraftCli: join(toolsDir, "effectcraft", "target", "release", exe("effectcraft-cli")),
  nodeDir: windows ? join(toolsDir, "node") : join(toolsDir, "node", "bin"),
  logCli: join(toolsDir, "log-cli"),
}

/** Blender's folder inside the portable download has a version in its name; find the binary wherever it is. */
export function blenderPath(): string {
  if (process.env.BLENDER) return process.env.BLENDER
  if (existsSync(tools.blenderDir)) {
    const direct = join(tools.blenderDir, exe("blender"))
    if (existsSync(direct)) return direct
    for (const d of readdirSync(tools.blenderDir)) {
      const nested = join(tools.blenderDir, d, exe("blender"))
      if (existsSync(nested)) return nested
    }
  }
  return "blender"
}

export function effectcraftPath(): string {
  return process.env.EFFECTCRAFT_CLI ?? tools.effectcraftCli
}

/** Bundled tools first on PATH, for this process and every child it starts. Safe to call twice. */
export function useTools(): void {
  const dirs = [tools.pythonBin, tools.ffmpegBin, tools.nodeDir, join(tools.uv, ".."), join(tools.effectcraftCli, ".."), join(tools.rust, "cargo", "bin")].filter(existsSync)
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH"
  const current = (process.env[key] ?? "").split(delimiter)
  process.env[key] = [...dirs.filter((d) => !current.includes(d)), ...current].join(delimiter)
  // Python tools print UTF-8 (rea-video's messages are partly Chinese); Windows' default code page can't, and crashes.
  process.env.PYTHONIOENCODING ??= "utf-8"
  process.env.PYTHONUTF8 ??= "1"
  if (existsSync(join(tools.rust, "cargo"))) {
    process.env.CARGO_HOME ??= join(tools.rust, "cargo")
    process.env.RUSTUP_HOME ??= join(tools.rust, "rustup")
  }
}
