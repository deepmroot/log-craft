import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { extname, join } from "node:path"
import { workDir } from "../shared/paths"
import { say } from "../shared/run"
import type { Asset } from "../film/types"
import type { Candidate } from "./stock"

const ua = { "user-agent": "media-search/1.0" }

/** Downloads the picked candidates ("4.10" = shot 4, candidate 10) and records where each came from. */
export async function fetchPicks(film: string, picks: Record<string, string>, dir: string): Promise<Record<string, Asset>> {
  const found = JSON.parse(readFileSync(join(workDir, "footage", film, "candidates.json"), "utf8")) as { shot: { id: string }; candidates: Candidate[] }[]
  mkdirSync(dir, { recursive: true })
  const ledger: Record<string, Asset> = {}
  for (const [name, pick] of Object.entries(picks)) {
    const [shot, n] = pick.split(".")
    const c = found.find((r) => r.shot.id === shot)?.candidates[Number(n) - 1]
    if (!c) throw new Error(`no candidate ${pick}`)
    const ext = c.kind === "video" ? ".mp4" : extname(c.title).toLowerCase().replace(".jpeg", ".jpg") || ".jpg"
    const file = `${name}${ext}`
    const url = c.source === "commons" ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(c.title)}?width=2560` : c.download
    if (!existsSync(join(dir, file))) {
      say(`downloading ${pick} (${c.source}) as ${file}`)
      const res = await fetch(url, { headers: ua })
      if (!res.ok) throw new Error(`${pick} answered ${res.status}`)
      writeFileSync(join(dir, file), Buffer.from(await res.arrayBuffer()))
      await new Promise((r) => setTimeout(r, 2500))
    }
    ledger[file] = { source: c.source, author: c.credit, license: c.license, page: c.page }
  }
  return ledger
}
