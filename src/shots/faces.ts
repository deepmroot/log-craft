// Gets a portrait ready for the red shots: its background removed and its eyes found, both cached beside it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, extname, join } from "node:path"
import { hyperframesVersion, repoRoot, workDir } from "../shared/paths"
import { mustRun, say } from "../shared/run"
import { blenderPath, tools } from "../setup/tools"
import type { Face } from "./redBust"

const hf = ["--yes", `hyperframes@${hyperframesVersion}`]

async function size(file: string): Promise<[number, number]> {
  const { stdout } = await mustRun("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", `"${file}"`], { quiet: true })
  const [w, h] = stdout.trim().split(",").map(Number)
  return [w!, h!]
}

/**
 * Cuts the person out and finds their eyes from HyperFrames' face box. Checked on a portrait measured by hand:
 * the eyes sit at the box's centre, 35.5% of the way down, about 37% of its width apart.
 */
export async function prepareFace(photo: string, dir: string): Promise<Face> {
  const stem = basename(photo, extname(photo))
  const cutout = join(dir, `${stem}-cut.png`)
  const cache = join(dir, `${stem}-face.json`)
  if (existsSync(cache) && existsSync(cutout)) return JSON.parse(readFileSync(cache, "utf8")) as Face
  mkdirSync(dir, { recursive: true })
  // Upright (ffmpeg applies the camera's rotation tag), at most 2400 px wide, even dimensions.
  const upright = join(dir, `${stem}-src.png`)
  if (!existsSync(upright)) await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${photo}"`, "-vf", `"scale='min(2400,iw)':-2,crop=trunc(iw/2)*2:trunc(ih/2)*2"`, "-frames:v", "1", `"${upright}"`], { quiet: true })
  if (!existsSync(cutout)) await mustRun("npx", [...hf, "remove-background", `"${upright}"`, "-o", `"${cutout}"`], { quiet: true })
  const [w, h] = await size(cutout)
  const [ew, eh] = await size(upright)
  if (ew !== w || eh !== h) throw new Error(`${stem}: cut-out is ${w}x${h} but the photo is ${ew}x${eh}`)
  // measure face reads video, so make one second of the still.
  const still = join(dir, `${stem}-still.mp4`)
  await mustRun("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", `"${upright}"`, "-t", "1", "-r", "5", "-pix_fmt", "yuv420p", `"${still}"`], { quiet: true })
  const find = async (extra: string[]) => {
    const { stdout } = await mustRun("npx", [...hf, "measure", "face", `"${still}"`, "--samples", "1", ...extra], { quiet: true })
    return (JSON.parse(stdout.slice(stdout.indexOf("{"))) as { boxes: { box?: [number, number, number, number] }[] }).boxes[0]?.box
  }
  // A small face in a wide photo needs --cast, which looks for faces down to 20 px.
  const box = (await find([])) ?? (await find(["--cast"]))
  if (!box) throw new Error(`no face found in ${photo}`)
  const [bx, by, bw, bh] = [box[0] * ew, box[1] * eh, box[2] * ew, box[3] * eh]
  const face: Face = { cutout, width: w, height: h, eyes: [Math.round(bx + bw * 0.5), Math.round(by + bh * 0.355)], eyeSpan: Math.round(bw * 0.37) }
  writeFileSync(cache, JSON.stringify(face, null, 1))
  say(`face ready: ${stem} (eyes ${face.eyes.join(", ")}, span ${face.eyeSpan})`)
  return face
}

/** A stretch of a video to use as a moving face, with where it comes from for the credits. */
export type FaceClipSource = { who: string; video: string; start: number; seconds: number; channel: string; title: string; licence: string }

/**
 * The moving version of prepareFace: downloads a stretch of a video at up to 1080p (yt-dlp), conforms it to 30 fps,
 * cuts the person out into an alpha ProRes file and places their eyes from the face boxes averaged over the stretch.
 */
export async function prepareFaceClip(s: FaceClipSource, stem: string, dir: string): Promise<Face & { clip: true; seconds: number }> {
  const cutout = join(dir, `${stem}-cut.mov`)
  const cache = join(dir, `${stem}-face.json`)
  if (existsSync(cache) && existsSync(cutout)) return JSON.parse(readFileSync(cache, "utf8")) as Face & { clip: true; seconds: number }
  mkdirSync(dir, { recursive: true })
  const raw = join(dir, `${stem}-raw.mp4`)
  const src = join(dir, `${stem}-src.mp4`)
  if (!existsSync(raw)) {
    await mustRun("yt-dlp", ["-q", "--no-warnings", "-f", `"bv[height<=1080][ext=mp4]/bv[height<=1080]"`, "--download-sections", `"*${s.start.toFixed(2)}-${(s.start + s.seconds + 1).toFixed(2)}"`, "--force-keyframes-at-cuts", "-o", `"${raw}"`, `"https://www.youtube.com/watch?v=${s.video}"`], { quiet: true })
  }
  // A cut-short download can hold no video at all: drop it, so the next run fetches it again.
  const probe = await mustRun("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_type", "-of", "csv=p=0", `"${raw}"`], { quiet: true })
  if (!probe.stdout.includes("video")) {
    rmSync(raw)
    throw new Error(`${stem}: the download has no video; run again to fetch it again`)
  }
  await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${raw}"`, "-t", String(s.seconds), "-an", "-r", "30", "-vf", `"scale=-2:1080"`, "-pix_fmt", "yuv420p", `"${src}"`], { quiet: true })
  if (!existsSync(cutout)) await mustRun("npx", [...hf, "remove-background", `"${src}"`, "-o", `"${cutout}"`], { quiet: true })
  const [w, h] = await size(src)
  const { stdout } = await mustRun("npx", [...hf, "measure", "face", `"${src}"`, "--samples", "6"], { quiet: true })
  const boxes = (JSON.parse(stdout.slice(stdout.indexOf("{"))) as { boxes: { box?: [number, number, number, number] }[] }).boxes.flatMap((b) => (b.box ? [b.box] : []))
  if (!boxes.length) throw new Error(`no face found in ${src}`)
  const [bx, by, bw, bh] = [0, 1, 2, 3].map((i) => (boxes.reduce((t, b) => t + b[i]!, 0) / boxes.length) * (i % 2 ? h : w)) as [number, number, number, number]
  const face = { cutout, width: w, height: h, eyes: [Math.round(bx + bw * 0.5), Math.round(by + bh * 0.355)] as [number, number], eyeSpan: Math.round(bw * 0.37), clip: true as const, seconds: s.seconds }
  writeFileSync(cache, JSON.stringify(face, null, 1))
  say(`face clip ready: ${stem} (eyes ${face.eyes.join(", ")}, span ${face.eyeSpan})`)
  return face
}

const blender = blenderPath()
const depthPython = tools.python
const depthModel = tools.depthModel
const eyeModel = tools.faceModel

/**
 * The person on a hair-level matte (BiRefNet, local) of the same upright photo the face was found on, with clean
 * edge colours: the sharp still used for close-ups and eye bands, and the source of every 3D bust.
 */
export async function matteFace(face: Face, photo: string, dir: string): Promise<Face> {
  const stem = basename(face.cutout, "-cut.png")
  const upright = join(dir, `${stem}-src.png`)
  if (!existsSync(upright)) await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${photo}"`, "-vf", `"scale='min(2400,iw)':-2,crop=trunc(iw/2)*2:trunc(ih/2)*2"`, "-frames:v", "1", `"${upright}"`], { quiet: true })
  const matte = join(dir, `${stem}-matte.png`)
  if (!existsSync(matte)) await mustRun(`"${depthPython}"`, ["-I", `"${join(repoRoot, "src", "sculpt", "matte.py")}"`, `"${upright}"`, `"${matte}"`], { quiet: true })
  const [mw, mh] = await size(matte)
  if (mw !== face.width || mh !== face.height) throw new Error(`${stem}: matte is ${mw}x${mh} but the face was found on ${face.width}x${face.height}`)
  // The pupils themselves (MediaPipe face landmarks): the face-box estimate can be off by a fifth of the face,
  // which shows in eye bands and close-ups. The span keeps the face-box scale (pupil distance times 1.2).
  const { stdout } = await mustRun(`"${depthPython}"`, ["-I", `"${join(repoRoot, "src", "sculpt", "eyes.py")}"`, `"${eyeModel}"`, `"${upright}"`], { quiet: true })
  const found = stdout.trim().split(/\s+/).map(Number)
  if (found.length === 3 && found.every(Number.isFinite)) return { ...face, cutout: matte, eyes: [Math.round(found[0]!), Math.round(found[1]!)], eyeSpan: Math.round(found[2]! * 1.2) }
  say(`${stem}: no pupils found; keeping the face-box estimate`)
  return { ...face, cutout: matte }
}

/**
 * A portrait as a 3D bust: depth from the photo (Depth Anything V2, local), a displaced surface in Blender lit with a
 * hard key and red rims, turning `turn` degrees over `seconds`, rendered with alpha to a ProRes 4444 clip.
 * The render frames the photo exactly (orthographic), so the eyes found on the photo hold, scaled to the render.
 */
export async function sculptFace(face: Face, photo: string, dir: string, seconds = 2, turn = 8, framing: "bust" | "full" = "bust"): Promise<Face & { clip: true; seconds: number }> {
  const stem = basename(face.cutout, "-cut.png")
  const out = join(dir, `${stem}-bust.mov`)
  const cache = join(dir, `${stem}-bust.json`)
  if (existsSync(cache) && existsSync(out)) return JSON.parse(readFileSync(cache, "utf8")) as Face & { clip: true; seconds: number }
  const matte = (await matteFace(face, photo, dir)).cutout
  // A bust is framed the same way around the eyes: head room above, chest below, shoulders either side.
  // A full figure keeps the whole person, with a small margin. Its face has few pixels, so it renders at full size,
  // and its arms and legs overlap the body, so its relief is flatter and it does not turn: a turn smears whatever sticks out (hands) across what is behind it.
  // The moving key light gives it life instead.
  const s = face.eyeSpan
  let [x0, y0, x1, y1] = [
    Math.max(0, Math.round(face.eyes[0] - 4 * s)),
    Math.max(0, Math.round(face.eyes[1] - 3.2 * s)),
    Math.min(face.width, Math.round(face.eyes[0] + 4 * s)),
    Math.min(face.height, Math.round(face.eyes[1] + 6.5 * s)),
  ]
  if (framing === "full") {
    const { stdout } = await mustRun(`"${depthPython}"`, ["-I", `"${join(repoRoot, "src", "sculpt", "bbox.py")}"`, `"${matte}"`], { quiet: true })
    ;[x0, y0, x1, y1] = stdout.trim().split(/\s+/).map(Number) as [number, number, number, number]
  }
  const [cw, ch] = [(x1 - x0) & ~1, (y1 - y0) & ~1]
  const crop = join(dir, `${stem}-bustCut.png`)
  await mustRun("ffmpeg", ["-v", "error", "-y", "-i", `"${matte}"`, "-vf", `"crop=${cw}:${ch}:${x0}:${y0}"`, "-pix_fmt", "rgba", `"${crop}"`], { quiet: true })
  const eyes: [number, number] = [face.eyes[0] - x0, face.eyes[1] - y0]
  const depth = join(dir, `${stem}-bustDepth.png`)
  await mustRun(`"${depthPython}"`, ["-I", `"${join(repoRoot, "src", "sculpt", "depth.py")}"`, `"${depthModel}"`, `"${crop}"`, `"${depth}"`], { quiet: true })
  const frames = join(dir, `${stem}-bust`)
  rmSync(frames, { recursive: true, force: true })
  await mustRun(`"${blender}"`, ["-b", "-P", `"${join(repoRoot, "src", "sculpt", "bust.py")}"`, "--", `"${crop}"`, `"${depth}"`, `"${frames}"`, String(seconds), "30", String(framing === "full" ? 0 : turn), framing === "full" ? "0.1" : "0.22", String(eyes[0]), String(eyes[1]), framing === "full" ? "2400" : "1280"], { quiet: true })
  await mustRun("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", `"${join(frames, "f%04d.png")}"`, "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", `"${out}"`], { quiet: true })
  const [w, h] = await size(out)
  const k = w / cw
  const bust = { cutout: out, width: w, height: h, eyes: [Math.round(eyes[0] * k), Math.round(eyes[1] * k)] as [number, number], eyeSpan: Math.round(s * k), clip: true as const, seconds }
  writeFileSync(cache, JSON.stringify(bust, null, 1))
  say(`bust ready: ${stem} (${w}x${h}, ${seconds} s, ${turn} degrees)`)
  return bust
}
