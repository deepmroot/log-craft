// Wikimedia Commons video: CC BY, CC BY-SA and public-domain footage on every subject. No key. Commons transcodes
// every upload, so the 1080p (or 720p) WebM is taken rather than the original, which can be gigabytes.
import { json, type Candidate } from "../stock"

type Page = { title: string; videoinfo?: { url: string; width: number; height: number; duration?: number; descriptionurl: string; extmetadata?: Record<string, { value: string }>; derivatives?: { src: string; transcodekey?: string; width?: number }[] }[] }

const freeLicense = /public domain|pd-|cc0|cc by|cc-by/i
const strip = (s?: string) => (s ?? "").replace(/<[^>]+>/g, "").trim()

export async function commonsVideos(query: string, limit = 6): Promise<Candidate[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${limit * 3}&gsrsearch=${encodeURIComponent(`${query} filetype:video`)}&prop=videoinfo&viprop=url|size|extmetadata|derivatives`
  const data = await json<{ query?: { pages: Record<string, Page> } }>(url)
  const out: Candidate[] = []
  for (const p of Object.values(data.query?.pages ?? {})) {
    const v = p.videoinfo?.[0]
    if (!v || v.width < 1280) continue
    const meta = v.extmetadata ?? {}
    const license = strip(meta.LicenseShortName?.value) || strip(meta.License?.value)
    if (!freeLicense.test(license) || /nd\b|-nd/i.test(license)) continue
    const pick = (key: string) => v.derivatives?.find((d) => d.transcodekey === key)?.src
    // Long files are fetched whole (Wikimedia refuses ranged reads), so they come as 720p.
    const file = ((v.duration ?? 0) > 60 ? pick("720p.vp9.webm") : undefined) ?? pick("1080p.vp9.webm") ?? pick("720p.vp9.webm") ?? v.url
    const title = p.title.replace(/^File:/, "")
    out.push({ source: "commonsVideo", kind: "video", id: `commons-${title.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 60)}`, title, about: strip(meta.ImageDescription?.value).slice(0, 300), url: v.url, download: file, page: v.descriptionurl, width: v.width, height: v.height, seconds: v.duration, license, credit: `${strip(meta.Artist?.value) || "Unknown"} / Wikimedia Commons (${license})` })
  }
  return out.slice(0, limit)
}
