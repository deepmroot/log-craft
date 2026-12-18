// The story gate. A film's story.md is written with the viral-story skill (.claude/skills/viral-story, from Tuan Le's
// "psychology behind addictive storytelling"): an idea, the script, then a table of the five gates with a verdict
// each. `film` reads the last such table and refuses to render until all five pass, because a story fix is free and
// a render isn't.
import { existsSync, readFileSync } from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { repoRoot } from "../shared/paths"

export const gates = ["Stop", "Stay", "Feel", "Finish", "Send"] as const
export type GateVerdict = { gate: string; pass: boolean; why: string }
export type StoryCheck = { file: string; ok: boolean; verdicts: GateVerdict[]; problems: string[] }

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim())

/** The last "| Gate | Verdict | ..." table in a story.md, one verdict per row. */
export function readGates(markdown: string): GateVerdict[] {
  const lines = markdown.split(/\r?\n/)
  let start = -1
  lines.forEach((line, n) => {
    const head = cells(line)
    if (line.trim().startsWith("|") && head[0]?.toLowerCase() === "gate" && head[1]?.toLowerCase() === "verdict") start = n
  })
  if (start < 0) return []
  const rows: GateVerdict[] = []
  for (const line of lines.slice(start + 2)) {
    if (!line.trim().startsWith("|")) break
    const [gate = "", verdict = "", why = ""] = cells(line)
    rows.push({ gate: gate.replace(/\*/g, ""), pass: /^\**pass\**$/i.test(verdict), why })
  }
  return rows
}

export function checkStory(markdown: string, file = "story.md"): StoryCheck {
  const verdicts = readGates(markdown)
  const problems: string[] = []
  if (!verdicts.length) problems.push(`${file} has no "| Gate | Verdict |" table: run the viral-story skill on the script first`)
  for (const gate of gates) {
    const v = verdicts.find((r) => r.gate.toLowerCase() === gate.toLowerCase())
    if (verdicts.length && !v) problems.push(`gate ${gate} has no verdict`)
    else if (v && !v.pass) problems.push(`gate ${gate} fails: ${v.why}`)
  }
  return { file, ok: problems.length === 0, verdicts, problems }
}

/** Checks the story a film.json points at ("story": "story.md", next to the film or from the repo root). */
export function storyOf(filmFile: string): StoryCheck | null {
  const film = JSON.parse(readFileSync(filmFile, "utf8")) as { story?: string }
  if (!film.story) return null
  const near = isAbsolute(film.story) ? film.story : resolve(dirname(filmFile), film.story)
  const file = existsSync(near) ? near : join(repoRoot, film.story)
  if (!existsSync(file)) return { file, ok: false, verdicts: [], problems: [`story file not found: ${film.story}`] }
  return checkStory(readFileSync(file, "utf8"), file)
}

/** The body of one of the repo's Claude skills (viral-story, viral-post), without its front matter. */
export function skill(name: string): string {
  const file = join(repoRoot, ".claude", "skills", name, "SKILL.md")
  if (!existsSync(file)) throw new Error(`no skill called ${name}`)
  return readFileSync(file, "utf8").replace(/^---[\s\S]*?---\s*/, "")
}
