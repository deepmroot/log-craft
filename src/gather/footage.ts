import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { say } from "../shared/run"
import { workDir } from "../shared/paths"
import { archiveFilms, commonsPhotos, pixabayVideos, type Candidate } from "./stock"

export type FootageShot = { id: string; want: string; pixabay?: string[]; archive?: string[]; commons?: string[] }
export type FootagePlan = { film: string; shots: FootageShot[] }

function esc(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")
}

async function safely(label: string, run: () => Promise<Candidate[]>): Promise<Candidate[]> {
  try {
    return await run()
  } catch (error) {
    say(`${label} failed: ${(error as Error).message}`)
    return []
  }
}

export async function findFootage(planFile: string): Promise<{ page: string; json: string; count: number }> {
  const plan = JSON.parse(readFileSync(planFile, "utf8")) as FootagePlan
  const dir = join(workDir, "footage", plan.film)
  mkdirSync(dir, { recursive: true })
  const results: { shot: FootageShot; candidates: Candidate[] }[] = []
  for (const shot of plan.shots) {
    say(`shot ${shot.id}: ${shot.want}`)
    const found: Candidate[] = []
    for (const q of shot.pixabay ?? []) found.push(...(await safely(`pixabay "${q}"`, () => pixabayVideos(q, 4))))
    for (const q of shot.archive ?? []) found.push(...(await safely(`archive "${q}"`, () => archiveFilms(q, 3))))
    for (const q of shot.commons ?? []) found.push(...(await safely(`commons "${q}"`, () => commonsPhotos(q, 5))))
    const unique = [...new Map(found.map((c) => [c.id, c])).values()]
    results.push({ shot, candidates: unique })
  }
  const json = join(dir, "candidates.json")
  writeFileSync(json, JSON.stringify(results, null, 2))
  const sections = results
    .map(({ shot, candidates }) => {
      const cards = candidates
        .map((c, n) => {
          const media = c.kind === "video" ? `<video src="${esc(c.download)}#t=1" controls preload="metadata" muted playsinline></video>` : `<img src="${esc(c.url)}" loading="lazy" alt="">`
          return `<figure>${media}<figcaption><b>${shot.id}.${n + 1}</b> ${esc(c.source)} · ${c.width}×${c.height}${c.seconds ? ` · ${Math.round(c.seconds)} s` : ""}<br><span>${esc(c.title.slice(0, 110))}</span><br><em>${esc(c.license)}</em> · <a href="${esc(c.page)}" target="_blank">source</a></figcaption></figure>`
        })
        .join("")
      return `<section><h2>${esc(shot.id)} · ${esc(shot.want)} <small>${candidates.length} found</small></h2><div class="grid">${cards || "<p>nothing found</p>"}</div></section>`
    })
    .join("\n")
  const page = join(dir, "review.html")
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><title>Footage review</title>
<style>body{margin:0;padding:16px;background:#0e0e0f;color:#e8e4dc;font:14px system-ui}h1{font-size:20px}h2{font-size:16px;margin:28px 0 10px}small{color:#888;font-weight:400}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}figure{margin:0;background:#1a1a1c;border-radius:10px;overflow:hidden}video,img{width:100%;aspect-ratio:16/9;object-fit:cover;background:#000;display:block}figcaption{padding:8px 10px;line-height:1.4}span{color:#aaa}em{color:#7fbf7f;font-style:normal}a{color:#8ab4ff}</style>
<h1>${esc(plan.film)}: footage candidates (pick by number, e.g. 4.2)</h1>
${sections}`,
  )
  const count = results.reduce((a, r) => a + r.candidates.length, 0)
  say(`review page: ${page} (${count} candidates)`)
  return { page, json, count }
}
