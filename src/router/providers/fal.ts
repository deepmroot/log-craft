// fal.ai: hosted open models through one queue API (POST queue.fal.run/<model>, poll its status_url, fetch its
// response_url). fal's model pages don't publish prices, so these count as paid with no estimate.
import type { Made, Provider, Request } from ".."
import { extname } from "node:path"
import { dataUri, getJson, poll, postJson, save } from "../http"

const key = () => process.env.FAL_KEY
const auth = () => ({ authorization: `Key ${key()}` })
const ready = () => (key() ? null : "FAL_KEY not set (fal.ai/dashboard/keys)")
const keyInfo = { name: "FAL_KEY", get: "fal.ai/dashboard/keys" }

async function run<T>(model: string, input: Record<string, unknown>): Promise<T> {
  const job = await postJson<{ status_url: string; response_url: string }>(`https://queue.fal.run/${model}`, input, auth())
  await poll(() => getJson<{ status: string }>(job.status_url, auth()), (s) => s.status === "COMPLETED", { every: 4000, minutes: 15, what: `fal ${model}` })
  return getJson<T>(job.response_url, auth())
}

const made = (model: string, req: Request, dest: string, license: string, ai = true): Made => ({ file: dest, provider: `fal/${model}`, title: req.prompt, license, credit: `AI-generated with ${model} via fal.ai`, ai, cost: 0 })
const sizeOf = (a?: string) => (a === "9:16" ? "portrait_16_9" : a === "1:1" ? "square_hd" : "landscape_16_9")

export const falProviders: Provider[] = [
  {
    id: "fal/flux-schnell", capability: "image", how: "make", label: "FLUX.1 schnell: fast images", price: { usd: null, per: "image", note: "a fraction of a cent; see fal.ai" }, quality: 3, speed: 5, key: keyInfo, license: "AI-generated with FLUX.1 [schnell] (Apache-2.0)", ready,
    run: async (req, dest) => {
      dest = `${dest}.png`
      const out = await run<{ images: { url: string }[] }>("fal-ai/flux/schnell", { prompt: req.prompt, image_size: sizeOf(req.aspect), num_images: 1, output_format: "png" })
      await save({ url: out.images[0]!.url }, dest)
      return made("flux-schnell", req, dest, "AI-generated with FLUX.1 [schnell] (Apache-2.0)")
    },
  },
  {
    id: "fal/wan-2.2", capability: "video", how: "make", label: "Wan 2.2: video clips from a prompt or a still, 720p", price: { usd: null, per: "clip", note: "see fal.ai" }, quality: 3, speed: 2, key: keyInfo, license: "AI-generated with Wan 2.2 (Apache-2.0)", ready,
    run: async (req, dest) => {
      dest = `${dest}.mp4`
      const frames = Math.min(161, Math.max(17, Math.round((req.seconds ?? 5) * 16) + 1))
      const model = req.image ? "fal-ai/wan/v2.2-a14b/image-to-video" : "fal-ai/wan/v2.2-a14b/text-to-video"
      const out = await run<{ video: { url: string } }>(model, { prompt: req.prompt, num_frames: frames, resolution: "720p", aspect_ratio: req.aspect ?? "16:9", ...(req.image ? { image_url: dataUri(req.image) } : {}) })
      await save({ url: out.video.url }, dest)
      return made("wan-2.2", req, dest, "AI-generated with Wan 2.2 (Apache-2.0)")
    },
  },
  ...(["music", "sfx"] as const).map(
    (capability): Provider => ({
      id: `fal/stable-audio-${capability}`, capability, how: "make", label: `Stable Audio Open: ${capability === "music" ? "instrumental music up to 47 s" : "sound effects"}`, price: { usd: null, per: "clip", note: "see fal.ai" }, quality: 3, speed: 3, key: keyInfo,
      license: "AI-generated with Stable Audio Open (Stability AI Community License: free under $1M revenue)", ready,
      run: async (req, dest) => {
        const out = await run<{ audio_file: { url: string } }>("fal-ai/stable-audio", { prompt: req.prompt, seconds_total: Math.min(47, Math.max(1, Math.ceil(req.seconds ?? (capability === "music" ? 30 : 3)))) })
        dest = `${dest}${extname(new URL(out.audio_file.url).pathname) || ".wav"}`
        await save({ url: out.audio_file.url }, dest)
        return made(`stable-audio-${capability}`, req, dest, "AI-generated with Stable Audio Open (Stability AI Community License)")
      },
    }),
  ),
]
