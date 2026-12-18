import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
export const stylesDir = join(repoRoot, "styles")
export const workDir = join(repoRoot, "work")
export const hyperframesVersion = "0.9.26"

export function slug(text: string): string {
  const words = text
    .replace(/[^a-zA-Z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
  return words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join("") || "untitled"
}
