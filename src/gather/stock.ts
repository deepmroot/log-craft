import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { say } from "../shared/run"

export type Candidate = {
  source: string
  kind: "video" | "photo" | "audio"
  id: string
  title: string
  url: string
  download: string
  page: string
  width: number
  height: number
  seconds?: number
  license: string
  credit: string
  /** Words the source gives about it (tags, keywords, description), for ranking. */
  about?: string
}

// Wikimedia throttles generic user agents hard; a descriptive one (no personal details) gets through.
export const ua = { "user-agent": "log-craft/0.3 (open-source video tool)" }

// Commons answers 429 to bursts: space the calls out and wait when it asks.
const commonsGap = 3000
let commonsNext = 0

export async function commonsTurn(): Promise<void> {
  const wait = commonsNext - Date.now()
  commonsNext = Math.max(Date.now(), commonsNext) + commonsGap
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
}

export function pixabayKey(): string | undefined {
  const file = process.env.PIXABAY_KEY_FILE ?? join(homedir(), ".config", "listeningkit", "pixabay-key.txt")
  return process.env.PIXABAY_KEY || process.env.PIXABAY_API_KEY || (existsSync(file) ? readFileSync(file, "utf8").trim() : undefined)
}

export async function json<T>(url: string): Promise<T> {
  const commons = new URL(url).host === "commons.wikimedia.org"
  if (commons) await commonsTurn()
  let res = await fetch(url, { headers: ua })
  for (let tries = 0; commons && res.status === 429 && tries < 2; tries++) {
    const seconds = Math.min(90, Number(res.headers.get("retry-after")) || 30)
    say(`Commons asked to slow down: waiting ${seconds} s`)
    await new Promise((r) => setTimeout(r, seconds * 1000))
    commonsNext = Date.now() + commonsGap
    res = await fetch(url, { headers: ua })
  }
  // A gateway timeout is usually one slow moment: try once more.
  if (res.status >= 502 && res.status <= 504) {
    await new Promise((r) => setTimeout(r, 2000))
    res = await fetch(url, { headers: ua })
  }
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`)
  return (await res.json()) as T
}

type PixabayHit = { id: number; pageURL: string; tags: string; duration: number; user: string; videos: Record<string, { url: string; width: number; height: number }> }

export async function pixabayVideos(query: string, limit = 6): Promise<Candidate[]> {
  const key = pixabayKey()
  if (!key) throw new Error("no Pixabay key: put PIXABAY_KEY=... in .env (free at pixabay.com/api/docs)")
  const data = await json<{ hits: PixabayHit[] }>(`https://pixabay.com/api/videos/?key=${key}&q=${encodeURIComponent(query)}&per_page=40&safesearch=true`)
  return data.hits
    .filter((h) => !/ai generated|ai-generated|generative/i.test(h.tags))
    .map((h) => {
      const v = h.videos.large?.url ? h.videos.large : h.videos.medium!
      return { source: "pixabay" as const, kind: "video" as const, id: `pixabay-${h.id}`, title: h.tags, about: h.tags, url: v.url, download: v.url, page: h.pageURL, width: v.width, height: v.height, seconds: h.duration, license: "Pixabay Content License", credit: `${h.user} on Pixabay` }
    })
    .filter((c) => c.width >= 1280 && (c.seconds ?? 0) >= 5)
    .slice(0, limit)
}

type ArchiveDoc = { identifier: string; title: string; licenseurl?: string; year?: string; collection?: string | string[] }
type ArchiveFile = { name: string; format: string; size?: string; length?: string; width?: string; height?: string }

export async function archiveFilms(query: string, limit = 4): Promise<Candidate[]> {
  const q = `(${query}) AND mediatype:movies AND (collection:prelinger OR collection:prelinger_library OR licenseurl:*publicdomain*)`
  const search = await json<{ response: { docs: ArchiveDoc[] } }>(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=licenseurl&fl[]=year&fl[]=collection&rows=${limit * 4}&output=json`)
  const out: Candidate[] = []
  // Prelinger films are curated and public domain; anything else here is only tagged public domain by its uploader.
  const prelinger = (d: ArchiveDoc) => [d.collection ?? []].flat().some((c) => c.startsWith("prelinger"))
  const docs = [...search.response.docs].sort((a, b) => Number(prelinger(b)) - Number(prelinger(a)))
  for (const doc of docs) {
    if (out.length >= limit) break
    try {
      const meta = await json<{ files: ArchiveFile[]; metadata: { licenseurl?: string } }>(`https://archive.org/metadata/${doc.identifier}`)
      const mp4 = meta.files.filter((f) => /mpeg4|h\.264|512kb/i.test(f.format) && f.name.endsWith(".mp4")).sort((a, b) => Number(b.size ?? 0) - Number(a.size ?? 0))[0]
      if (!mp4) continue
      const license = meta.metadata.licenseurl ?? doc.licenseurl ?? "Public domain (Prelinger Archives)"
      out.push({ source: "archive", kind: "video", id: `archive-${doc.identifier}`, title: `${doc.title}${doc.year ? ` (${doc.year})` : ""}`, url: `https://archive.org/details/${doc.identifier}`, download: `https://archive.org/download/${doc.identifier}/${encodeURIComponent(mp4.name)}`, page: `https://archive.org/details/${doc.identifier}`, width: Number(mp4.width ?? 640), height: Number(mp4.height ?? 480), seconds: mp4.length ? Number(mp4.length) : undefined, license, credit: "Internet Archive, Prelinger Archives" })
    } catch {
      continue
    }
  }
  return out
}

type CommonsPage = { title: string; imageinfo?: { url: string; thumburl?: string; width: number; height: number; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }

const freeLicense = /public domain|pd-|cc0|cc by|cc-by|cc by-sa|cc-by-sa/i

export async function commonsPhotos(query: string, limit = 6): Promise<Candidate[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${limit * 3}&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=2400`
  const data = await json<{ query?: { pages: Record<string, CommonsPage> } }>(url)
  const strip = (s?: string) => (s ?? "").replace(/<[^>]+>/g, "").trim()
  return Object.values(data.query?.pages ?? {})
    .map((p) => {
      const info = p.imageinfo?.[0]
      if (!info) return undefined
      const meta = info.extmetadata ?? {}
      const license = strip(meta.LicenseShortName?.value) || strip(meta.License?.value)
      return { source: "commons" as const, kind: "photo" as const, id: `commons-${p.title.replace(/^File:/, "").replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 60)}`, title: p.title.replace(/^File:/, ""), url: info.url, download: info.thumburl ?? info.url, page: info.descriptionurl, width: info.width, height: info.height, license, credit: `${strip(meta.Artist?.value) || "Unknown"} / Wikimedia Commons (${license})` }
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c) && freeLicense.test(c!.license) && /\.(jpe?g|png|tif)$/i.test(c!.title) && c!.width >= 600)
    .slice(0, limit)
}

type OpenverseAudio = { id: string; title: string; url: string; creator?: string; license: string; license_version?: string; foreign_landing_url: string; duration?: number; source: string; filetype?: string; mature?: boolean }

/** Creative Commons music from Openverse (Jamendo, ccMixter, Freesound and others), no key needed. Only licences that
 * allow commercial use and changes: syncing music to a video counts as a change, so no-derivatives (ND) is out. */
export async function openverseMusic(query: string, limit = 8, minSeconds = 30): Promise<Candidate[]> {
  const data = await json<{ results: OpenverseAudio[] }>(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(query)}&license_type=commercial,modification&category=music&mature=false&page_size=20`)
  return data.results
    .filter((r) => !r.mature && !/nd/i.test(r.license) && (r.duration ?? 0) >= minSeconds * 1000)
    .map((r) => {
      const license = `CC ${r.license.toUpperCase()} ${r.license_version ?? ""}`.trim()
      return { source: "openverse" as const, kind: "audio" as const, id: `openverse-${r.id}`, title: r.title, url: r.url, download: r.url, page: r.foreign_landing_url, width: 0, height: 0, seconds: (r.duration ?? 0) / 1000, license, credit: `"${r.title}" by ${r.creator ?? "unknown"} (${r.source}), ${license}` }
    })
    .slice(0, limit)
}

export async function downloadTo(c: Candidate, file: string): Promise<void> {
  if (existsSync(file)) return
  say(`downloading ${c.source} ${c.id}`)
  if (c.source === "commons") await commonsTurn()
  let res = await fetch(c.download, { headers: ua })
  for (let tries = 0; res.status === 429 && tries < 3; tries++) {
    const seconds = Math.min(90, Math.max(Number(res.headers.get("retry-after")) || 0, 15 * 2 ** tries))
    say(`${c.source} asked to slow down: waiting ${seconds} s`)
    await new Promise((r) => setTimeout(r, seconds * 1000))
    res = await fetch(c.download, { headers: ua })
  }
  if (!res.ok) throw new Error(`download ${c.id} answered ${res.status}`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
}
