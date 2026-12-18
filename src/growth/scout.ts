// The scout team: the research half of Prasad's seven "Grok Bots" (viral-post skill), run on the owner's signed-in X
// through Aside's `twitter` client. Reads only: nothing is posted, liked or followed. Each job writes a markdown report
// to work/growth/<date>/<job>.md with the posts, their numbers and links; the agent reads it with the viral-post skill
// to say why each one worked and to write angles. The niche is founder and product launches (owner, 2026-12-03).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { workDir } from "../shared/paths"

export const niche = {
  name: "founder and product launches",
  queries: ['"launch video"', '"launch trailer"', '"product launch"', '"we just launched"', '"launching today"', '"build in public"', '"product hunt"', '"launch day"'],
  noise: "-game -games -gaming -gameplay -fangame -anime -album -song -music -nft -airdrop -giveaway",
  words: ["launch", "launched", "launching", "ship", "shipped", "trailer", "demo", "product", "founder", "startup", "introducing", "build in public", "video"],
}

const onNiche = (p: Post) => niche.words.some((w) => p.text.toLowerCase().includes(w))

export type Post = { id: string; url: string; by: string; followers: number; views: number; likes: number; replies: number; reposts: number; bookmarks: number; at: string; text: string; reply: boolean; article: boolean }

const shape = `const shape = (t) => ({ id: t.id, url: 'https://x.com/' + t.author.screenName + '/status/' + t.id, by: t.author.screenName, followers: t.author.followersCount, views: t.views || 0, likes: t.likes, replies: t.replies, reposts: t.retweets, bookmarks: t.bookmarks, at: new Date(t.createdAt).toISOString(), text: t.text, reply: !!t.inReplyToId, article: /^https:\\/\\/t\\.co\\/\\w+$/.test(t.text.trim()) && !(t.media || []).length })`

async function onX<T>(body: string): Promise<T> {
  const file = join(tmpdir(), `scout-${process.pid}-${Date.now()}.js`)
  writeFileSync(file, `${shape}\n${body}`)
  try {
    const p = Bun.spawn(["aside", "repl", "--json", "--file", file], { stdout: "pipe", stderr: "pipe", env: process.env })
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
    await p.exited
    if (!out.trim()) throw new Error(err.trim().slice(0, 300) || "no output")
    const line = out.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("{")).pop()
    if (!line) throw new Error(out.trim().slice(0, 300))
    const run = JSON.parse(line).run as { content?: { text: string }[]; error: unknown }
    if (run.error) throw new Error(`Aside X client: ${JSON.stringify(run.error).slice(0, 300)}`)
    return JSON.parse((run.content ?? []).map((c) => c.text).join("").trim()) as T
  } catch (e) {
    throw new Error(`scout: the X read failed (${(e as Error).message}). Is Aside running and X signed in?`)
  } finally {
    rmSync(file, { force: true })
  }
}

function day(offset = 0): string {
  return new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)
}

async function search(queries: string[], extra: string, product: "Top" | "Latest", count: number): Promise<Post[]> {
  const found = await onX<{ all: Post[]; errors: string[] }>(`
const qs = ${JSON.stringify(queries.map((q) => `${q} ${extra}`.trim()))}
const all = []
const errors = []
for (const q of qs) { try { const r = await twitter.search(q, { count: ${count}, product: '${product}' }); all.push(...r.tweets.map(shape).filter(p => !p.reply)) } catch (e) { errors.push(e.message) } }
console.log(JSON.stringify({ all, errors }))`)
  if (found.errors.length === queries.length) throw new Error(found.errors.some((e) => e.includes("429")) ? "X is rate-limiting searches (HTTP 429); try again in about 15 minutes" : `X search failed: ${found.errors[0]}`)
  return [...new Map(found.all.map((p) => [p.id, p])).values()]
}

async function usualViews(handles: string[]): Promise<{ usual: Record<string, number>; refused: number }> {
  const file = join(workDir, "growth", "usualViews.json")
  const cache = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as Record<string, { views: number; day: string }>
  const fresh = (h: string) => cache[h] && cache[h]!.day >= day(7)
  const todo = handles.filter((h) => !fresh(h))
  for (let i = 0; i < todo.length; i += 4) {
    const got = await onX<Record<string, number | null>>(`
const hs = ${JSON.stringify(todo.slice(i, i + 4))}
const out = {}
for (const h of hs) { try { const r = await twitter.getUserTweets(h, { count: 20 }); const v = r.tweets.filter(t => t.author.screenName.toLowerCase() === h.toLowerCase() && !t.inReplyToId).map(t => t.views || 0).filter(v => v > 0).sort((a, b) => a - b); out[h] = v.length >= 5 ? v[Math.floor(v.length / 2)] : 0 } catch (e) { out[h] = null } await new Promise(r => setTimeout(r, 1500)) }
console.log(JSON.stringify(out))`)
    for (const [h, v] of Object.entries(got)) {
      if (v !== null) cache[h] = { views: v, day: day() }
    }
    if (Object.values(got).every((v) => v === null)) break
  }
  writeFileSync(file, JSON.stringify(cache, null, 1))
  return { usual: Object.fromEntries(handles.filter(fresh).map((h) => [h, cache[h]!.views])), refused: todo.filter((h) => !fresh(h)).length }
}
const firstLine = (t: string) => t.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 160) ?? ""
const n = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v))
const row = (p: Post, extra = "") => `| [@${p.by}](${p.url}) | ${n(p.views)} | ${n(p.likes)} | ${n(p.replies)} | ${n(p.bookmarks)} |${extra} ${firstLine(p.text).replace(/\|/g, "/")} |`
const head = (extra = "") => `| Post | Views | Likes | Replies | Saves |${extra} Hook |\n| --- | --- | --- | --- | --- |${extra ? " --- |" : ""} --- |`

function hookType(t: string): string {
  const l = firstLine(t).toLowerCase()
  if (/\$\s?\d|\d+\s?(k|m|b)\b|\d{2,}|\d+%/.test(l)) return "numbers"
  if (/\b(stop|never|nobody|wrong|overrated|dead|myth|unpopular|don't|isn't)\b/.test(l)) return "contrarian"
  if (/^(i|we|my|our|last|yesterday|today|after|when i)\b/.test(l)) return "story"
  if (/\b(how|why|what|here's|this is|secret|the reason)\b/.test(l) || l.endsWith("?")) return "curiosity"
  return "other"
}

export const jobs = {
  async hunter() {
    const posts = (await search(niche.queries, `min_faves:20 since:${day(7)} ${niche.noise}`, "Top", 20)).filter((p) => p.views > 0 && onNiche(p))
    const authors = [...new Set(posts.sort((a, b) => b.views - a.views).slice(0, 36).map((p) => p.by))]
    const { usual, refused } = await usualViews(authors)
    const out = posts.filter((p) => (usual[p.by] ?? 0) >= 100).map((p) => ({ p, x: p.views / usual[p.by]! })).filter((o) => o.x >= 10).sort((a, b) => b.x - a.x).slice(0, 10)
    return `# X Hunter: outliers in ${niche.name} (${day()})\n\nPosts from the last 7 days that beat their author's usual views (median of their last 20 posts). Study the idea, not the account.${refused ? `\n\nX refused ${refused} of ${authors.length} author lookups (rate limit); run again later to fill them in.` : ""}\n\n${head(" × usual |")}\n${out.map(({ p, x }) => row(p, ` ${x.toFixed(1)}× |`)).join("\n")}\n`
  },
  async quote() {
    const posts = await search(niche.queries, `min_faves:5 ${niche.noise}`, "Latest", 20)
    const hours = (p: Post) => (Date.now() - Date.parse(p.at)) / 3600000
    const out = posts.filter((p) => hours(p) <= 2 && p.views > 0 && onNiche(p)).map((p) => ({ p, pace: p.views / Math.max(0.1, hours(p)) })).sort((a, b) => b.pace - a.pace).slice(0, 10)
    return `# QT Scout: rising now (${new Date().toISOString().slice(0, 16)} UTC)\n\nUnder 2 hours old and picking up fast: quote them with a sharper angle or a counter-take while they climb.\n\n${head(" views/hour |")}\n${out.map(({ p, pace }) => row(p, ` ${n(Math.round(pace))} |`)).join("\n") || "| nothing rising right now |"}\n`
  },
  async hooks() {
    const posts = (await search([...niche.queries, '"ai agent"', "startup", "founder"], `min_faves:100 since:${day(7)} ${niche.noise}`, "Top", 20)).sort((a, b) => b.views - a.views).slice(0, 20)
    const groups: Record<string, Post[]> = {}
    for (const p of posts) (groups[hookType(p.text)] ??= []).push(p)
    return `# Hook Hunter: best hooks this week (${day()})\n\nThe 20 most-viewed posts across tech, startups and launches, grouped by hook type.\n\n${Object.entries(groups).map(([k, ps]) => `## ${k}\n\n${head()}\n${ps.map((p) => row(p)).join("\n")}`).join("\n\n")}\n`
  },
  async articles() {
    const posts = (await search(["startup", "founder", "launch", "product", "marketing", "growth", "distribution", "ai agents"], `min_faves:30 since:${day(7)} filter:links -filter:media`, "Top", 40)).filter((p) => p.article).sort((a, b) => b.bookmarks - a.bookmarks).slice(0, 5)
    return `# Article Hunter: most-saved X Articles (${day()})\n\nRead each one for its structure, its angle and why people saved it.\n\n${head()}\n${posts.map((p) => row(p)).join("\n") || "| no Articles found this week; search may not expose Article links |"}\n`
  },
  async trends() {
    const posts = await search(niche.queries, `since:${day(1)} ${niche.noise}`, "Latest", 20)
    const count: Record<string, number> = {}
    const stop = new Set(["the", "and", "for", "with", "this", "that", "you", "your", "our", "are", "was", "just", "have", "from", "it's", "its", "will", "what", "how", "but", "not", "all", "out", "now", "new", "can", "get", "one", "more", "they", "has", "who", "about", "https"])
    for (const p of posts) for (const w of new Set(p.text.replace(/https?:\/\/\S+/g, "").toLowerCase().match(/[a-z][a-z0-9.+-]{2,}/g) ?? [])) if (!stop.has(w)) count[w] = (count[w] ?? 0) + 1
    const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 25)
    const loud = posts.sort((a, b) => b.views - a.views).slice(0, 10)
    return `# Trend Watcher: last 24 hours (${day()})\n\nWords coming up most in ${niche.name} posts: ${top.map(([w, c]) => `${w} (${c})`).join(", ")}.\n\n## Loudest posts\n\n${head()}\n${loud.map((p) => row(p)).join("\n")}\n`
  },
  async brand(handle = process.env.SCOUT_HANDLE ?? "") {
    if (!handle) throw new Error("set SCOUT_HANDLE=<your X handle, without @> in .env for the brand report")
    const posts = await onX<Post[]>(`const r = await twitter.getUserTweets(${JSON.stringify(handle)}, { count: 40 }); console.log(JSON.stringify(r.tweets.filter(t => t.author.screenName.toLowerCase() === ${JSON.stringify(handle.toLowerCase())}).slice(0, 30).map(shape)))`)
    const on = posts.filter(onNiche)
    const med = (ps: Post[]) => { const v = ps.map((p) => p.views).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : 0 }
    return `# Brand Strategist: @${handle}, last ${posts.length} posts (${day()})\n\n${on.length} of ${posts.length} posts are about ${niche.name}. Median views: ${n(med(on))} on-niche, ${n(med(posts.filter((p) => !onNiche(p))))} off-niche.\n\n## Off-niche posts (drift)\n\n${head()}\n${posts.filter((p) => !onNiche(p)).map((p) => row(p)).join("\n") || "| none |"}\n\n## On-niche posts\n\n${head()}\n${on.map((p) => row(p)).join("\n") || "| none |"}\n`
  },
}

export type Job = keyof typeof jobs

export async function scout(which: Job[] | "all"): Promise<{ files: string[]; failed: string[] }> {
  const list = which === "all" ? (Object.keys(jobs) as Job[]) : which
  const dir = join(workDir, "growth", day())
  mkdirSync(dir, { recursive: true })
  const files: string[] = []
  const failed: string[] = []
  for (const job of list) {
    try {
      const file = join(dir, `${job}.md`)
      writeFileSync(file, await jobs[job]())
      files.push(file)
    } catch (e) {
      failed.push(`${job}: ${(e as Error).message}`)
    }
  }
  return { files, failed }
}
