// One look object for a film: frame, colour, type, typing rhythm, camera and texture. The defaults are The Question
// (v8b). A style's `look`, then a channel's, then the film's own `look` are laid over them, so a new film changes only
// what it names.

export type TextSize = { size: number; top: number }

export type Look = {
  width: number
  height: number
  bar: number
  ground: string
  ink: string
  dim: string
  mono: string
  sans: string
  letterSpacing: string
  grain: number
  grainFps: number
  vignette: number
  holdAfterTyping: number
  sizes: { small: TextSize; lower: TextSize; mid: TextSize; big: TextSize; huge: TextSize; huge2: TextSize; title: TextSize; label: TextSize }
  colors: { userBubble: string; userInk: string; glow: string; glowShadow: string; neural: string; attention: string }
  typing: { perChar: number; lead: number; max: number; delay: number; caretBlink: number }
  camera: { archive: [number, number]; photo: [number, number] }
  grade?: string
}

export type LookPatch = { [K in keyof Look]?: Look[K] extends unknown[] ? Look[K] : Look[K] extends object ? Partial<Look[K]> : Look[K] }

export const defaultLook: Look = {
  width: 1920,
  height: 1080,
  bar: 139,
  ground: "#000",
  ink: "#e9e4da",
  dim: "#a8a296",
  mono: "IBM Plex Mono",
  sans: "Inter",
  letterSpacing: "0.02em",
  grain: 0.13,
  grainFps: 12,
  vignette: 0.55,
  holdAfterTyping: 0.8,
  sizes: {
    small: { size: 40, top: -24 },
    lower: { size: 40, top: -120 },
    mid: { size: 46, top: -30 },
    big: { size: 66, top: -40 },
    huge: { size: 170, top: -95 },
    huge2: { size: 120, top: -80 },
    title: { size: 72, top: -40 },
    label: { size: 28, top: 70 },
  },
  colors: { userBubble: "#2a2a2d", userInk: "#eee", glow: "rgba(255,214,120,0.35)", glowShadow: "rgba(255,200,90,0.6)", neural: "#9fc4ff", attention: "#ffd27a" },
  typing: { perChar: 0.05, lead: 0.3, max: 2.4, delay: 0.1, caretBlink: 0.45 },
  camera: { archive: [1, 1.08], photo: [1, 1.1] },
}

const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

function lay<T>(base: T, patch: unknown): T {
  if (!isGroup(base) || !isGroup(patch)) return (patch === undefined ? base : patch) as T
  const out: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) out[k] = isGroup(out[k]) && isGroup(v) ? lay(out[k], v) : v
  return out as T
}

/** Lays each patch over the defaults, in order: style, channel, film. */
export function resolveLook(...patches: (LookPatch | undefined)[]): Look {
  return patches.reduce<Look>((look, p) => lay(look, p), defaultLook)
}
