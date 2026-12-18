// NASA Image and Video Library: launches, earth from orbit, space, aircraft, labs. No key. NASA media is generally
// not copyrighted (nasa.gov/nasa-brand-center/images-and-media); NASA asks to be credited and never to imply
// endorsement, so the credit names NASA and the centre.
import { json, type Candidate } from "../stock"

type Item = { href: string; data: { nasa_id: string; title: string; description?: string; keywords?: string[]; center?: string; secondary_creator?: string }[] }

export async function nasa(query: string, kind: "video" | "photo", limit = 6): Promise<Candidate[]> {
  const search = await json<{ collection: { items: Item[] } }>(`https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=${kind === "video" ? "video" : "image"}&page_size=${limit * 3}`)
  const out: Candidate[] = []
  for (const item of search.collection.items) {
    if (out.length >= limit) break
    const d = item.data[0]!
    // Some library items are third-party (a contractor's or an agency's footage, marked with ©): leave those out.
    if (/©|copyright/i.test(`${d.secondary_creator ?? ""} ${d.description ?? ""}`)) continue
    try {
      const files = (await json<string[]>(item.href)).map((u) => u.replace(/^http:/, "https:"))
      const ext = kind === "video" ? "mp4" : "jpg"
      const file = ["large", "medium", "orig"].map((size) => files.find((f) => f.endsWith(`~${size}.${ext}`))).find(Boolean)
      if (!file) continue
      const page = `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`
      out.push({ source: "nasa", kind, id: `nasa-${d.nasa_id}`, title: d.title, about: `${(d.keywords ?? []).join(" ")} ${(d.description ?? "").slice(0, 300)}`, url: page, download: file, page, width: 1920, height: 1080, license: "NASA media (not copyrighted; no endorsement implied)", credit: `NASA${d.center ? ` (${d.center})` : ""}` })
    } catch {
      continue
    }
  }
  return out
}
