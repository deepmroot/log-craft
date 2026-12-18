// `plan`: from a short plan.json (the story's beats as shots with a length in beats, and a search query or a file for
// each picture) to a full film.json the engine renders. log-craft does the parts an agent shouldn't guess: the
// music's beats and drop, placing every shot on the grid so the drop shot lands on the drop, finding and downloading
// free footage and photos for each query (skipping anything this channel has used before), and the credits ledger.
// The format is in docs/plan.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path"
import { readHistory } from "../channel"
import { route, type Prefs } from "../router/catalog"
import { ffmpeg } from "../score"
import { recorded, speak } from "../voice"

/** ElevenLabs voices known by name; any other voice is given by `voice.id`. */
export const elevenVoices: Record<string, string> = { steven: "VMCgCMbBs53ElBxVD4VB" }
import { repoRoot, workDir } from "../shared/paths"
import { run, say } from "../shared/run"
import { tools } from "../setup/tools"
import { freshLook, noteLook, readLook, type TrailerShot } from "../trailer"

export type PlanShot = { kind: string; beats?: number; find?: string; make?: string; drop?: boolean; say?: string; src?: string; text?: string; logos?: string[]; a?: PlanShot; b?: PlanShot; [key: string]: unknown }
export type Plan = {
  title: string
  idea?: string
  style: string
  channel?: string
  story?: string
  /** The video this plan remakes (from `reverse`); a render is then compared with it. */
  reference?: string
  accent?: [number, number, number]
  size?: [number, number]
  /** file: your own track; find: search free music; make: generate it (paid providers need --spend). */
  music: { file?: string; find?: string; make?: string; gain?: number; drop?: number }
  footage?: "stock" | "archive"
  /** Which sources to search (ids from log-craft doctor); every ready source when left out. A shot can name its own. */
  sources?: string[]
  /** Router preferences for everything this plan finds or makes: only, ignore, order, sort, maxCost. */
  route?: Pick<Prefs, "only" | "ignore" | "order" | "sort" | "maxCost">
  /** "make": a shot whose find comes back empty is generated from the same words instead (needs --spend if paid). */
  fallback?: "make"
  /** A look from styles/launchTrailer/looks by name, or { base, ...changes }. Without one, the least recently used. */
  look?: string | ({ base?: string } & Record<string, unknown>)
  voice?: { engine?: "kokoro" | "elevenlabs"; name?: string; id?: string; speed?: number; gain?: number }
  shots: PlanShot[]
  lines?: { at?: number; src: string; from: number; to: number; shot?: number }[]
  fx?: unknown[]
  /** Credits for files the plan gives by src (found pictures and music are credited automatically). */
  credits?: Credit[]
}
export type Track = { seconds: number; beat: number; beats: number[]; drop: number | null }
export type Credit = { shot: number; file: string; source: string; page: string; license: string; credit: string; title: string; ai?: boolean }

/** Shapes the dot shots draw themselves; any other shape is a path to a logo. */
const builtInShapes = ["keyhole", "play", "circle"]

/** Which kinds need a picture, and whether it's moving. */
const needs: Record<string, "video" | "photo" | undefined> = { video: "video", crt: "video", photo: "photo", number: "photo", glitch: "photo", pair: "photo", word: "photo", portrait: undefined, logo: undefined }
const required: Record<string, string[]> = {
  video: ["src"], photo: ["src"], portrait: ["src"], text: ["text"], number: ["text", "src"], word: ["text"], chrome: ["text"], prompt: ["text"],
  cart: ["item", "qty"], dock: ["logos"], radar: [], headline: ["kicker", "lines", "source"], pair: ["plain", "italic"], crt: ["src"],
  flicker: ["a", "b"], glitch: ["src"], logo: ["src"], smear: ["text"],
  dots: ["shape"], converge: ["shape"], mosaic: ["shape", "photos"], globe: [], endcard: ["src", "name"],
  citymap: ["streets", "points"], bizcard: ["streets", "name", "rows"], titleglobe: ["title"], spot: ["scene"],
}

/** Everything wrong with a plan, before any download or render. */
export function problems(plan: Plan): string[] {
  const out: string[] = []
  if (!plan.title) out.push("no title")
  if (!plan.music?.file && !plan.music?.find && !plan.music?.make) out.push("no music: give music.file, music.find to search free music, or music.make to generate it")
  if (!plan.shots?.length) out.push("no shots")
  const check = (s: PlanShot, where: string) => {
    if (!(s.kind in required)) return out.push(`${where}: unknown kind "${s.kind}" (one of ${Object.keys(required).join(", ")})`)
    for (const field of required[s.kind]!) if (s[field] === undefined && !(field === "src" && (s.find || s.make))) out.push(`${where} (${s.kind}): needs ${field === "src" ? "src, find or make" : field}`)
    if ((s.find || s.make) && !needs[s.kind]) out.push(`${where} (${s.kind}): can't search for or make this kind; give src`)
    if (s.a) check(s.a, `${where}.a`)
    if (s.b) check(s.b, `${where}.b`)
  }
  plan.shots?.forEach((s, n) => {
    check(s, `shot ${n + 1}`)
    if (s.beats !== undefined && !(s.beats > 0)) out.push(`shot ${n + 1}: beats must be above 0`)
  })
  if ((plan.shots ?? []).filter((s) => s.drop).length > 1) out.push("only one shot can be the drop")
  return out
}

function python(script: string, args: string[]): string {
  const exe = existsSync(tools.python) ? tools.python : "python"
  const r = Bun.spawnSync([exe, "-X", "utf8", join(repoRoot, "src", "trailer", script), ...args], { env: process.env, stderr: "pipe" })
  if (r.exitCode !== 0) throw new Error(`${script} failed: ${r.stderr.toString().trim().split("\n").pop()}`)
  return r.stdout.toString()
}

/** The music's beats and drop, cached next to the downloads. */
export function readTrack(file: string, cacheDir: string): Track {
  const cache = join(cacheDir, `${basename(file, extname(file))}-track.json`)
  if (!existsSync(cache)) {
    const track = JSON.parse(python("beats.py", [file]).trim().split("\n").pop()!) as Track
    // Beat trackers often lock onto double time; a trailer cut sits below about 150 BPM, so halve anything faster.
    while (track.beat < 0.4 && track.beats.length > 2) {
      track.beats = track.beats.filter((_, n) => n % 2 === 0)
      track.beat *= 2
    }
    writeFileSync(cache, JSON.stringify(track))
  }
  return JSON.parse(readFileSync(cache, "utf8")) as Track
}

/** The same grid render.py cuts on: the found beats, extended at the tempo before the first and after the last. */
export function gridOf(track: Track): number[] {
  const { beats, beat } = track
  if (!beats.length) return Array.from({ length: Math.ceil(track.seconds / beat) + 2 }, (_, k) => Math.round(k * beat * 1000) / 1000)
  const before = Array.from({ length: Math.floor(beats[0]! / beat) + 1 }, (_, k) => beats[0]! - beat * (Math.floor(beats[0]! / beat) + 1 - k))
  const after = Array.from({ length: 64 }, (_, k) => beats[beats.length - 1]! + beat * (k + 1))
  return [...before, ...beats, ...after].map((t) => Math.round(t * 1000) / 1000)
}

/** The time of a beat on the grid; a fraction (a half beat) lands between two beats. */
export function timeAt(grid: number[], beat: number): number {
  const k = Math.floor(beat)
  const a = grid[Math.min(k, grid.length - 1)]!
  const b = grid[Math.min(k + 1, grid.length - 1)]!
  return Math.round((a + (b - a) * (beat - k)) * 1000) / 1000
}

/** The grid index nearest a time. */
export function nearest(grid: number[], t: number): number {
  return grid.reduce((best, g, n) => (Math.abs(g - t) < Math.abs(grid[best]! - t) ? n : best), 0)
}

/** Beats per shot, stretched or squeezed (whole beats, at least one each) so the shots before the drop fill exactly
 * `beatsToDrop` beats and the drop shot starts on the drop. */
export function fitToDrop(lengths: number[], dropShot: number, beatsToDrop: number): number[] {
  // Half-beat shots: fit in half beats, so a half-beat cut stays a half beat.
  if (lengths.slice(0, Math.max(0, dropShot)).some((b) => !Number.isInteger(b))) return fitToDrop(lengths.map((b) => b * 2), dropShot, beatsToDrop * 2).map((b) => b / 2)
  if (dropShot <= 0 || beatsToDrop < dropShot) return lengths
  const before = lengths.slice(0, dropShot)
  const total = before.reduce((a, b) => a + b, 0)
  const scaled = before.map((b) => Math.max(1, Math.round((b * beatsToDrop) / total)))
  let diff = beatsToDrop - scaled.reduce((a, b) => a + b, 0)
  while (diff !== 0) {
    const order = scaled.map((v, i) => [v, i] as const).sort((x, y) => (diff > 0 ? x[0] - y[0] : y[0] - x[0]))
    const [, i] = order[0]!
    scaled[i]! += diff > 0 ? 1 : -1
    diff += diff > 0 ? -1 : 1
  }
  return [...scaled, ...lengths.slice(dropShot)]
}

/** Turns plan.json into film.json (next to it) plus credits.json, downloading what the plan asks to find. */
export async function compilePlan(planFile: string, o: { name?: string; spend?: boolean; look?: string } = {}): Promise<{ film: string; credits: string; seconds: number; drop: number | null; shots: number; found: number; warnings: string[]; look: string; chosen: boolean }> {
  const file = resolve(planFile)
  const plan = JSON.parse(readFileSync(file, "utf8")) as Plan
  const wrong = problems(plan)
  if (wrong.length) throw new Error(`the plan has problems:\n  ${wrong.join("\n  ")}`)
  const dir = dirname(file)
  const name = o.name ?? basename(dir)
  const assets = join(workDir, "plan", name)
  mkdirSync(assets, { recursive: true })
  const locate = (p: string) => (isAbsolute(p) ? p : existsSync(resolve(dir, p)) ? resolve(dir, p) : join(repoRoot, p))
  const rel = (p: string) => relative(repoRoot, p).replaceAll("\\", "/")

  const used = new Set<string>(plan.channel ? readHistory(plan.channel).flatMap((h) => [...h.assets, ...h.music]) : [])
  const credits: Credit[] = [...(plan.credits ?? [])]
  // Everything found or made goes through the router, with the plan's preferences, the owner's --spend, and a usage log.
  const usage = join(assets, "usage.jsonl")
  const prefs: Prefs = { ...plan.route, spend: o.spend, usage }
  const aspect: "16:9" | "9:16" | "1:1" = plan.size && plan.size[1] > plan.size[0] ? "9:16" : plan.size && plan.size[0] === plan.size[1] ? "1:1" : "16:9"
  let music: string
  if (plan.music.file) {
    music = locate(plan.music.file)
    if (!existsSync(music)) throw new Error(`music not found: ${plan.music.file}`)
  } else {
    const making = Boolean(plan.music.make)
    say(making ? `making music: ${plan.music.make}` : `searching free music: ${plan.music.find}`)
    const m = await route("music", { prompt: (plan.music.make ?? plan.music.find)!, seconds: 45, avoid: used }, join(assets, `music-${(plan.music.make ?? plan.music.find)!.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 30)}`), { ...prefs, how: making ? "make" : "find" })
    music = m.file
    used.add(m.id ?? m.file)
    credits.push({ shot: 0, file: rel(music), source: m.provider, page: m.page ?? "", license: m.license, credit: m.credit, title: m.title, ...(m.ai ? { ai: true } : {}) })
  }
  say("finding the music's beats and drop")
  let track = readTrack(music, assets)
  let wantedDrop = plan.music.drop ?? track.drop
  // A whole song is longer than the film: cut the window that has the drop where the plan wants it.
  const dropAt = plan.shots.findIndex((s) => s.drop)
  const lead = (dropAt < 0 ? 0 : plan.shots.slice(0, dropAt).reduce((t, s) => t + (s.beats ?? 2), 0)) * track.beat
  const needed = plan.shots.reduce((t, s) => t + (s.beats ?? 2), 0) * track.beat + 1.5
  if (track.seconds > needed + 6) {
    const full = gridOf(track)
    const from = dropAt >= 0 && wantedDrop !== null && wantedDrop !== undefined ? Math.max(0, full[nearest(full, wantedDrop - lead)]!) : 0
    const cut = join(assets, `${basename(music, extname(music))}-cut${Math.round(from * 10)}.wav`)
    if (!existsSync(cut)) await ffmpeg(["-v", "error", "-y", "-ss", from.toFixed(3), "-t", needed.toFixed(3), "-i", music, "-af", `afade=t=in:d=0.03,afade=t=out:st=${(needed - 1.5).toFixed(3)}:d=1.5`, "-ar", "44100", cut])
    say(`using ${needed.toFixed(1)} s of the track from ${from.toFixed(1)} s`)
    if (wantedDrop !== null && wantedDrop !== undefined) wantedDrop -= from
    music = cut
    track = readTrack(music, assets)
  }
  const grid = gridOf(track)
  const startBeat = nearest(grid, 0)
  const wanted = wantedDrop
  const dropBeat = wanted === null || wanted === undefined ? -1 : nearest(grid, wanted)
  const drop = dropBeat < 0 ? null : grid[dropBeat]!
  const dropShot = plan.shots.findIndex((s) => s.drop)
  const lengths = fitToDrop(plan.shots.map((s) => s.beats ?? 2), dropShot, dropBeat - startBeat)

  let found = 0
  const chosen = Boolean(o.look ?? plan.look)
  const lookName = o.look ?? (typeof plan.look === "string" ? plan.look : (plan.look?.base ?? freshLook(plan.channel ? readHistory(plan.channel) : [])))
  const { base: _base, ...lookChanges } = typeof plan.look === "object" && !o.look ? plan.look : {}
  const look = { ...readLook(lookName).look, ...lookChanges }
  say(`look: ${lookName}${chosen ? "" : " (none chosen; the least recently used. Compare them with log-craft frames)"}`)
  const fill = async (s: PlanShot, n: number, seconds: number): Promise<TrailerShot> => {
    const { beats: _b, find: query, make: makeWith, drop: _d, say: _s, sources: shotSources, a, b, ...rest } = s
    const out: TrailerShot = { ...rest, kind: s.kind, at: 0 }
    if (a) out.a = await fill(a, n, seconds)
    if (b) out.b = await fill(b, n, seconds)
    if ((query || makeWith) && !s.src) {
      const moving = needs[s.kind] === "video"
      const base = join(assets, `${String(n + 1).padStart(2, "0")}-${(makeWith ?? query)!.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 40)}`)
      const findIt = () => route(moving ? "footage" : "photo", { prompt: query!, avoid: used, sources: (shotSources as string[] | undefined) ?? plan.sources ?? (plan.footage === "archive" ? ["archive"] : undefined) }, base, { ...prefs, how: "find" })
      const makeIt = (prompt: string) => route(moving ? "video" : "image", { prompt, seconds: Math.max(2, Math.ceil(seconds + 1)), aspect }, base, { ...prefs, how: "make" })
      let m
      if (makeWith) m = await makeIt(makeWith)
      else
        try {
          m = await findIt()
        } catch (e) {
          if (plan.fallback !== "make") throw e
          say(`${(e as Error).message.split("\n")[0]}; making it instead`)
          m = await makeIt(query!)
        }
      used.add(m.id ?? m.file)
      if (m.start) m.title = `${m.title} (from ${Math.floor(m.start / 60)}:${String(m.start % 60).padStart(2, "0")})`
      out.src = rel(m.file)
      if (moving && out.from === undefined) {
        // Clips start 2 s in (a long film was already cut to a window past its titles when it was downloaded); a
        // generated clip is exactly as long as the shot, so it starts at 0.
        const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", `"${m.file}"`], { quiet: true })
        const length = Number(probe.stdout.trim()) || 4
        out.from = m.ai ? 0 : length > 60 ? Math.round(length * 0.25) : Math.min(2, Math.max(0, length / 4))
      }
      credits.push({ shot: n + 1, file: rel(m.file), source: m.provider, page: m.page ?? "", license: m.license, credit: m.credit, title: m.title, ...(m.ai ? { ai: true } : {}) })
      found++
    } else if (s.src) out.src = rel(locate(s.src))
    if (Array.isArray(out.logos)) out.logos = (out.logos as string[]).map((l) => rel(locate(l)))
    if (Array.isArray(out.photos) && out.photos.length) out.photos = (out.photos as string[]).map((l) => rel(locate(l)))
    if (typeof out.shape === "string" && !builtInShapes.includes(out.shape)) out.shape = rel(locate(out.shape))
    return out
  }

  const shots: TrailerShot[] = []
  let beat = startBeat
  for (const [n, s] of plan.shots.entries()) {
    say(`shot ${n + 1}/${plan.shots.length} ${s.kind}${s.make ? `: make "${s.make}"` : s.find ? `: ${s.find}` : ""}`)
    const shot = await fill(s, n, lengths[n]! * track.beat)
    shot.at = n === 0 ? 0 : timeAt(grid, beat)
    shot.exact = true
    shots.push(shot)
    beat += lengths[n]!
  }
  const end = Math.min(track.seconds, timeAt(grid, beat))
  const shotStart = (n: number) => (n < 0 ? null : Number(shots[n]!.at))
  const lines: Record<string, unknown>[] = (plan.lines ?? []).map((l) => ({ ...l, src: rel(locate(l.src)), at: l.at ?? shotStart(l.shot !== undefined ? l.shot - 1 : -1) ?? 0, exact: true }))
  const warnings: string[] = []
  const ai = credits.filter((c) => c.ai)
  if (ai.length) warnings.push(`${ai.length} AI-generated asset${ai.length > 1 ? "s" : ""} (shots ${ai.map((c) => c.shot).join(", ")}): say the film uses AI-generated media when you post it`)
  if (existsSync(usage)) {
    const spent = readFileSync(usage, "utf8").trim().split("\n").filter(Boolean).reduce((t, l) => t + ((JSON.parse(l) as { cost?: number }).cost ?? 0), 0)
    if (spent > 0) warnings.push(`paid providers have cost $${spent.toFixed(3)} on this plan so far (work/plan/${name}/usage.jsonl)`)
  }
  const spoken = plan.shots.map((s, n) => ({ n, text: s.say })).filter((l): l is { n: number; text: string } => Boolean(l.text))
  if (spoken.length) {
    const texts = spoken.map((l) => l.text)
    let placed: { text: string; from: number; to: number; words?: { w: string; s: number }[] }[]
    let wav: string
    if (plan.voice?.engine === "elevenlabs") {
      const id = plan.voice.id ?? elevenVoices[(plan.voice.name ?? "steven").toLowerCase()]
      if (!id) throw new Error(`unknown ElevenLabs voice "${plan.voice.name}": give voice.id`)
      if (!recorded(texts, assets, id) && !o.spend) throw new Error(`ElevenLabs costs credits (${texts.join(" ").length} characters for one take). Ask the owner, then run plan again with --spend.`)
      say(`speaking ${texts.length} lines with ElevenLabs, one take`)
      const take = await speak(texts, assets, id, undefined, "elevenlabs")
      wav = take.file
      placed = texts.map((text, k) => {
        const seg = take.segments[k]!
        return { text, from: Math.max(0, seg.from - 0.03), to: seg.to + 0.08, words: take.words.filter((w) => w.start >= seg.from - 0.01 && w.start <= seg.to).map((w) => ({ w: w.text, s: w.start })) }
      })
    } else {
      say(`speaking ${texts.length} lines with Kokoro (${plan.voice?.name ?? "am_michael"})`)
      const script = join(assets, "narration.json")
      writeFileSync(script, JSON.stringify(texts))
      wav = join(assets, "narration.wav")
      placed = (JSON.parse(python("speak.py", [script, wav, plan.voice?.name ?? "am_michael", String(plan.voice?.speed ?? 1)]).trim().split(/\r?\n/).pop()!) as { lines: { text: string; from: number; to: number }[] }).lines
    }
    placed.forEach((l, k) => {
      const at = shotStart(spoken[k]!.n)! + 0.05
      const next = k + 1 < spoken.length ? shotStart(spoken[k + 1]!.n)! : end
      const room = next - at
      if (l.to - l.from > room + 0.05) warnings.push(`shot ${spoken[k]!.n + 1}: the line takes ${(l.to - l.from).toFixed(1)} s but has ${room.toFixed(1)} s before the next line or the end; give its shots more beats or cut words`)
      lines.push({ at, exact: true, src: rel(wav), from: l.from, to: l.to, text: l.text, ...(l.words ? { words: l.words } : {}), gain: plan.voice?.gain ?? 1.2 })
    })
  }
  const last = Number(shots[shots.length - 1]!.at)
  const film = {
    title: plan.title,
    idea: plan.idea,
    style: plan.style,
    channel: plan.channel,
    story: plan.story,
    size: plan.size ?? [1920, 1080],
    fps: 30,
    seconds: Math.round(end * 1000) / 1000,
    ...(plan.accent ? { accent: plan.accent } : {}),
    ...(plan.reference ? { reference: rel(locate(plan.reference)) } : {}),
    lookName,
    look,
    music: { file: rel(music), beats: rel(join(assets, `${basename(music, extname(music))}-track.json`)), gain: plan.music.gain ?? 0.85, drop: drop ?? 0 },
    hits: drop === null ? [0, last] : [0, "drop", last],
    shake: drop === null ? [0, 0] : ["drop", Math.max(drop, last - track.beat)],
    shots,
    lines,
    fx: plan.fx ?? [],
    credits: "credits.json",
  }
  if (chosen) noteLook(lookName)
  const filmFile = join(dir, "film.json")
  const creditsFile = join(dir, "credits.json")
  writeFileSync(filmFile, JSON.stringify(film, null, 1))
  writeFileSync(creditsFile, JSON.stringify(credits, null, 1))
  return { film: filmFile, credits: creditsFile, seconds: film.seconds, drop, shots: shots.length, found, warnings, look: lookName, chosen }
}

/** Puts another look on a compiled film.json, without compiling the plan again. */
export function applyLook(filmFile: string, name: string): void {
  const film = JSON.parse(readFileSync(filmFile, "utf8")) as Record<string, unknown>
  writeFileSync(filmFile, JSON.stringify({ ...film, lookName: name, look: readLook(name).look }, null, 1))
  noteLook(name)
}
