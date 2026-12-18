import { readFileSync } from "node:fs"
import { join } from "node:path"
import { ffmpeg } from "./index"
import type { Timeline } from "./plan"

export type SoundReport = { ok: boolean; lines: { i: number; text: string; offBy: number; voiceOverMusic: number }[]; problems: string[]; renderMatches?: number }

async function samples(file: string, filter: string, dir: string, rate = 8000): Promise<Float32Array> {
  const raw = join(dir, "check.f32")
  await ffmpeg(["-v", "error", "-y", "-i", file, "-vn", "-af", filter, "-ac", "1", "-ar", String(rate), "-f", "f32le", raw])
  const b = readFileSync(raw)
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4))
}

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-6))

function rms(a: Float32Array, from: number, to: number): number {
  const n = Math.max(0, Math.min(to, a.length) - from)
  if (!n) return 0
  let sum = 0
  for (let i = from; i < from + n; i++) sum += a[i]! * a[i]!
  return Math.sqrt(sum / n)
}

/** Measures the files themselves: where each line really starts, and voice against music in the speech band. */
export async function checkSound(t: Timeline, files: { voice: string; music: string; master: string; render?: string }, dir: string): Promise<SoundReport> {
  const rate = 8000
  const band = "highpass=f=300,lowpass=f=3400"
  const voice = await samples(files.voice, band, dir)
  const music = await samples(files.music, band, dir)
  const problems: string[] = []
  const lines = t.place.map((p) => {
    const from = Math.floor(p.start * rate)
    const to = Math.floor((p.start + p.speak) * rate)
    const level = rms(voice, from, to)
    const step = rate / 100
    let onset = from - 0.4 * rate
    while (onset < to && rms(voice, onset, onset + step) < level * 0.12) onset += step
    const offBy = Math.round((onset / rate - p.start) * 1000) / 1000
    const voiceOverMusic = Math.round((db(level) - db(rms(music, from, to))) * 10) / 10
    if (Math.abs(offBy) > 0.2) problems.push(`line ${p.i} starts ${offBy} s off: "${p.text}"`)
    if (voiceOverMusic < 6) problems.push(`line ${p.i} is only ${voiceOverMusic} dB over the music: "${p.text}"`)
    return { i: p.i, text: p.text, offBy, voiceOverMusic }
  })
  let renderMatches: number | undefined
  if (files.render) {
    const a = await samples(files.master, "anull", dir)
    const b = await samples(files.render, "anull", dir)
    let best = -1
    let lag = 0
    for (let k = -800; k <= 800; k += 4) {
      let xy = 0
      let xx = 0
      let yy = 0
      for (let i = 800; i < Math.min(a.length, b.length) - 800; i += 16) {
        const x = a[i]!
        const y = b[i + k]!
        xy += x * y
        xx += x * x
        yy += y * y
      }
      const r = xy / Math.sqrt(xx * yy || 1)
      if (r > best) {
        best = r
        lag = k / rate
      }
    }
    renderMatches = Math.round(best * 1000) / 1000
    if (best < 0.97) problems.push(`the render's sound matches the master only ${renderMatches}`)
    if (Math.abs(lag) > 0.03) problems.push(`the render's sound is ${lag} s off the master`)
    if (Math.abs(a.length - b.length) / rate > 0.15) problems.push(`the render's sound is ${((b.length - a.length) / rate).toFixed(2)} s longer than the master`)
  }
  return { ok: problems.length === 0, lines, problems, renderMatches }
}
