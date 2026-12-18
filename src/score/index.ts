import { spawn } from "node:child_process"
import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { say } from "../shared/run"
import { chunks, layOut, type ScorePlan, type Timeline } from "./plan"

export * from "./plan"

export function ffmpeg(args: string[], tool = "ffmpeg"): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(tool, args, { shell: false })
    let out = ""
    let err = ""
    child.stdout.on("data", (d) => (out += d))
    child.stderr.on("data", (d) => (err += d))
    child.on("error", fail)
    child.on("close", (code) => (code === 0 ? done(out + err) : fail(new Error(`${tool} exited ${code}: ${err.slice(-800)}`))))
  })
}

const stereo = "aformat=sample_rates=44100:channel_layouts=stereo"
const delay = (seconds: number) => {
  const ms = Math.trunc(seconds * 1000)
  return `adelay=${ms}|${ms}`
}

export type Score = { timeline: Timeline; master: string; voice: string; music: string; gain: number }

/** Builds the whole soundtrack: music on the grid, narration on beats, one static gain at the end. */
export async function makeScore(plan: ScorePlan, dir: string): Promise<Score> {
  const t = layOut(plan)
  const T = t.seconds
  const source = (name: string) => {
    const s = plan.sources[name]
    if (!s) throw new Error(`no music source "${name}"`)
    return s
  }
  for (const file of [...Object.values(plan.sources).map((s) => s.file), plan.narration.file!, ...(plan.coldOpen ? [plan.coldOpen.file] : [])]) if (!existsSync(file)) throw new Error(`missing sound: ${file}`)
  const inputs: string[] = []
  const graph: string[] = []
  const input = (file: string) => inputs.push("-i", file) / 2 - 1
  const pulse = chunks(plan, t).map((c, n) => {
    const s = source(c.source)
    const k = input(s.file)
    const from = (s.offset ?? plan.offset) + c.fromBar * plan.bar
    graph.push(`[${k}:a]atrim=${from.toFixed(4)}:${(from + c.bars * plan.bar).toFixed(4)},asetpts=PTS-STARTPTS,${stereo},volume=${c.gain}${c.lowpass ? `,lowpass=f=${c.lowpass}` : ""}[c${n}]`)
    return `[c${n}]`
  })
  graph.push(`${pulse.join("")}concat=n=${pulse.length}:v=0:a=1,afade=t=out:st=${t.fadeFrom.toFixed(3)}:d=${(t.stop - t.fadeFrom).toFixed(3)},apad=whole_dur=${T}[pulse]`)
  const layers = ["[pulse]"]
  if (plan.bed) {
    const b = plan.bed
    const length = Math.min(b.maxSeconds, t.stop - b.at)
    const fade = Math.max(0, Math.min(length - 0.5, t.fadeFrom - b.at))
    graph.push(`[${input(source(b.source).file)}:a]${stereo},atrim=0:${length.toFixed(3)},volume=${b.gain},afade=t=in:d=${b.fadeIn},afade=t=out:st=${fade.toFixed(3)}:d=${Math.max(0.3, length - fade).toFixed(3)},${delay(b.at)},apad=whole_dur=${T}[bed]`)
    layers.push("[bed]")
  }
  if (plan.lift) {
    const l = plan.lift
    const at = plan.offset + t.barOfLine(l.line) * plan.bar
    const length = Math.min(l.maxSeconds, t.fadeFrom - at)
    graph.push(`[${input(source(l.source).file)}:a]atrim=0:${length.toFixed(3)},asetpts=PTS-STARTPTS,${stereo},volume=${l.gain},afade=t=in:d=${l.fadeIn},afade=t=out:st=${Math.max(0, length - 0.5).toFixed(3)}:d=0.5,${delay(at)},apad=whole_dur=${T}[lift]`)
    layers.push("[lift]")
  }
  const back = T - t.finalAt
  graph.push(`[${input(source(plan.ending.returnSource).file)}:a]atrim=${plan.offset.toFixed(4)}:${(plan.offset + back).toFixed(4)},asetpts=PTS-STARTPTS,${stereo},volume=${plan.ending.returnGain},afade=t=out:st=${(back - 0.35).toFixed(3)}:d=0.35,${delay(t.finalAt)},apad=whole_dur=${T}[ret]`)
  const last = t.place[t.place.length - 1]!
  graph.push(`${layers.join("")}amix=inputs=${layers.length}:normalize=0,volume=${plan.mix.lastLineGain}:enable='between(t,${(last.start - 0.3).toFixed(2)},${(last.start + last.speak + 0.4).toFixed(2)})'[core0]`)
  graph.push("[core0][ret]amix=inputs=2:normalize=0[core]")
  graph.push(`[core]equalizer=f=1400:t=o:w=2.2:g=${plan.mix.speechDip},equalizer=f=60:t=o:w=1.2:g=2,volume=${plan.mix.musicGain}[music]`)
  const voices: string[] = []
  plan.coldOpen?.lines.forEach((l, j) => {
    const from = Math.max(0, l.from - 0.06)
    const to = l.to + 0.25
    graph.push(`[${input(plan.coldOpen!.file)}:a]atrim=${from.toFixed(3)}:${to.toFixed(3)},asetpts=PTS-STARTPTS,${stereo},afade=t=out:st=${(to - from - 0.08).toFixed(3)}:d=0.08,${delay(l.at - 0.06)},apad=whole_dur=${T}[w${j}]`)
    voices.push(`[w${j}]`)
  })
  for (const p of t.place) {
    const [from, to] = p.cut
    graph.push(`[${input(plan.narration.file!)}:a]atrim=${from.toFixed(3)}:${to.toFixed(3)},asetpts=PTS-STARTPTS,${stereo},afade=t=in:d=0.03,afade=t=out:st=${(to - from - 0.06).toFixed(3)}:d=0.06,${delay(Math.max(0, p.start - p.lead))},apad=whole_dur=${T}[x${p.i}]`)
    voices.push(`[x${p.i}]`)
  }
  graph.push(`${voices.join("")}amix=inputs=${voices.length}:normalize=0,highpass=f=80,acompressor=threshold=-24dB:ratio=3.5:attack=8:release=180:makeup=2,volume=${plan.mix.voiceGain}[voice]`)
  const duck = "sidechaincompress=threshold=0.03:ratio=4:attack=30:release=700"
  const premaster = join(dir, "premaster.wav")
  const voice = join(dir, "voiceStem.wav")
  const music = join(dir, "musicStem.wav")
  const master = join(dir, "master.wav")
  say(`score: ${t.place.length} lines, ${voices.length - t.place.length} cold-open lines, ${T} s`)
  const run = async (tail: string, outputs: string[]) => {
    const script = join(dir, "score.filter.txt")
    writeFileSync(script, [...graph, tail].join(";"))
    await ffmpeg(["-v", "error", "-y", ...inputs, "-filter_complex_script", script, ...outputs])
  }
  // Stems are for the sound checks. They get their own pass: extra outputs on the mix cut its last 60 ms.
  await run(`[voice]asplit[v1][vstem];[music][v1]${duck},apad=whole_dur=${T}[mstem]`, ["-map", "[vstem]", "-ar", "48000", voice, "-map", "[mstem]", "-ar", "48000", music])
  await run(`[voice]asplit[v1][v2];[music][v1]${duck}[md];[md][v2]amix=inputs=2:normalize=0,atrim=0:${T},alimiter=limit=0.9:level=false[out]`, ["-map", "[out]", "-ar", "48000", premaster])
  const measured = await ffmpeg(["-hide_banner", "-i", premaster, "-af", `loudnorm=I=${plan.mix.loudness}:TP=-1.5:print_format=json`, "-f", "null", "-"])
  const gain = plan.mix.loudness - Number(/"input_i"\s*:\s*"([-0-9.]+)"/.exec(measured)![1])
  await ffmpeg(["-v", "error", "-y", "-i", premaster, "-af", `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false`, master])
  say(`score: static gain ${gain.toFixed(1)} dB`)
  return { timeline: t, master, voice, music, gain }
}
