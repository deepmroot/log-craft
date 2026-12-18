// Providers that cost nothing: the free libraries (through the source router in src/gather/sources), Kokoro (a
// local voice) and ffmpeg-made sound effects. ElevenLabs is here too: its key is already part of log-craft.
import { copyFileSync, existsSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, join } from "node:path"
import type { Provider } from ".."
import { fetchClip, route as findIn, sources } from "../../gather/sources"
import { downloadTo, openverseMusic } from "../../gather/stock"
import { tools } from "../../setup/tools"
import { repoRoot } from "../../shared/paths"
import { mustRun } from "../../shared/run"
import { music, soundEffect } from "../../sound/elevenlabs"
import { effects, ffmpegSound, type Sound } from "../../sound/index"
import { speak } from "../../voice"

const libraries = (kind: "video" | "photo") => sources.filter((s) => s.kinds.includes(kind)).map((s) => s.id).join(", ")

function library(capability: "footage" | "photo"): Provider {
  const kind = capability === "footage" ? "video" : "photo"
  return {
    id: `library/${capability}`, capability, how: "find", label: `Free libraries, searched at once and ranked: ${libraries(kind)}`, price: "free", quality: 3, speed: 3, license: "per clip: Pixabay, Coverr, NASA, CC BY / BY-SA, public domain", ready: () => null,
    run: async (req, dest) => {
      const { pick } = await findIn(req.prompt, kind, { avoid: req.avoid, only: req.sources })
      dest = `${dest}${kind === "video" ? ".mp4" : extname(new URL(pick.download).pathname).toLowerCase() || ".jpg"}`
      const { start } = await fetchClip(pick, dest)
      return { id: pick.id, file: dest, provider: `library/${pick.source}`, title: pick.title, license: pick.license, credit: pick.credit, page: pick.page, ai: false, cost: 0, start }
    },
  }
}

// Sound words the ffmpeg sounds can stand in for.
const synthWords: [RegExp, Sound][] = [[/whoosh|swish|swoosh|transition|swipe/i, "whoosh"], [/boom|hit|impact|thud|bass|drop/i, "hit"], [/flash|shutter|camera|click/i, "flash"], [/tick|key|type|typing|clock/i, "tick"], [/stamp|slam|knock/i, "stamp"]]
const elevenReady = () => (process.env.ELEVENLABS_API_KEY ? null : "ELEVENLABS_API_KEY not set (elevenlabs.io)")
const elevenKey = { name: "ELEVENLABS_API_KEY", get: "elevenlabs.io/app/settings/api-keys" }
const elevenVoices: Record<string, string> = { steven: "VMCgCMbBs53ElBxVD4VB" }

export const localProviders: Provider[] = [
  library("footage"),
  library("photo"),
  {
    id: "library/music", capability: "music", how: "find", label: "Openverse: Creative Commons music (Jamendo, ccMixter, Freesound)", price: "free", quality: 3, speed: 4, license: "CC BY, CC BY-SA, CC0 (no ND, no NC)", ready: () => null,
    run: async (req, dest) => {
      const pick = (await openverseMusic(req.prompt, 10)).find((c) => !req.avoid?.has(c.id) && !req.avoid?.has(c.download))
      dest = `${dest}.mp3`
      if (!pick) throw new Error(`no free music for "${req.prompt}": try a genre and a mood`)
      await downloadTo(pick, dest)
      return { id: pick.id, file: dest, provider: "library/openverse", title: pick.title, license: pick.license, credit: pick.credit, page: pick.page, ai: false, cost: 0 }
    },
  },
  {
    id: "local/synth", capability: "sfx", how: "make", label: "Built-in ffmpeg sounds: whoosh, hit, flash, tick, stamp", price: "free", quality: 1, speed: 5, license: "made by log-craft (no licence needed)", ready: () => null,
    run: async (req, dest) => {
      const sound = synthWords.find(([re]) => re.test(req.prompt))?.[1]
      dest = `${dest}.wav`
      if (!sound) throw new Error(`the built-in sounds are whoosh, hit, flash, tick and stamp; nothing matches "${req.prompt}"`)
      await ffmpegSound(effects[sound].fallback, dest)
      return { file: dest, provider: "local/synth", title: sound, license: "made by log-craft", credit: "log-craft", ai: false, cost: 0 }
    },
  },
  {
    id: "kokoro/voice", capability: "voice", how: "make", label: "Kokoro: local narrator voices (am_michael, am_onyx, bm_george...)", price: "free", quality: 3, speed: 4, license: "Kokoro (Apache-2.0)",
    ready: () => (existsSync(tools.kokoroModel) ? null : "Kokoro isn't installed: log-craft setup voice"),
    run: async (req, dest) => {
      const lines = `${dest}.lines.json`
      writeFileSync(lines, JSON.stringify([req.prompt]))
      dest = `${dest}.wav`
      const wav = dest
      await mustRun(`"${tools.python}"`, ["-X", "utf8", `"${join(repoRoot, "src", "trailer", "speak.py")}"`, `"${lines}"`, `"${wav}"`, req.voice ?? "am_michael"], { quiet: true })
      if (wav !== dest) copyFileSync(wav, dest)
      return { file: dest, provider: "kokoro/voice", title: req.prompt, license: "Kokoro (Apache-2.0)", credit: `Voice: Kokoro ${req.voice ?? "am_michael"} (synthetic)`, ai: true, cost: 0 }
    },
  },
  {
    id: "elevenlabs/voice", capability: "voice", how: "make", label: "ElevenLabs voices (steven, or any voice id)", price: { usd: null, per: "credits", note: "ElevenLabs credits, about one per character" }, quality: 5, speed: 3, key: elevenKey, license: "ElevenLabs terms (commercial on paid plans)", ready: elevenReady,
    run: async (req, dest) => {
      dest = `${dest}.mp3`
      const id = elevenVoices[req.voice ?? "steven"] ?? req.voice ?? elevenVoices.steven!
      const take = await speak([req.prompt], dirname(dest), id, undefined, basename(dest, extname(dest)))
      if (take.file !== dest) copyFileSync(take.file, dest)
      return { file: dest, provider: "elevenlabs/voice", title: req.prompt, license: "ElevenLabs terms", credit: "Voice: ElevenLabs (synthetic)", ai: true, cost: 0 }
    },
  },
  {
    id: "elevenlabs/music", capability: "music", how: "make", label: "ElevenLabs music: instrumental to any length", price: { usd: null, per: "credits", note: "ElevenLabs credits" }, quality: 5, speed: 3, key: elevenKey, license: "ElevenLabs terms (commercial on paid plans)", ready: elevenReady,
    run: async (req, dest) => {
      dest = `${dest}.mp3`
      await music(req.prompt, req.seconds ?? 30, dest)
      return { file: dest, provider: "elevenlabs/music", title: req.prompt, license: "ElevenLabs terms", credit: "Music: AI-generated with ElevenLabs", ai: true, cost: 0 }
    },
  },
  {
    id: "elevenlabs/sfx", capability: "sfx", how: "make", label: "ElevenLabs sound effects, 0.5 to 30 s", price: { usd: null, per: "credits", note: "ElevenLabs credits" }, quality: 5, speed: 4, key: elevenKey, license: "ElevenLabs terms", ready: elevenReady,
    run: async (req, dest) => {
      dest = `${dest}.mp3`
      await soundEffect(req.prompt, Math.min(30, Math.max(0.5, req.seconds ?? 2)), dest)
      return { file: dest, provider: "elevenlabs/sfx", title: req.prompt, license: "ElevenLabs terms", credit: "Sound: AI-generated with ElevenLabs", ai: true, cost: 0 }
    },
  },
]
