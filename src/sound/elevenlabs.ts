import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { workDir } from "../shared/paths"
import { say } from "../shared/run"

const cacheDir = join(workDir, "sounds")

function key(): string | undefined {
  return process.env.ELEVENLABS_API_KEY
}

export function canUseElevenLabs(): boolean {
  return Boolean(key())
}

function cached(kind: string, prompt: string, seconds: number): string {
  mkdirSync(cacheDir, { recursive: true })
  const hash = createHash("sha1").update(`${kind}|${prompt}|${seconds}`).digest("hex").slice(0, 12)
  return join(cacheDir, `${kind}-${hash}.mp3`)
}

async function post(url: string, body: unknown, out: string): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "xi-api-key": key()!, "content-type": "application/json" }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  writeFileSync(out, Buffer.from(await res.arrayBuffer()))
}

export async function soundEffect(prompt: string, seconds: number, dest: string): Promise<void> {
  const file = cached("sfx", prompt, seconds)
  if (!existsSync(file)) {
    say(`sound effect from ElevenLabs: "${prompt}"`)
    await post("https://api.elevenlabs.io/v1/sound-generation", { text: prompt, duration_seconds: seconds, prompt_influence: 0.6 }, file)
  }
  copyFileSync(file, dest)
}

export async function music(prompt: string, seconds: number, dest: string): Promise<void> {
  const length = Math.ceil(seconds)
  const file = cached("music", prompt, length)
  if (!existsSync(file)) {
    say(`music from ElevenLabs: ${length} s`)
    await post("https://api.elevenlabs.io/v1/music", { prompt, music_length_ms: length * 1000, force_instrumental: true }, file)
  }
  copyFileSync(file, dest)
}

export type MusicSection = { name: string; styles: string[]; avoid?: string[]; seconds: number }

export async function musicPlan(globalStyles: string[], avoid: string[], sections: MusicSection[], dest: string): Promise<void> {
  const plan = {
    positive_global_styles: globalStyles,
    negative_global_styles: avoid,
    sections: sections.map((s) => ({ section_name: s.name, positive_local_styles: s.styles, negative_local_styles: s.avoid ?? [], duration_ms: Math.round(s.seconds * 1000), lines: [] })),
  }
  const file = cached("plan", JSON.stringify(plan), 0)
  if (!existsSync(file)) {
    say(`music from ElevenLabs: ${sections.length} sections, ${Math.round(sections.reduce((a, s) => a + s.seconds, 0))} s`)
    await post("https://api.elevenlabs.io/v1/music", { composition_plan: plan }, file)
  }
  copyFileSync(file, dest)
}
