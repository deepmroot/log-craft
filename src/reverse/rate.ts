import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { basename, extname, join, resolve } from "node:path"
import { tools } from "../setup/tools"
import { repoRoot, slug, workDir } from "../shared/paths"
import { measure, scoreOf } from "./index"

type Shot = {
  n: number; start: number; end: number
  referenceTime: number; remakeTime: number; reference: string; remake: string
  picture: number; colour: number; motion: number | null; type: number | null; typeFrames: number[]
}
type Audio = {
  referenceAudio: boolean; remakeAudio: boolean
  loudness?: number; centroid?: number; referenceOnsets?: number[]; remakeOnsets?: number[]
}
type Part = { name: string; score: number | null; weight: number; measured: string }
type Review = { rebuilt: string; changed: string; rating: number | null; judgement: string }

function mean(values: (number | null)[]) {
  const xs = values.filter((x): x is number => x !== null)
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null
}

// Sorted peaks in 20 ms steps. A peak may explain only one attack on the other track.
export function onsetScore(a: number[], b: number[]) {
  let i = 0, j = 0, matches = 0
  while (i < a.length && j < b.length) {
    if (a[i]! < b[j]! - 2) i++
    else if (b[j]! < a[i]! - 2) j++
    else {
      matches++
      i++
      j++
    }
  }
  return a.length + b.length ? Math.round(200 * matches / (a.length + b.length)) : null
}

export function weightedScore(parts: Pick<Part, "score" | "weight">[]) {
  let sum = 0, weight = 0
  for (const p of parts) {
    if (p.score === null) continue
    sum += p.score * p.weight
    weight += p.weight
  }
  return weight ? Math.round(sum / weight) : 0
}

function soundPart(audio: Audio): Part {
  const base = { name: "Sound", weight: 20 }
  if (!audio.referenceAudio || !audio.remakeAudio) {
    const both = !audio.referenceAudio && !audio.remakeAudio
    return { ...base, score: both ? null : 0, measured: both ? "Both silent" : `Only the ${audio.referenceAudio ? "reference" : "remake"} has sound` }
  }
  const onsets = onsetScore(audio.referenceOnsets!, audio.remakeOnsets!)
  return { ...base, score: mean([onsets, audio.loudness!, audio.centroid!]), measured: `Attack alignment within 40 ms ${onsets ?? "n/a"}, RMS loudness ${audio.loudness}, spectral centroid ${audio.centroid}` }
}

export function rate(reference: string, remake: string, name?: string) {
  const n = name ?? slug(basename(remake, extname(remake)))
  if (!n || /[\/:]/.test(n) || /^\.+$/.test(n)) throw new Error("Use a single folder name for --name")
  const dir = join(workDir, "reverse", n)
  for (const path of [reference, remake]) if (!existsSync(path)) throw new Error(`No such video: ${path}`)
  const ref = measure(reference, join(dir, "compare", "reference"))
  const ours = measure(remake, join(dir, "compare", "ours"))
  const pacing = scoreOf(ref, ours).parts.slice(0, 4)
  const r = Bun.spawnSync([existsSync(tools.python) ? tools.python : "python", "-X", "utf8", join(repoRoot, "src", "reverse", "rate.py"), dir], { stderr: "pipe" })
  if (r.exitCode !== 0) throw new Error(`Rating failed: ${r.stderr.toString().trim()}`)
  const { shots, sound } = JSON.parse(r.stdout.toString()) as { shots: Shot[]; sound: Audio }
  const parts: Part[] = [
    { name: "Picture", weight: 35, score: mean(shots.map(s => s.picture)), measured: "Edge overlap (75%) and pixel brightness agreement (25%)" },
    { name: "Motion", weight: 15, score: mean(shots.map(s => s.motion)), measured: "Within-shot frame difference curves" },
    { name: "Colour", weight: 15, score: mean(shots.map(s => s.colour)), measured: "Overlap of soft RGB palettes" },
    { name: "Type", weight: 5, score: mean(shots.map(s => s.type)), measured: `Aligned letter-like shapes in ${shots.filter(s => s.type !== null).length} shots on either side (estimate, no OCR)` },
    soundPart(sound),
    { name: "Pacing", weight: 10, score: mean(pacing.map(p => p.score)), measured: pacing.map(p => `${p.name} ${p.score}`).join(", ") },
  ]
  const score = weightedScore(parts)
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F"
  const ranked = shots.map(s => ({ ...s, score: weightedScore([s.picture, s.motion, s.colour, s.type].map((score, i) => ({ score, weight: parts[i]!.weight }))) }))
    .sort((a, b) => a.score - b.score)
  const worst = ranked.slice(0, 5)
  const strong = parts.filter(p => p.score !== null && p.score >= 80)
  const weak = parts.filter(p => p.score !== null && p.score < 80).sort((a, b) => a.score! - b.score!)
  const list = (ps: Part[]) => ps.map(p => `${p.name.toLowerCase()} (${p.score})`).join(", ")
  const verdict = [
    strong.length ? `The remake closely matches the reference on ${list(strong)}.` : "No measured category reaches a close match (80).",
    weak.length ? `The biggest differences, in order, are in ${list(weak)}.` : "All measured categories match closely.",
    `The weakest visual match is shot ${worst[0]!.n} at ${worst[0]!.referenceTime}s.`,
  ].join(" ")
  const file = join(dir, "rating.json"), report = join(dir, "rating.md")
  const inputs = [reference, remake].map(path => ({ path: resolve(path), modified: Bun.file(path).lastModified }))
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null
  const review: Review = JSON.stringify(previous?.inputs) === JSON.stringify(inputs) ? previous.review :
    { rebuilt: "", changed: "", rating: null, judgement: "" }
  const summary = { score, grade, parts, verdict, report, file }
  writeFileSync(file, JSON.stringify({ ...summary, inputs, pacing, sound, shots: ranked, worst, review }, null, 1))
  writeFileSync(report, [
    `# ${n} remake · ${score}/100 (${grade})`, "",
    `Reference **${basename(reference)}** · Remake **${basename(remake)}** · [Measurements](rating.json)`, "",
    verdict, "",
    "| Part | /100 | Weight | What was measured |", "| --- | ---: | ---: | --- |",
    ...parts.map(p => `| ${p.name} | ${p.score ?? "n/a"} | ${p.weight} | ${p.measured} |`), "",
    "Unmeasured parts carry no weight. Similarity does not establish creative quality.", "",
    `## Weakest visual matches among ${shots.length} detected shots`, "",
    "Each pair shows the lowest picture score in that shot at matching fractions of the two timelines. Times are in seconds.", "",
    "| Shot and visual score | Reference | Remake |", "| --- | --- | --- |",
    ...worst.map(s => `| #${s.n} · ${s.score}/100<br>Picture ${s.picture}, motion ${s.motion ?? "n/a"}, colour ${s.colour}, type ${s.type ?? "n/a"} | ${s.referenceTime}s<br>![Reference](${s.reference}) | ${s.remakeTime}s<br>![Remake](${s.remake}) |`),
    "", "## Agent's own review", "",
    `**What I rebuilt**  ${review.rebuilt || "_Awaiting visual review._"}`, "",
    `**What I changed on purpose**  ${review.changed || "_Awaiting visual review._"}`, "",
    `**My rating**  ${review.rating ?? "—"}/10. ${review.judgement}`, "",
  ].join("\n"))
  return summary
}
