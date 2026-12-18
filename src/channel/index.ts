// A channel is who the videos are for and what stays recognisable: its field (measured grammar), its platforms, a
// signature look, the ranges each video may move within, the owner's verdicts kept as rules, and a history of every
// film made. New films must be siblings, not twins: `vary` rejects a film that reuses music, footage or an opening, or
// whose palette sits too close to an earlier one.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import type { LookPatch } from "../look"
import { repoRoot } from "../shared/paths"
import type { Grammar } from "../study"
import { platform, type Platform } from "./platforms"

export type Verdict = { date: string; film: string; verdict: "yes" | "no"; rule: string }

export type Channel = {
  name: string
  title: string
  handles: Record<string, string>
  platforms: string[]
  field: string | null
  audience: string
  voice: string
  signature: { look?: LookPatch; rules: string[] }
  ranges: { musicMoods: string[]; openings: string[]; palettes: string[][]; cutsPerMinute?: [number, number] }
  taste: Verdict[]
}

export type Fingerprint = {
  film: string
  date: string
  music: string[]
  assets: string[]
  opening: string
  palette: string[]
  cutsPerMinute: number | null
  video?: string
  /** The trailer look it was made in. */
  look?: string
}

export const channelsDir = join(repoRoot, "channels")

export function readChannel(name: string): Channel {
  const file = join(channelsDir, name, "channel.json")
  if (!existsSync(file)) throw new Error(`no channel "${name}" (expected ${file})`)
  return JSON.parse(readFileSync(file, "utf8")) as Channel
}

export function channelPlatforms(c: Channel): Platform[] {
  return c.platforms.map(platform)
}

export function readGrammar(c: Channel): Grammar | null {
  if (!c.field) return null
  const file = join(repoRoot, "fields", c.field, "grammar.json")
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Grammar) : null
}

const historyFile = (name: string) => join(channelsDir, name, "history.json")

export function readHistory(name: string): Fingerprint[] {
  const file = historyFile(name)
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Fingerprint[]) : []
}

export function record(name: string, print: Fingerprint): void {
  const history = readHistory(name).filter((h) => h.film !== print.film)
  mkdirSync(join(channelsDir, name), { recursive: true })
  writeFileSync(historyFile(name), JSON.stringify([...history, print], null, 1))
}

function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16)
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722)
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** How far apart two palettes look: the average distance (CIE76) from each colour to its nearest in the other, both ways. */
export function paletteDistance(a: string[], b: string[]): number {
  if (!a.length || !b.length) return Infinity
  const d = (p: string, q: string) => Math.hypot(...lab(p).map((v, i) => v - lab(q)[i]!))
  const near = (xs: string[], ys: string[]) => xs.reduce((s, x) => s + Math.min(...ys.map((y) => d(x, y))), 0) / xs.length
  return (near(a, b) + near(b, a)) / 2
}

const strip = (path: string) => basename(path).toLowerCase()

/** Problems that make a film a twin of an earlier one. An empty list means it's a sibling. */
export function vary(print: Fingerprint, history: Fingerprint[], opts: { minPaletteDistance?: number; sharedAssets?: string[] } = {}): string[] {
  const problems: string[] = []
  const allowed = new Set((opts.sharedAssets ?? []).map(strip))
  const last = history.filter((h) => h.film !== print.film).at(-1)
  if (print.look && last?.look === print.look) problems.push(`same look as the last film, "${last.film}" (${print.look}): pick another (log-craft frames shows them side by side)`)
  for (const h of history) {
    if (h.film === print.film) continue
    const music = print.music.map(strip).filter((m) => h.music.map(strip).includes(m))
    if (music.length) problems.push(`music reused from "${h.film}": ${music.join(", ")}`)
    const assets = print.assets.map(strip).filter((a) => !allowed.has(a) && h.assets.map(strip).includes(a))
    if (assets.length) problems.push(`footage reused from "${h.film}": ${assets.slice(0, 6).join(", ")}${assets.length > 6 ? ` and ${assets.length - 6} more` : ""}`)
    if (print.opening === h.opening) problems.push(`same opening as "${h.film}": ${print.opening}`)
    const distance = paletteDistance(print.palette, h.palette)
    if (distance < (opts.minPaletteDistance ?? 8)) problems.push(`palette too close to "${h.film}" (distance ${distance.toFixed(1)})`)
  }
  return problems
}

/** Compares a render's measures to the field's grammar and the platform's limits: what to fix before the owner sees it. */
export function review(m: { seconds: number; cutsPerMinute: number; brightness: number; saturation: number; loudness: number | null; firstCutAt: number | null }, g: Grammar | null, p: Platform | null): string[] {
  const notes: string[] = []
  const out = (label: string, v: number, r: { min: number; max: number }, slack: number) => {
    const lo = r.min - Math.abs(r.min) * slack
    const hi = r.max + Math.abs(r.max) * slack
    if (v < lo || v > hi) notes.push(`${label} ${v.toFixed(1)} is outside the field's ${r.min} to ${r.max}`)
  }
  if (g) {
    out("cuts a minute", m.cutsPerMinute, g.pace.cutsPerMinute, 0.25)
    out("brightness", m.brightness, g.picture.brightness, 0.2)
    out("saturation", m.saturation, g.picture.saturation, 0.3)
    if (m.loudness !== null && g.sound) out("loudness (LUFS)", m.loudness, g.sound.loudness, 0.1)
  }
  if (p) {
    if (m.seconds > p.maxSeconds) notes.push(`${m.seconds.toFixed(0)} s is over ${p.name}'s ${p.maxSeconds} s limit`)
    if (m.firstCutAt !== null && m.firstCutAt > p.hookBy * 3) notes.push(`nothing changes on screen until ${m.firstCutAt.toFixed(1)} s; ${p.name} wants a hook by ${p.hookBy} s`)
    if (m.loudness !== null && Math.abs(m.loudness - p.loudness) > 3) notes.push(`loudness ${m.loudness.toFixed(1)} LUFS; ${p.name} normalises to ${p.loudness}`)
  }
  return notes
}
