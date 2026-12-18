/** A soundtrack as data. Bars are counted from `offset`; lines are indexes into `narration.lines`. */
export type MusicSection = {
  source: string
  /** Exactly this many bars, or play on until a line's bar (or the end) plus `shift` bars. */
  bars?: number
  untilLine?: number
  untilEnd?: boolean
  shift?: number
  fromBar?: number
  loopBars?: number
  gain?: number
  lowpass?: number
}

export type ScorePlan = {
  bar: number
  offset: number
  sources: Record<string, { file: string; offset?: number }>
  narration: {
    /** A recorded take with its segments, or `voice` to record one take with ElevenLabs (paid, so only when the brief asks). */
    file?: string
    segments?: { from: number; to: number }[]
    voice?: string
    voiceSettings?: Record<string, unknown>
    lines: string[]
    startBar: number
    /** Lines that open a paragraph land on a bar; every other line lands on a beat. */
    paragraphs: number[]
    paragraphGap: number
    lineGap: number
    /** Extra silence before a line, in bars. */
    extraBars?: Record<string, number>
  }
  coldOpen?: { file: string; lines: { from: number; to: number; at: number }[] }
  music: MusicSection[]
  bed?: { source: string; at: number; maxSeconds: number; gain: number; fadeIn: number }
  lift?: { source: string; line: number; maxSeconds: number; gain: number; fadeIn: number }
  ending: { fadeAfter: number; fadeSeconds: number; gap: number; tail: number; returnSource: string; returnGain: number }
  mix: { musicGain: number; speechDip: number; lastLineGain: number; voiceGain: number; loudness: number }
}

export type Placed = { i: number; text: string; start: number; lead: number; speak: number; cut: [number, number] }

export type Timeline = { seconds: number; place: Placed[]; stop: number; fadeFrom: number; finalAt: number; endBar: number; barOfLine: (line: number) => number }

const round3 = (n: number) => Math.round(n * 1000) / 1000

export function layOut(plan: ScorePlan): Timeline {
  const { bar, offset, narration: n } = plan
  const beat = bar / 4
  if (!n.segments) throw new Error("the narration has no segments yet; record it first")
  if (n.segments.length !== n.lines.length) throw new Error(`narration has ${n.lines.length} lines but ${n.segments.length} segments`)
  const snap = (t: number, grid: number) => offset + Math.ceil((t - offset) / grid) * grid
  const place: Placed[] = []
  let t = offset + n.startBar * bar
  n.lines.forEach((text, i) => {
    const seg = n.segments![i]!
    const prev = place[i - 1]
    if (prev) {
      const paragraph = n.paragraphs.includes(i)
      const extra = (n.extraBars?.[i] ?? 0) * bar
      t = snap(prev.start + prev.speak + (paragraph ? n.paragraphGap : n.lineGap) + extra, paragraph ? bar : beat)
    }
    const next = n.segments![i + 1]?.from ?? seg.to + 0.6
    const cutFrom = Math.max(0, seg.from - 0.06)
    const cutTo = Math.min(seg.to + 0.22, next - 0.03)
    place.push({ i, text, start: round3(t), lead: round3(seg.from - cutFrom), speak: round3(seg.to - seg.from), cut: [round3(cutFrom), round3(cutTo)] })
  })
  const barOf = (x: number) => Math.floor((x - offset) / bar)
  const last = place[place.length - 1]!
  const fadeFrom = last.start + last.speak + plan.ending.fadeAfter
  const stop = fadeFrom + plan.ending.fadeSeconds
  const finalAt = snap(stop + plan.ending.gap, bar)
  return { seconds: Math.round((finalAt + plan.ending.tail) * 100) / 100, place, stop, fadeFrom, finalAt, endBar: barOf(stop) + 1, barOfLine: (line) => barOf(place[line]!.start) }
}

export type Chunk = { source: string; fromBar: number; bars: number; gain: number; lowpass?: number }

export function chunks(plan: ScorePlan, t: Timeline): Chunk[] {
  const out: Chunk[] = []
  let at = 0
  for (const s of plan.music) {
    const until = s.bars !== undefined ? at + s.bars : (s.untilEnd ? t.endBar : t.barOfLine(s.untilLine!)) + (s.shift ?? 0)
    while (at < until) {
      const bars = Math.min(s.loopBars ?? until - at, until - at)
      out.push({ source: s.source, fromBar: s.fromBar ?? 0, bars, gain: s.gain ?? 1, lowpass: s.lowpass })
      at += bars
    }
  }
  return out
}
