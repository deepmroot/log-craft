import type { LookPatch } from "../look"

/**
 * When something happens: seconds, or a string. "L5" is where line 5 starts, "F" the final card, "T" the end;
 * add seconds ("F+0.8"), or go part of the way ("L20>L21@0.5").
 */
export type When = number | string

type Base = { id: string; from: When; to: When }
export type Size = "small" | "lower" | "mid" | "big" | "huge" | "title"

export type FilmShot =
  | (Base & { kind: "archive"; src: string; scale?: [number, number]; pan?: [number, number]; fadeIn?: number; range?: [number, number] })
  | (Base & { kind: "photo"; src: string; focus?: [number, number]; scale?: [number, number]; pan?: [number, number]; fadeOut?: number })
  | (Base & { kind: "type"; text: string; size?: Size; typeIn?: number; delay?: number; over?: boolean })
  | (Base & { kind: "lines"; rows: string[]; size?: Size; gap?: number; over?: boolean })
  | (Base & { kind: "paper"; src: string; width: number; height: number; highlight: { x: number; y: number; width: number; height: number } })
  | (Base & { kind: "counter"; value: number; label: string })
  | (Base & { kind: "chat"; question: string; answer: string })
  | (Base & { kind: "dots"; count?: number })
  | (Base & { kind: "neural"; bright?: boolean })
  | (Base & { kind: "attention"; text: string })
  | (Base & { kind: "backdrop"; src: string; fadeIn: number; fadeOutAt: number; fadeOut: number })
  | (Base & { kind: "black" })

export type Asset = { clean?: [number, number]; source?: string; author?: string; license?: string; page?: string }

export type Film = { title: string; style: string; channel?: string; look?: LookPatch; score: string; assetsDir: string; assets: Record<string, Asset>; shots: FilmShot[] }
