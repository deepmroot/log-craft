export type ArticleShot = { kind: "article"; url: string; highlight?: string; stamp?: string; seconds?: number; line?: string }
export type PhotoShot = { kind: "photo"; url?: string; image?: string; selector?: string; focus?: { x: number; y: number }; stamp?: string; seconds?: number; line?: string }
export type SearchShot = { kind: "search"; query: string; seconds?: number; line?: string }
export type TitleShot = { kind: "title"; text: string; sub?: string; seconds?: number; line?: string }
export type NumberShot = { kind: "number"; value: number; prefix?: string; label: string; plain?: boolean; seconds?: number; line?: string }
export type OledSearchShot = { kind: "oledSearch"; query: string; seconds?: number; line?: string }
export type Shot = ArticleShot | PhotoShot | SearchShot | TitleShot | NumberShot | OledSearchShot

export type Brief = {
  title: string
  style: string
  width?: number
  height?: number
  fps?: number
  music?: string
  voice?: string
  musicPrompt?: string
  shots: Shot[]
}

export type Scene = {
  id: string
  seconds: number
  html: string
  assets: { from: string; to: string }[]
}

export type Canvas = { width: number; height: number }
