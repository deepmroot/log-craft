import { existsSync } from "node:fs"
import { join } from "node:path"
import { mustRun, say } from "../shared/run"
import { canUseElevenLabs, music, soundEffect } from "./elevenlabs"

export type Sound = "whoosh" | "hit" | "tick" | "flash" | "stamp"
export type Sounds = Record<Sound, string> & { bed: string; bedIsMusic: boolean }

export const effects: Record<Sound, { prompt: string; seconds: number; fallback: string }> = {
  whoosh: { prompt: "fast cinematic whoosh swish transition, short and punchy, documentary edit", seconds: 0.6, fallback: "anoisesrc=d=0.42:c=pink:a=0.9,highpass=f=300,lowpass=f=5000,afade=t=in:d=0.24:curve=exp,afade=t=out:st=0.24:d=0.18,volume=0.55" },
  hit: { prompt: "deep cinematic boom impact with sub bass tail, true crime documentary hit", seconds: 1.6, fallback: "sine=f=48:d=1.1,afade=t=out:d=1.1:curve=exp,volume=2.2" },
  flash: { prompt: "vintage camera flash and shutter click, crisp", seconds: 0.6, fallback: "anoisesrc=d=0.18:c=white:a=0.7,highpass=f=1800,afade=t=out:d=0.18:curve=exp,volume=0.4" },
  tick: { prompt: "single mechanical keyboard key press, close and crisp", seconds: 0.5, fallback: "anoisesrc=d=0.025:c=white:a=0.8,highpass=f=2500,afade=t=out:d=0.025,volume=0.35" },
  stamp: { prompt: "heavy rubber stamp slammed hard onto paper on a wooden desk, loud thud", seconds: 0.8, fallback: "sine=f=70:d=0.5,afade=t=out:d=0.5:curve=exp,volume=2" },
}

export const crimeMusicPrompt = "dark true crime documentary underscore, tense pulsing low synth bass, ticking clock percussion, ominous strings, slow steady build, cinematic, no vocals"

export async function ffmpegSound(graph: string, file: string): Promise<void> {
  await mustRun("ffmpeg", ["-v", "error", "-y", "-filter_complex", `"${graph}"`, "-ar", "48000", "-ac", "2", `"${file}"`], { quiet: true })
}

export async function makeSounds(dir: string, seconds: number, musicPrompt = crimeMusicPrompt): Promise<Sounds> {
  const live = canUseElevenLabs()
  if (!live) say("no ELEVENLABS_API_KEY: using the built-in ffmpeg sounds")
  const out = {} as Sounds
  for (const [name, fx] of Object.entries(effects) as [Sound, (typeof effects)[Sound]][]) {
    const file = join(dir, `${name}.${live ? "mp3" : "wav"}`)
    if (live) await soundEffect(fx.prompt, fx.seconds, file)
    else if (!existsSync(file)) await ffmpegSound(fx.fallback, file)
    out[name] = `assets/${name}.${live ? "mp3" : "wav"}`
  }
  out.bedIsMusic = false
  if (live) {
    try {
      await music(musicPrompt, seconds + 1, join(dir, "music.mp3"))
      out.bed = "assets/music.mp3"
      out.bedIsMusic = true
      return out
    } catch (error) {
      say(`music failed, using the drone instead: ${(error as Error).message}`)
    }
  }
  const d = Math.ceil(seconds + 1)
  await ffmpegSound(
    `sine=f=41.2:d=${d},volume=0.55[a];sine=f=61.7:d=${d},volume=0.3[b];anoisesrc=d=${d}:c=brown:a=0.5,lowpass=f=180,volume=0.5[c];[a][b][c]amix=inputs=3:normalize=0,tremolo=f=0.35:d=0.4,afade=t=in:d=0.8,afade=t=out:st=${d - 1.5}:d=1.5`,
    join(dir, "drone.wav"),
  )
  out.bed = "assets/drone.wav"
  return out
}
