// log-craft Pro: the same providers, paid for by us. Everything in log-craft works with your own keys; with a
// LOGCRAFT_API_KEY instead, any paid provider you have no key for runs through the log-craft gateway, which holds the
// provider keys and bills your credits. The gateway API (the private log-craft-pro service implements it):
//
//   POST {url}/v1/generate   { capability, provider, request: { prompt, seconds?, aspect?, image? (data: URI), voice? } }
//                            -> 202 { id }      402 when the account is out of credit
//   GET  {url}/v1/jobs/{id}  -> { status: "pending" | "running" | "completed" | "failed", error?, file?: url,
//                                 extension?, cost?, title?, license?, credit?, ai? }
//   GET  {url}/v1/account    -> { credits: dollars left }
//
// Auth: Authorization: Bearer <LOGCRAFT_API_KEY>.
import type { Made, Provider, Request } from "."
import { dataUri, getJson, poll, postJson, save } from "./http"

export const gatewayKey = () => process.env.LOGCRAFT_API_KEY
export const gatewayUrl = () => (process.env.LOGCRAFT_API_URL ?? "").replace(/\/$/, "")
const auth = () => ({ authorization: `Bearer ${gatewayKey()}` })
export const gatewayReady = () => (!gatewayKey() ? "LOGCRAFT_API_KEY not set" : !gatewayUrl() ? "LOGCRAFT_API_URL not set" : null)

type Job = { status: "pending" | "running" | "completed" | "failed"; error?: string; file?: string; extension?: string; cost?: number; title?: string; license?: string; credit?: string; ai?: boolean }

export async function viaGateway(p: Provider, req: Request, base: string): Promise<Made> {
  const request = { prompt: req.prompt, seconds: req.seconds, aspect: req.aspect, voice: req.voice, image: req.image ? dataUri(req.image) : undefined }
  const { id } = await postJson<{ id: string }>(`${gatewayUrl()}/v1/generate`, { capability: p.capability, provider: p.id, request }, auth()).catch((e: Error & { status?: number }) => {
    throw new Error(e.status === 402 ? "log-craft Pro: out of credit; top up your account" : e.status === 401 ? "log-craft Pro: LOGCRAFT_API_KEY was refused" : e.message)
  })
  const job = await poll(() => getJson<Job>(`${gatewayUrl()}/v1/jobs/${id}`, auth()), (j) => j.status === "completed" || j.status === "failed", { every: 3000, minutes: 25, what: `log-craft Pro job ${id}` })
  if (job.status === "failed" || !job.file) throw new Error(`log-craft Pro: ${job.error ?? "the job failed"}`)
  const file = `${base}${job.extension ?? ".bin"}`
  // The key only goes to the gateway itself, never to another host it points at.
  const ours = /^https?:/.test(job.file) && new URL(job.file).origin === new URL(gatewayUrl()).origin
  await save({ url: job.file }, file, ours ? auth() : {})
  return { file, provider: `${p.id} (log-craft Pro)`, title: job.title ?? req.prompt, license: job.license ?? p.license, credit: job.credit ?? p.label, ai: job.ai ?? p.how === "make", cost: job.cost ?? 0 }
}

/** A paid provider that also runs through log-craft Pro when you have no key for it yourself. */
export function withGateway(p: Provider): Provider {
  if (p.price === "free" || !p.key) return p
  return {
    ...p,
    ready: () => {
      const own = p.ready()
      if (!own) return null
      return gatewayReady() ? `${own}, or LOGCRAFT_API_KEY for log-craft Pro` : null
    },
    run: (req, base) => (p.ready() === null ? p.run(req, base) : viaGateway(p, req, base)),
  }
}

export async function gatewayBalance(): Promise<number | null> {
  if (gatewayReady()) return null
  return (await getJson<{ credits: number }>(`${gatewayUrl()}/v1/account`, auth())).credits
}
