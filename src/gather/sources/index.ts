// The source router: one search over every footage, photo and music library log-craft knows. Each source is a small
// file with a search function; the router asks every source that is ready (keyless, or its key is set) at once,
// ranks what comes back against the query, skips what the channel used before, and downloads only the part of a
// long film that a shot can use. A plan or a shot can name the sources it wants ("sources": ["nasa"]).
import { existsSync, renameSync, rmSync, statSync } from "node:fs"
import { run, say } from "../../shared/run"
import { archiveFilms, commonsPhotos, downloadTo, openverseMusic, pixabayKey, pixabayVideos, ua, type Candidate } from "../stock"
import { commonsVideos } from "./commonsVideo"
import { coverr, coverrKey } from "./coverr"
import { nasa } from "./nasa"
import { openverseImages } from "./openverseImages"

export type Want = "video" | "photo" | "audio"
export type Source = {
  id: string
  label: string
  /** What it has, in the order it is good at them. */
  kinds: Want[]
  /** The .env key it needs, if any, and where to get one. */
  key?: { name: string; get: string; ready: () => boolean }
  license: string
  search: (query: string, kind: Want, limit: number) => Promise<Candidate[]>
}

export const sources: Source[] = [
  { id: "pixabay", label: "Pixabay: modern stock video", kinds: ["video"], key: { name: "PIXABAY_KEY", get: "pixabay.com/api/docs", ready: () => Boolean(pixabayKey()) }, license: "Pixabay Content License", search: (q, _k, n) => pixabayVideos(q, n) },
  { id: "coverr", label: "Coverr: modern stock video", kinds: ["video"], key: { name: "COVERR_API_KEY", get: "coverr.co/developers", ready: () => Boolean(coverrKey()) }, license: "Coverr License (credit Coverr on a free key)", search: (q, _k, n) => coverr(q, n) },
  { id: "nasa", label: "NASA Image and Video Library: space, launches, earth, aircraft", kinds: ["video", "photo"], license: "NASA media, not copyrighted", search: (q, k, n) => nasa(q, k === "video" ? "video" : "photo", n) },
  { id: "commonsVideo", label: "Wikimedia Commons video: every subject", kinds: ["video"], license: "CC BY, CC BY-SA, public domain", search: (q, _k, n) => commonsVideos(q, n) },
  { id: "archive", label: "Internet Archive (Prelinger): public-domain film, 1920s to 1980s", kinds: ["video"], license: "Public domain", search: (q, _k, n) => archiveFilms(q, Math.min(n, 4)) },
  { id: "commons", label: "Wikimedia Commons photos: every subject, history", kinds: ["photo"], license: "CC BY, CC BY-SA, public domain", search: (q, _k, n) => commonsPhotos(q, n) },
  { id: "openverse", label: "Openverse: Creative Commons photos and music", kinds: ["photo", "audio"], license: "CC BY, CC BY-SA, CC0", search: (q, k, n) => (k === "audio" ? openverseMusic(q, n) : openverseImages(q, n)) },
]

export const isReady = (s: Source) => !s.key || s.key.ready()

const stop = new Set(["a", "an", "the", "of", "and", "or", "in", "on", "at", "to", "for", "with", "from", "by"])
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !stop.has(w))

/** How well a candidate fits the query, 0 to about 1.2: the share of the query's words found in its title (a whole
 * word) or only in its tags and description (0.6 of one), with a nudge for short, sharp clips. A word counts if it
 * starts one of theirs, so "roast" finds "roasting". */
export function score(query: string, c: Candidate): number {
  const want = words(query)
  const near = (have: string[], w: string) => have.some((h) => h.startsWith(w) || w.startsWith(h))
  const title = words(c.title)
  const about = words(c.about ?? "")
  const hits = want.reduce((sum, w) => sum + (near(title, w) ? 1 : near(about, w) ? 0.6 : 0), 0)
  let s = want.length ? hits / want.length : 0
  if (c.kind === "video" && c.seconds !== undefined) s += c.seconds <= 60 ? 0.1 : c.seconds > 600 ? -0.1 : 0
  if (c.width >= 1280) s += 0.05
  return Math.round(s * 1000) / 1000
}

/** Candidates best first; ties keep the order of the source list (modern stock first). */
export function rank(query: string, found: Candidate[]): Candidate[] {
  const order = (c: Candidate) => sources.findIndex((s) => s.id === c.source)
  return [...found].map((c) => ({ c, s: score(query, c) })).sort((a, b) => b.s - a.s || order(a.c) - order(b.c)).map((x) => x.c)
}

const withTimeout = <T>(p: Promise<T>, ms: number, what: string) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${what} took over ${ms / 1000} s`)), ms))])

/** Searches every ready source that has `kind` (or only `only`), fewer words at a time until something new turns up. */
export async function route(query: string, kind: Want, o: { avoid?: Set<string>; only?: string[] } = {}): Promise<{ pick: Candidate; query: string; asked: string[] }> {
  const named = o.only?.length ? o.only : undefined
  const unknown = (named ?? []).filter((id) => !sources.some((s) => s.id === id))
  if (unknown.length) throw new Error(`unknown source ${unknown.join(", ")}; sources: ${sources.map((s) => s.id).join(", ")}`)
  const pool = sources.filter((s) => s.kinds.includes(kind) && (named ? named.includes(s.id) : true))
  const ready = pool.filter(isReady)
  for (const s of pool.filter((x) => !isReady(x))) if (named) say(`${s.id} needs ${s.key!.name} in .env (free at ${s.key!.get}); skipping it`)
  if (!ready.length) throw new Error(`no ${kind} source is ready${named ? ` among ${named.join(", ")}` : ""}: run log-craft doctor`)
  const avoid = o.avoid ?? new Set<string>()
  const all = words(query).length ? query.split(/\s+/).filter(Boolean) : [query]
  for (let n = all.length; n >= 1; n--) {
    const q = all.slice(0, n).join(" ")
    const found = (
      await Promise.all(
        ready.map((s) =>
          withTimeout(s.search(q, kind, 6), 45000, s.id).catch((e: Error) => {
            say(`${s.id}: ${e.message}`)
            return [] as Candidate[]
          }),
        ),
      )
    ).flat()
    const fresh = rank(q, found.filter((c) => c.kind === kind && !avoid.has(c.id) && !avoid.has(c.download)))
    if (fresh.length) {
      const pick = fresh[0]!
      if (n < all.length) say(`nothing for "${query}"; using a match for "${q}": check it on the contact sheet`)
      say(`picked ${pick.source}: ${pick.title.slice(0, 70)} (of ${fresh.length} from ${[...new Set(fresh.map((c) => c.source))].join(", ")})`)
      return { pick, query: q, asked: ready.map((s) => s.id) }
    }
  }
  throw new Error(`nothing new found for "${query}" (${kind}) in ${ready.map((s) => s.id).join(", ")}, even with fewer words: change the query or give src`)
}

/** Downloads a candidate. Video always lands as an H.264 .mp4 the renderer reads; a long film or a WebM is cut to a
 * 30 s window (a quarter of the way in, past the titles) straight from the server, so a 10-minute film isn't fetched
 * whole. Returns where the window starts in the original, for the credits. */
export async function fetchClip(c: Candidate, file: string): Promise<{ start: number }> {
  if (existsSync(file)) return { start: 0 }
  const isMp4 = /\.mp4($|\?)/i.test(new URL(c.download).pathname) || c.source === "coverr" || c.source === "pixabay"
  if (c.kind !== "video" || (isMp4 && c.seconds !== undefined && c.seconds <= 60)) {
    await downloadTo(c, file)
    return { start: 0 }
  }
  let seconds = c.seconds
  if (seconds === undefined) {
    const probe = await run("ffprobe", ["-v", "error", "-user_agent", `"${ua["user-agent"]}"`, "-show_entries", "format=duration", "-of", "csv=p=0", `"${c.download}"`], { quiet: true })
    seconds = Number(probe.stdout.trim()) || 0
  }
  const start = seconds > 60 ? Math.round(seconds * 0.25) : 0
  // Wikimedia's file server answers ffmpeg's many range requests with 429, so Commons files are fetched whole (they
  // are short, and long ones come as 720p) with the usual backoff, then cut here. Other servers stream the window.
  let input = c.download
  const whole = `${file}.source`
  if (c.source.startsWith("commons")) {
    await downloadTo({ ...c, kind: "photo" }, whole)
    input = whole
  } else say(`downloading ${c.source} ${c.id}${seconds > 60 ? ` (30 s from ${start} s of ${Math.round(seconds)} s)` : ""}`)
  const part = `${file}.part.mp4`
  const r = await run("ffmpeg", ["-v", "error", "-y", ...(input === whole ? [] : ["-user_agent", `"${ua["user-agent"]}"`]), "-ss", String(start), "-i", `"${input}"`, "-t", "30", "-an", "-vf", `"scale=-2:'min(1080,ih)'"`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", `"${part}"`], { quiet: true })
  rmSync(whole, { force: true })
  // ffmpeg can exit 0 with an empty file when a server refused it part way.
  if (r.code !== 0 || !existsSync(part) || statSync(part).size < 20000) {
    rmSync(part, { force: true })
    throw new Error(`could not download ${c.id}: ${r.stderr.trim().split(/\r?\n/).pop() || "the file came out empty"}`)
  }
  renameSync(part, file)
  return { start }
}
