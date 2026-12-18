// Openverse images: Creative Commons photos from Flickr, museums and other collections. No key. Only licences that
// allow commercial use and changes (a crop or a grade is a change), so no ND and no NC.
import { json, type Candidate } from "../stock"

type Result = { id: string; title?: string; url: string; creator?: string; license: string; license_version?: string; foreign_landing_url: string; width?: number; height?: number; source: string; mature?: boolean; tags?: { name: string }[] }

export async function openverseImages(query: string, limit = 6): Promise<Candidate[]> {
  const data = await json<{ results: Result[] }>(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license_type=commercial,modification&mature=false&page_size=20`)
  return data.results
    .filter((r) => !r.mature && !/nd|nc/i.test(r.license) && (r.width ?? 0) >= 1200)
    .slice(0, limit)
    .map((r) => {
      const license = r.license === "pdm" || r.license === "cc0" ? r.license.toUpperCase() : `CC ${r.license.toUpperCase()} ${r.license_version ?? ""}`.trim()
      const title = r.title || "Untitled"
      return { source: "openverse", kind: "photo" as const, id: `openverse-${r.id}`, title, about: (r.tags ?? []).map((t) => t.name).join(" "), url: r.url, download: r.url, page: r.foreign_landing_url, width: r.width ?? 0, height: r.height ?? 0, license, credit: `"${title}" by ${r.creator ?? "unknown"} (${r.source}), ${license}` }
    })
}
