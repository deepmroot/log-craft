// The router: log-craft's OpenRouter-style front door for everything a video needs. A job names a capability
// (footage, photo, music, sfx, voice, image, video), not a provider. Each provider is one file that says what it can
// do, what it costs, which key it needs and what licence its output carries; the router picks providers in the order
// the preferences ask for, falls back to the next when one fails or finds nothing, refuses paid work without --spend,
// and writes every call to a usage log (provider, cost, licence, credit, AI or not).
import { appendFileSync, mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { say } from "../shared/run"

export type Capability = "footage" | "photo" | "music" | "sfx" | "voice" | "image" | "video"
export const capabilities: Record<Capability, string> = {
  footage: "find moving footage in free libraries",
  photo: "find photos in free libraries",
  music: "find or make music",
  sfx: "make sound effects",
  voice: "speak narration",
  image: "make an image from a prompt (AI)",
  video: "make a video clip from a prompt or a still (AI)",
}

export type Request = {
  prompt: string
  seconds?: number
  aspect?: "16:9" | "9:16" | "1:1"
  /** A still to animate (image-to-video) or to edit. */
  image?: string
  /** A voice name for the voice capability. */
  voice?: string
  /** Ids or downloads already used on the channel, for providers that find rather than make. */
  avoid?: Set<string>
  /** For library finds: only these libraries (ids from src/gather/sources). */
  sources?: string[]
}

/** id: the library item, so a channel never reuses it. */
export type Made = { id?: string; file: string; provider: string; title: string; license: string; credit: string; page?: string; ai: boolean; cost: number; start?: number }

/** usd null: the provider doesn't publish a price; it still counts as paid. */
export type Price = { usd: number | null; per: "image" | "second" | "clip" | "call" | "1k characters" | "credits"; note?: string } | "free"

export type Provider = {
  /** provider/model, like OpenRouter's ids: "fal/flux-schnell", "nasa/video". */
  id: string
  capability: Capability
  label: string
  how: "find" | "make"
  price: Price
  /** 1 to 5, for sort: "quality" and sort: "fast". */
  quality: number
  speed: number
  /** false: one of many catalog models, listed only with --all. */
  featured?: boolean
  key?: { name: string; get: string }
  license: string
  /** Whether it can run at all here (a key, a model on disk); a reason if not. */
  ready: () => string | null
  /** `base` is a path without an extension; the provider adds the one its output has and returns it in Made.file. */
  run: (req: Request, base: string) => Promise<Made>
}

export type Prefs = {
  /** Only these providers (ids, or a prefix like "fal/"). */
  only?: string[]
  ignore?: string[]
  /** Try these first, in this order. */
  order?: string[]
  /** auto: free first, then the best; free: only free; quality: best first; fast: fastest first. */
  sort?: "auto" | "free" | "quality" | "fast"
  /** Most a single call may cost, in US dollars. */
  maxCost?: number
  /** The owner said yes to paid providers for this job. */
  spend?: boolean
  /** Where to log usage (one JSON line per call). */
  usage?: string
  /** Only providers that find (libraries) or only ones that make (generators). */
  how?: "find" | "make"
}

const registry: Provider[] = []
export function register(...ps: Provider[]): void {
  for (const p of ps) {
    const i = registry.findIndex((r) => r.id === p.id)
    if (i < 0) registry.push(p)
    else registry[i] = p
  }
}

export function providers(capability?: Capability): Provider[] {
  return registry.filter((p) => !capability || p.capability === capability)
}

const matches = (id: string, names: string[]) => names.some((n) => id === n || (n.endsWith("/") && id.startsWith(n)) || id.startsWith(`${n}/`))

/** What a call is expected to cost, in US dollars: 0 when free, null when the provider publishes no price. */
export function estimate(p: Provider, req: Pick<Request, "seconds" | "prompt">): number | null {
  if (p.price === "free") return 0
  if (p.price.usd === null) return null
  const n = p.price.per === "second" ? Math.max(1, req.seconds ?? 5) : p.price.per === "1k characters" ? Math.max(1, req.prompt.length / 1000) : 1
  return Math.round(p.price.usd * n * 1000) / 1000
}

export const priceText = (p: Provider) => (p.price === "free" ? "free" : `${p.price.usd === null ? "paid, price not published" : `$${p.price.usd} per ${p.price.per}`}${p.price.note ? ` (${p.price.note})` : ""}`)
const costText = (c: number | null) => (c === null ? "price not published" : `about $${c}`)
const isPaid = (p: Provider, req: Request) => estimate(p, req) !== 0

/** The providers a job would try, in order, and why the others are out. */
export function plan(capability: Capability, req: Request, prefs: Prefs = {}, pool = providers(capability)): { tries: Provider[]; out: string[] } {
  const out: string[] = []
  let list = pool.filter((p) => p.capability === capability)
  if (prefs.only?.length) list = list.filter((p) => matches(p.id, prefs.only!))
  if (prefs.ignore?.length) list = list.filter((p) => !matches(p.id, prefs.ignore!))
  if (prefs.how) list = list.filter((p) => p.how === prefs.how)
  list = list.filter((p) => {
    const why = p.ready()
    if (why) out.push(`${p.id}: ${why}`)
    return !why
  })
  list = list.filter((p) => {
    const cost = estimate(p, req)
    if (prefs.sort === "free" && cost !== 0) return out.push(`${p.id}: paid, and sort is free`), false
    if (prefs.maxCost !== undefined && (cost === null || cost > prefs.maxCost)) return out.push(`${p.id}: ${costText(cost)}, over maxCost $${prefs.maxCost}`), false
    return true
  })
  const sort = prefs.sort ?? "auto"
  const rankOf = (p: Provider) => (prefs.order?.length ? prefs.order.findIndex((o) => matches(p.id, [o])) : -1)
  list.sort((a, b) => {
    const ra = rankOf(a), rb = rankOf(b)
    if (ra !== rb) return (ra < 0 ? 999 : ra) - (rb < 0 ? 999 : rb)
    const cheaper = (estimate(a, req) ?? 99) - (estimate(b, req) ?? 99)
    if (sort === "fast") return b.speed - a.speed || cheaper
    if (sort === "quality") return b.quality - a.quality || cheaper
    return Number(isPaid(a, req)) - Number(isPaid(b, req)) || b.quality - a.quality || cheaper
  })
  return { tries: list, out }
}

/** Runs the job on the first provider that can do it, falling back down the list. Paid providers need prefs.spend. */
export async function route(capability: Capability, req: Request, dest: string, prefs: Prefs = {}, pool = providers(capability)): Promise<Made> {
  const { tries, out } = plan(capability, req, prefs, pool)
  const paid = tries.filter((p) => isPaid(p, req))
  const runnable = prefs.spend ? tries : tries.filter((p) => !isPaid(p, req))
  if (!runnable.length) {
    if (paid.length) throw new Error(`${capability} "${req.prompt.slice(0, 60)}" needs a paid provider (${paid.map((p) => `${p.id} ${costText(estimate(p, req))}`).join(", ")}). Ask the owner, then run again with --spend.`)
    throw new Error(`no ${capability} provider can run${out.length ? `:\n  ${out.join("\n  ")}` : ""}\nrun log-craft providers ${capability}`)
  }
  const failed: string[] = []
  for (const p of runnable) {
    try {
      if (isPaid(p, req)) say(`${p.id}: ${costText(estimate(p, req))} (${priceText(p)})`)
      const made = await p.run(req, dest)
      if (prefs.usage) {
        mkdirSync(dirname(prefs.usage), { recursive: true })
        appendFileSync(prefs.usage, `${JSON.stringify({ at: new Date().toISOString(), capability, prompt: req.prompt, ...made })}\n`)
      }
      if (failed.length) say(`${capability}: fell back to ${p.id} after ${failed.length} failed`)
      return made
    } catch (e) {
      failed.push(`${p.id}: ${(e as Error).message}`)
      say(`${p.id} failed: ${(e as Error).message.split("\n")[0]}; trying the next`)
    }
  }
  const unpaid = !prefs.spend && paid.length ? `\npaid providers not tried without --spend: ${paid.map((p) => p.id).join(", ")}` : ""
  throw new Error(`every ${capability} provider failed:\n  ${failed.join("\n  ")}${unpaid}`)
}

/** Sums a usage log: calls and dollars per provider. */
export function usageSummary(lines: Made[]): { calls: number; cost: number; ai: number; byProvider: Record<string, { calls: number; cost: number }> } {
  const byProvider: Record<string, { calls: number; cost: number }> = {}
  for (const m of lines) {
    const b = (byProvider[m.provider] ??= { calls: 0, cost: 0 })
    b.calls++
    b.cost = Math.round((b.cost + m.cost) * 1000) / 1000
  }
  return { calls: lines.length, cost: Math.round(lines.reduce((a, m) => a + m.cost, 0) * 1000) / 1000, ai: lines.filter((m) => m.ai).length, byProvider }
}
