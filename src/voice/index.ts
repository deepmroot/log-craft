import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { say } from "../shared/run"

export type Word = { text: string; start: number; end: number }
export type Voiceover = { file: string; seconds: number; lineStarts: number[]; words: Word[]; segments: { from: number; to: number }[] }
export type VoiceSettings = { model?: string; stability?: number; similarity_boost?: number; style?: number; use_speaker_boost?: boolean; speed?: number }

export const defaultVoice = "nPczCjzI2devNBz1zQrb"

function apiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY
  if (!key) throw new Error("set ELEVENLABS_API_KEY to make a voiceover (or drop the lines from the brief)")
  return key
}

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }

/** Whether these lines are already recorded in `dir` (so speaking them again costs nothing). */
export function recorded(lines: string[], dir: string, voice = defaultVoice, settings?: VoiceSettings, name = "voice"): boolean {
  const cache = join(dir, `${name}.json`)
  if (!existsSync(cache) || !existsSync(join(dir, `${name}.mp3`))) return false
  const { model = "eleven_multilingual_v2", ...voiceSettings } = settings ?? { stability: 0.42, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true }
  return JSON.parse(readFileSync(cache, "utf8")).key === JSON.stringify({ text: lines.join(" "), voice, model, voiceSettings })
}

/** One take for every line, so the delivery is consistent; lines are split afterwards by character timings. */
export async function speak(lines: string[], dir: string, voice = defaultVoice, settings?: VoiceSettings, name = "voice"): Promise<Voiceover> {
  const text = lines.join(" ")
  const cache = join(dir, `${name}.json`)
  const file = join(dir, `${name}.mp3`)
  const { model = "eleven_multilingual_v2", ...voiceSettings } = settings ?? { stability: 0.42, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true }
  const key = JSON.stringify({ text, voice, model, voiceSettings })
  let alignment: Alignment
  if (existsSync(cache) && existsSync(file) && JSON.parse(readFileSync(cache, "utf8")).key === key) {
    alignment = JSON.parse(readFileSync(cache, "utf8")).alignment
    say("voiceover: reusing the cached take")
  } else {
    say(`voiceover: ${text.length} characters with ElevenLabs`)
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: model, voice_settings: voiceSettings }),
    })
    if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const json = (await res.json()) as { audio_base64: string; alignment: Alignment }
    writeFileSync(file, Buffer.from(json.audio_base64, "base64"))
    alignment = json.alignment
    writeFileSync(cache, JSON.stringify({ key, text, alignment }))
  }
  const chars = alignment.characters
  const starts = alignment.character_start_times_seconds
  const ends = alignment.character_end_times_seconds
  const lineStarts: number[] = []
  const segments: { from: number; to: number }[] = []
  let offset = 0
  for (const line of lines) {
    const first = offset + (line.length - line.trimStart().length)
    const last = offset + line.trimEnd().length - 1
    lineStarts.push(starts[offset] ?? 0)
    segments.push({ from: starts[first] ?? 0, to: ends[last] ?? starts[last] ?? 0 })
    offset += line.length + 1
  }
  const words: Word[] = []
  let current = ""
  let wordStart = 0
  chars.forEach((ch, n) => {
    if (/\s/.test(ch)) {
      if (current) words.push({ text: current, start: wordStart, end: ends[n - 1] ?? starts[n]! })
      current = ""
      return
    }
    if (!current) wordStart = starts[n]!
    current += ch
  })
  if (current) words.push({ text: current, start: wordStart, end: ends[ends.length - 1]! })
  return { file, seconds: ends[ends.length - 1] ?? 0, lineStarts, words, segments }
}
