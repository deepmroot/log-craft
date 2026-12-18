// Multi-platform `log-craft cut`: reframes a finished video into social aspect ratios (9:16, 1:1, 4:5, 16:9).
// Modes:
//   - smart (default): detects face or edge-saliency horizontal center via OpenCV and crops cleanly around the subject
//   - blur: fits the full uncropped video over a blurred ambient fill (ideal for text/UI/product videos)
//   - center: centered crop
import { existsSync, mkdirSync } from "node:fs"
import { basename, dirname, extname, join, resolve } from "node:path"
import { mustRun, run, say } from "../shared/run"
import { tools } from "../setup/tools"

export type CutFormat = "9:16" | "1:1" | "4:5" | "16:9"
export type CutMode = "smart" | "blur" | "center"

export const cutSizes: Record<CutFormat, { width: number; height: number; tag: string }> = {
  "9:16": { width: 1080, height: 1920, tag: "9x16" },
  "1:1": { width: 1080, height: 1080, tag: "1x1" },
  "4:5": { width: 1080, height: 1350, tag: "4x5" },
  "16:9": { width: 1920, height: 1080, tag: "16x9" },
}

export type CutOutput = { format: CutFormat; width: number; height: number; mode: CutMode; file: string }
export type CutResult = { source: string; mode: CutMode; cx: number; method: string; outputs: CutOutput[] }

export function parseFormats(raw?: string): CutFormat[] {
  if (!raw) return ["9:16", "1:1"]
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  const bad = list.filter((f) => !(f in cutSizes))
  if (bad.length) throw new Error(`unknown cut format(s): ${bad.join(", ")} (use ${Object.keys(cutSizes).join(", ")})`)
  return list as CutFormat[]
}

/** Builds the FFmpeg filtergraph string for a target canvas and focus point `cx` (0..1). */
export function filterFor(srcW: number, srcH: number, targetW: number, targetH: number, mode: CutMode, cx: number): string {
  if (mode === "blur") {
    return `[0:v]split=2[bg][fg];[bg]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=24:2,eq=brightness=-0.12[b];[fg]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[f];[b][f]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`
  }
  const targetAspect = targetW / targetH
  const srcAspect = srcW / Math.max(1, srcH)
  let cropW = srcW
  let cropH = srcH
  let cropX = 0
  let cropY = 0
  if (srcAspect > targetAspect) {
    cropW = Math.max(2, Math.round((srcH * targetAspect) / 2) * 2)
    const center = mode === "center" ? 0.5 : Math.max(0, Math.min(1, cx))
    cropX = Math.max(0, Math.min(srcW - cropW, Math.round(center * srcW - cropW / 2)))
  } else {
    cropH = Math.max(2, Math.round((srcW / targetAspect) / 2) * 2)
    cropY = Math.max(0, Math.round((srcH - cropH) / 2))
  }
  return `[0:v]crop=${cropW}:${cropH}:${cropX}:${cropY},scale=${targetW}:${targetH}:flags=lanczos,setsar=1[v]`
}

async function probeSize(video: string): Promise<{ width: number; height: number }> {
  const { stdout } = await mustRun("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", `"${video}"`], { quiet: true })
  const [w, h] = stdout.trim().split(",").map(Number)
  if (!w || !h) throw new Error(`could not read video dimensions: ${video}`)
  return { width: w, height: h }
}

async function detectCenter(video: string, mode: CutMode): Promise<{ width: number; height: number; cx: number; method: string }> {
  if (mode !== "smart") {
    const { width, height } = await probeSize(video)
    return { width, height, cx: 0.5, method: mode }
  }
  const py = existsSync(tools.python) ? tools.python : "python"
  const script = join(import.meta.dir, "track.py")
  const res = await run(`"${py}"`, ["-X", "utf8", `"${script}"`, `"${video}"`], { quiet: true })
  if (res.code === 0 && res.stdout.trim()) {
    return JSON.parse(res.stdout.trim()) as { width: number; height: number; cx: number; method: string }
  }
  const { width, height } = await probeSize(video)
  return { width, height, cx: 0.5, method: "center" }
}

export async function cutVideo(
  source: string,
  options: { formats?: CutFormat[]; mode?: CutMode; outDir?: string } = {},
): Promise<CutResult> {
  const abs = resolve(source)
  if (!existsSync(abs)) throw new Error(`video not found: ${abs}`)
  const formats = options.formats?.length ? options.formats : (["9:16", "1:1"] as CutFormat[])
  const mode: CutMode = options.mode ?? "smart"
  const outDir = resolve(options.outDir ?? dirname(abs))
  mkdirSync(outDir, { recursive: true })

  const stem = basename(abs, extname(abs))
  const info = await detectCenter(abs, mode)
  say(`cut: ${basename(abs)} (${info.width}x${info.height}, focus cx=${info.cx} via ${info.method})`)

  const outputs: CutOutput[] = []
  for (const fmt of formats) {
    const { width, height, tag } = cutSizes[fmt]
    const outFile = join(outDir, `${stem}-${tag}.mp4`)
    const vf = filterFor(info.width, info.height, width, height, mode, info.cx)
    say(`cut ${fmt} (${width}x${height}, ${mode}) -> ${outFile}`)
    await mustRun(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        `"${abs}"`,
        "-filter_complex",
        `"${vf}"`,
        "-map",
        '"[v]"',
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-crf",
        "17",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        `"${outFile}"`,
      ],
      { quiet: true },
    )
    outputs.push({ format: fmt, width, height, mode, file: outFile })
  }
  return { source: abs, mode, cx: info.cx, method: info.method, outputs }
}
