import { readFileSync, writeFileSync } from "node:fs"
import { extname } from "node:path"

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A local image as a data: URI, for APIs that take an image inline. URLs pass through. */
export function dataUri(path: string): string {
  if (/^(https?|data):/.test(path)) return path
  const type = { ".png": "image/png", ".webp": "image/webp" }[extname(path).toLowerCase()] ?? "image/jpeg"
  return `data:${type};base64,${readFileSync(path).toString("base64")}`
}

export async function postJson<T>(url: string, body: unknown, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) })
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`), { status: res.status })
  return (await res.json()) as T
}

export async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { headers })
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`), { status: res.status })
  return (await res.json()) as T
}

/** Saves a URL, a data: URI or base64 to a file. */
export async function save(from: { url?: string; b64?: string }, dest: string, headers: Record<string, string> = {}): Promise<void> {
  if (from.b64) return writeFileSync(dest, Buffer.from(from.b64, "base64"))
  const url = from.url!
  if (url.startsWith("data:")) return writeFileSync(dest, Buffer.from(url.split(",")[1]!, "base64"))
  const res = await fetch(url, { headers })
  if (!res.ok) throw new Error(`download answered ${res.status}`)
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
}

/** Polls until `done` says the job is finished, or gives up after `minutes`. */
export async function poll<T>(check: () => Promise<T>, done: (t: T) => boolean, o: { every: number; minutes: number; what: string }): Promise<T> {
  const until = Date.now() + o.minutes * 60000
  for (;;) {
    const t = await check()
    if (done(t)) return t
    if (Date.now() > until) throw new Error(`${o.what} still not finished after ${o.minutes} min`)
    await sleep(o.every)
  }
}
