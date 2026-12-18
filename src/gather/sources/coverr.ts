// Coverr: modern stock video, free key (COVERR_API_KEY, from coverr.co/developers; 50 requests an hour on the free
// Demo tier). Licence: free for commercial use; apps on a Demo key must credit Coverr and the creator, which the
// credits file does. Premium (watermarked) and AI-generated clips are left out.
import { type Candidate } from "../stock"

type Hit = { id: string; title: string; description?: string; tags?: string[]; duration?: number; max_width?: number; max_height?: number; is_premium?: boolean; is_ai_generated?: boolean; creator?: { name?: string }; urls?: { mp4?: string; mp4_download?: string } }

export const coverrKey = () => process.env.COVERR_API_KEY

export async function coverr(query: string, limit = 6): Promise<Candidate[]> {
  const key = coverrKey()
  if (!key) throw new Error("no Coverr key: put COVERR_API_KEY=... in .env (free at coverr.co/developers)")
  const res = await fetch(`https://api.coverr.co/videos?query=${encodeURIComponent(query)}&page_size=20&urls=true&filter=is_premium:false`, { headers: { "x-api-key": key } })
  if (!res.ok) throw new Error(`api.coverr.co answered ${res.status}`)
  const data = (await res.json()) as { hits: Hit[] }
  return data.hits
    .filter((h) => !h.is_premium && !h.is_ai_generated && h.urls?.mp4_download && (h.max_width ?? 0) >= 1280)
    .slice(0, limit)
    .map((h) => ({ source: "coverr", kind: "video" as const, id: `coverr-${h.id}`, title: h.title, about: `${(h.tags ?? []).join(" ")} ${h.description ?? ""}`, url: `https://coverr.co/videos/${h.id}`, download: h.urls!.mp4_download!, page: `https://coverr.co/videos/${h.id}`, width: h.max_width ?? 1920, height: h.max_height ?? 1080, seconds: h.duration, license: "Coverr License (free, commercial use)", credit: `${h.creator?.name ? `${h.creator.name} / ` : ""}Coverr` }))
}
