// Finds usable face shots in long footage (an interview, a keynote): stretches between cuts where one face fills
// a good part of the frame and holds still. Measured locally with HyperFrames' `measure cuts` and `measure face`.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { hyperframesVersion } from "../shared/paths"
import { mustRun } from "../shared/run"

const hf = ["--yes", `hyperframes@${hyperframesVersion}`]

/** A stretch of footage with one face. Box is x, y, w, h as shares of the frame, averaged over the samples. */
export type FaceShot = { start: number; end: number; faceHeight: number; box: [number, number, number, number]; spread: number }

type Options = { start?: number; end?: number; minSeconds?: number; minFace?: number; maxSpread?: number; samples?: number; limit?: number }

async function json<T>(args: string[]): Promise<T> {
  const { stdout } = await mustRun("npx", [...hf, ...args], { quiet: true })
  return JSON.parse(stdout.slice(stdout.indexOf("{"))) as T
}

export async function findFaceShots(video: string, o: Options = {}): Promise<FaceShot[]> {
  const cache = `${video}.faceShots.json`
  if (existsSync(cache)) return JSON.parse(readFileSync(cache, "utf8")) as FaceShot[]
  const minSeconds = o.minSeconds ?? 2.5
  const range = [...(o.start !== undefined ? ["--start", String(o.start)] : []), ...(o.end !== undefined ? ["--end", String(o.end)] : [])]
  const cuts = await json<{ start: number; end: number; cuts: { t: number }[] }>(["measure", "cuts", `"${video}"`, ...range])
  const bounds = [cuts.start, ...cuts.cuts.map((c) => c.t), cuts.end]
  // Skip a few frames either side of each cut: dissolves and the first frame after a cut are often soft.
  const shots = bounds.slice(1).map((e, k) => [bounds[k]! + 0.2, e - 0.2] as const).filter(([s, e]) => e - s >= minSeconds)
  // Longest first, so a cap keeps the shots most likely to be a held close-up.
  shots.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
  const found: FaceShot[] = []
  for (const [s, e] of shots.slice(0, o.limit ?? 60)) {
    const samples = o.samples ?? 5
    const m = await json<{ frames_with_face: number; boxes: { box: [number, number, number, number] }[] }>([
      "measure", "face", `"${video}"`, "--start", s.toFixed(3), "--end", e.toFixed(3), "--samples", String(samples),
    ])
    if (m.frames_with_face < samples) continue
    const boxes = m.boxes.map((b) => b.box)
    const avg = [0, 1, 2, 3].map((i) => boxes.reduce((t, b) => t + b[i]!, 0) / boxes.length) as FaceShot["box"]
    const centre = (b: number[]) => [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2]
    const c0 = centre(avg)
    const spread = Math.max(...boxes.map((b) => Math.hypot(centre(b)[0]! - c0[0]!, centre(b)[1]! - c0[1]!)))
    if (avg[3] < (o.minFace ?? 0.2) || spread > (o.maxSpread ?? 0.05)) continue
    found.push({ start: s, end: e, faceHeight: avg[3], box: avg, spread })
  }
  found.sort((a, b) => b.faceHeight - a.faceHeight)
  writeFileSync(cache, JSON.stringify(found, null, 2))
  return found
}
