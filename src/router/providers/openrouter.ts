// OpenRouter (openrouter.ai): one key for many image and video models. Image API: POST /api/v1/images. Video API:
// POST /api/v1/videos, then poll, then GET its content. Costs come back in usage.cost (USD) and are logged as such.
//
// The catalog is OpenRouter's own: GET /videos/models (with prices in pricing_skus) and GET /images/models (prices
// per model at /images/models/{id}/endpoints), cached in work/cache/openrouterModels.json and refreshed by
// `log-craft providers --refresh` or when a week old. Until the first refresh, a short built-in list is used.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { workDir } from "../../shared/paths"
import type { Made, Provider, Request } from ".."
import { dataUri, getJson, poll, postJson, save } from "../http"

const api = "https://openrouter.ai/api/v1"
const key = () => process.env.OPENROUTER_API_KEY
const auth = () => ({ authorization: `Bearer ${key()}` })
const ready = () => (key() ? null : "OPENROUTER_API_KEY not set (openrouter.ai/keys)")
const keyInfo = { name: "OPENROUTER_API_KEY", get: "openrouter.ai/keys" }
const license = "AI-generated; use under the model provider's terms (see openrouter.ai)"
export const openrouterCache = join(workDir, "cache", "openrouterModels.json")
const week = 7 * 24 * 3600 * 1000

/** One model as log-craft keeps it: what it makes, what it costs, and what it accepts. */
export type OrModel = {
  id: string
  name: string
  capability: "image" | "video"
  usd: number | null
  per: "image" | "second"
  note?: string
  durations?: number[]
  resolution?: string
  aspects?: string[]
  audioFlag?: boolean
}

// Rough quality and speed (1 to 5) for routing, for models we've judged; the rest get 3. Featured models are shown first.
const ranks: Record<string, [number, number]> = {
  "google/veo-3.1": [5, 2],
  "google/veo-3.1-fast": [4, 4],
  "google/veo-3.1-lite": [3, 4],
  "bytedance/seedance-2.5": [5, 3],
  "bytedance/seedance-2.0": [4, 3],
  "alibaba/wan-3.0": [4, 3],
  "alibaba/wan-3.0-prime": [5, 2],
  "runway/gen-4.5": [4, 3],
  "black-forest-labs/flux-3-video": [4, 3],
  "minimax/hailuo-3": [4, 3],
  "black-forest-labs/flux.2-pro": [5, 3],
  "black-forest-labs/flux-3-image": [5, 3],
  "bytedance-seed/seedream-4.5": [4, 4],
  "bytedance-seed/seedream-5-0-pro": [5, 3],
  "google/gemini-3-pro-image": [5, 3],
  "openai/gpt-image-2": [5, 2],
  "qwen/qwen-image-3-pro": [4, 3],
}

// Used until the first refresh (prices as published on 2026-12-07).
const builtIn: OrModel[] = [
  { id: "black-forest-labs/flux.2-pro", name: "FLUX.2 Pro", capability: "image", usd: 0.06, per: "image", note: "$0.03 a megapixel; a 1080p frame is about 2" },
  { id: "bytedance-seed/seedream-4.5", name: "Seedream 4.5", capability: "image", usd: 0.04, per: "image" },
  { id: "google/veo-3.1", name: "Veo 3.1", capability: "video", usd: 0.2, per: "second", note: "1080p, without audio", durations: [4, 6, 8], resolution: "1080p", audioFlag: true },
  { id: "google/veo-3.1-fast", name: "Veo 3.1 Fast", capability: "video", usd: 0.1, per: "second", note: "1080p, without audio", durations: [4, 6, 8], resolution: "1080p", audioFlag: true },
  { id: "alibaba/wan-3.0", name: "Wan 3.0", capability: "video", usd: 0.2, per: "second", note: "1080p", durations: [2, 3, 4, 5, 6, 7, 8, 9, 10], resolution: "1080p", audioFlag: true },
]

// --- reading OpenRouter's catalog

const order = ["1080p", "2K", "768p", "720p", "4K", "480p", "360p"]
const pixels: Record<string, number> = { "360p": 640 * 360, "480p": 854 * 480, "720p": 1280 * 720, "768p": 1366 * 768, "1080p": 1920 * 1080, "2K": 2560 * 1440, "4K": 3840 * 2160 }

type RawVideo = { id: string; name: string; supported_resolutions?: string[] | null; supported_aspect_ratios?: string[] | null; supported_durations?: number[] | null; generate_audio?: boolean | null; pricing_skus?: Record<string, string> | null; required_input_modalities?: string[] | null }

/** Dollars a second at a resolution, without audio when there's a choice, from OpenRouter's pricing_skus. */
export function videoPrice(skus: Record<string, string>, res: string): { usd: number; note: string } | null {
  const n = (k: string) => (skus[k] !== undefined ? Number(skus[k]) : undefined)
  const tries: [string, number][] = [
    [`duration_seconds_without_audio_${res}`, 1], [`duration_seconds_${res}`, 1], ["duration_seconds_without_audio", 1], ["duration_seconds", 1],
    [`cents_per_video_output_second_${res}`, 0.01], [`cents_per_second_output_${res}`, 0.01], ["cents_per_second_output", 0.01],
    [`duration_seconds_with_audio_${res}`, 1], ["duration_seconds_with_audio", 1],
  ]
  for (const [k, scale] of tries) {
    const v = n(k)
    if (v !== undefined && Number.isFinite(v)) {
      const min = n("minimum_cents_per_generation")
      return { usd: Math.round(v * scale * 10000) / 10000, note: `${res}${k.includes("with_audio") ? ", with audio" : ""}${min ? `, at least $${min / 100} a clip` : ""}` }
    }
  }
  // Token-priced models (Seedance): about width x height x 24 fps / 1024 tokens a second.
  const tok = n(`video_tokens_${res}`) ?? n("video_tokens_without_audio") ?? n("video_tokens")
  if (tok !== undefined && pixels[res]) return { usd: Math.round(((pixels[res]! * 24) / 1024) * tok * 10000) / 10000, note: `${res}, estimated from video tokens` }
  return null
}

export function fromVideo(m: RawVideo): OrModel | null {
  const needs = m.required_input_modalities ?? []
  if (needs.some((x) => x !== "text")) return null // avatars, edits and upscalers need audio, video or an image
  const res = order.find((r) => m.supported_resolutions?.includes(r)) ?? m.supported_resolutions?.[0] ?? "1080p"
  const price = m.pricing_skus ? videoPrice(m.pricing_skus, res) : null
  return {
    id: m.id, name: m.name.replace(/^[^:]+:\s*/, ""), capability: "video", usd: price?.usd ?? null, per: "second", note: price?.note,
    durations: m.supported_durations?.filter((d) => d > 0), resolution: res, aspects: m.supported_aspect_ratios ?? undefined, audioFlag: m.generate_audio === true,
  }
}

type RawImage = { id: string; name: string; architecture?: { input_modalities?: string[]; output_modalities?: string[] } }
type RawEndpoints = { endpoints?: { pricing?: { billable: string; unit: string; cost_usd: number }[] }[] }

export function fromImage(m: RawImage, e: RawEndpoints | null): OrModel | null {
  if (m.architecture?.input_modalities && !m.architecture.input_modalities.includes("text")) return null
  const p = e?.endpoints?.[0]?.pricing?.find((x) => x.billable === "output_image")
  const usd = !p ? null : p.unit === "megapixel" ? Math.round(p.cost_usd * 2 * 10000) / 10000 : p.cost_usd
  return { id: m.id, name: m.name.replace(/^[^:]+:\s*/, ""), capability: "image", usd, per: "image", note: p?.unit === "megapixel" ? `$${p.cost_usd} a megapixel; a 1080p frame is about 2` : undefined }
}

/** Fetches OpenRouter's whole image and video catalog with prices, and caches it. No key needed. */
export async function refreshOpenrouter(): Promise<OrModel[]> {
  const videos = (await getJson<{ data: RawVideo[] }>(`${api}/videos/models`)).data
  const images = (await getJson<{ data: RawImage[] }>(`${api}/images/models`)).data
  const ends: (RawEndpoints | null)[] = []
  for (let i = 0; i < images.length; i += 8) {
    ends.push(...(await Promise.all(images.slice(i, i + 8).map((m) => getJson<RawEndpoints>(`${api}/images/models/${m.id}/endpoints`).catch(() => null)))))
  }
  const models = [...videos.map(fromVideo), ...images.map((m, i) => fromImage(m, ends[i]!))].filter((m): m is OrModel => !!m)
  mkdirSync(dirname(openrouterCache), { recursive: true })
  writeFileSync(openrouterCache, JSON.stringify({ fetched: new Date().toISOString(), models }, null, 1))
  return models
}

export const openrouterStale = () => !existsSync(openrouterCache) || Date.now() - statSync(openrouterCache).mtimeMs > week

function cached(): OrModel[] {
  try {
    return (JSON.parse(readFileSync(openrouterCache, "utf8")) as { models: OrModel[] }).models
  } catch {
    return builtIn
  }
}

// --- running a model

type ImageOut = { data: { url?: string; b64_json?: string }[]; usage?: { cost?: number } }

async function image(model: string, req: Request, base: string): Promise<Made> {
  const dest = `${base}.png`
  const body = { model, prompt: req.prompt, n: 1, aspect_ratio: req.aspect ?? "16:9", response_format: "b64_json", output_format: "png", ...(req.image ? { input_references: [{ type: "image_url", image_url: { url: dataUri(req.image) } }] } : {}) }
  let out: ImageOut
  try {
    out = await postJson<ImageOut>(`${api}/images`, body, auth())
  } catch (e) {
    // The guide and the API index name two paths; try the other before giving up.
    if (![404, 405].includes((e as { status?: number }).status ?? 0)) throw e
    out = await postJson<ImageOut>(`${api}/images/generations`, body, auth())
  }
  const first = out.data?.[0]
  if (!first) throw new Error("OpenRouter returned no image")
  await save({ url: first.url, b64: first.b64_json }, dest)
  return { file: dest, provider: `openrouter/${model}`, title: req.prompt, license, credit: `AI-generated with ${model} via OpenRouter`, ai: true, cost: out.usage?.cost ?? 0 }
}

type Job = { id: string; polling_url?: string; status: string; error?: string; unsigned_urls?: string[]; usage?: { cost?: number } }

async function video(m: OrModel, req: Request, base: string): Promise<Made> {
  const dest = `${base}.mp4`
  // Models accept only some lengths: take the one nearest what the shot needs.
  let duration = Math.max(1, Math.round(req.seconds ?? 5))
  if (m.durations?.length) duration = m.durations.reduce((a, b) => (Math.abs(b - duration) < Math.abs(a - duration) ? b : a))
  const aspect = req.aspect ?? "16:9"
  if (m.aspects?.length && !m.aspects.includes(aspect)) throw new Error(`${m.id} doesn't make ${aspect} (only ${m.aspects.join(", ")})`)
  const body = {
    model: m.id, prompt: req.prompt, duration, resolution: m.resolution ?? "1080p", aspect_ratio: aspect, ...(m.audioFlag ? { generate_audio: false } : {}),
    ...(req.image ? { frame_images: [{ type: "image_url", image_url: { url: dataUri(req.image) }, frame_type: "first_frame" }] } : {}),
  }
  const job = await postJson<Job>(`${api}/videos`, body, auth())
  const done = await poll(() => getJson<Job>(job.polling_url ?? `${api}/videos/${job.id}`, auth()), (j) => ["completed", "failed", "cancelled", "expired"].includes(j.status), { every: 15000, minutes: 20, what: `OpenRouter video ${job.id}` })
  if (done.status !== "completed") throw new Error(`OpenRouter video ${done.status}${done.error ? `: ${done.error}` : ""}`)
  await save({ url: done.unsigned_urls?.[0] ?? `${api}/videos/${job.id}/content?index=0` }, dest, auth())
  return { file: dest, provider: `openrouter/${m.id}`, title: req.prompt, license, credit: `AI-generated with ${m.id} via OpenRouter`, ai: true, cost: done.usage?.cost ?? 0 }
}

export function toProvider(m: OrModel): Provider {
  const [quality, speed] = ranks[m.id] ?? [3, 3]
  const what = m.capability === "image" ? "images" : `video${m.durations?.length ? `, ${Math.min(...m.durations)} to ${Math.max(...m.durations)} s` : ""}`
  return {
    id: `openrouter/${m.id}`, capability: m.capability, how: "make", label: `${m.name}: ${what}`, price: { usd: m.usd, per: m.per, note: m.note },
    quality, speed, featured: m.id in ranks, key: keyInfo, license, ready,
    run: (r, d) => (m.capability === "image" ? image(m.id, r, d) : video(m, r, d)),
  }
}

export const openrouterProviders = (): Provider[] => cached().map(toProvider)
