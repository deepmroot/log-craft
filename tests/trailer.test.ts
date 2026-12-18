import { expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { vary } from "../src/channel"
import { repoRoot } from "../src/shared/paths"
import { engineOf, trailerFingerprint } from "../src/trailer"

// The shipped demo is the test film, so these pass on a fresh clone.
const demo = join(repoRoot, "demo", "film.json")

test("a launchTrailer film runs on the trailer engine, an archiveDocumentary film on HyperFrames", () => {
  expect(engineOf(demo)).toBe("trailer")
  const doc = join(mkdtempSync(join(tmpdir(), "lc-")), "film.json")
  writeFileSync(doc, JSON.stringify({ title: "t", style: "archiveDocumentary", shots: [] }))
  expect(engineOf(doc)).toBe("hyperframes")
})

test("a trailer's fingerprint holds its track, every picture and its first shot", () => {
  const print = trailerFingerprint(demo)
  expect(print.music).toEqual([join(repoRoot, "demo", "assets", "music.mp3")])
  expect(print.assets).toContain(join(repoRoot, "demo", "assets", "firstComputerBug1947.jpg"))
  expect(print.assets).toContain(join(repoRoot, "demo", "assets", "sageCable.mp4"))
  expect(print.opening).toBe(`video:${join(repoRoot, "demo", "assets", "sageOperators.mp4")}`)
})

test("the same trailer twice is a twin", () => {
  const print = trailerFingerprint(demo)
  expect(vary(print, [{ ...print, film: "earlier" }]).length).toBeGreaterThan(0)
})

test("every look file loads, and an unknown look is refused by name", async () => {
  const { looks, readLook } = await import("../src/trailer")
  expect(looks().map((l) => l.name).sort()).toEqual(["cinema", "glitch", "mono", "particle", "quiet"])
  expect(() => readLook("sparkle")).toThrow(/cinema/)
})

test("without a choice the least recently used look comes next, and the same look twice in a row is a twin", async () => {
  const { freshLook } = await import("../src/trailer")
  const history = ["mono", "glitch", "quiet", "cinema"].map((look, n) => ({ look, film: `f${n}` }))
  // The machine's own look history is left out, so the answer depends only on this history.
  const next = freshLook(history, [])
  expect(next).not.toBe("cinema")
  const base = trailerFingerprint(demo)
  const last = { ...base, film: "earlier", music: [], assets: [], opening: "x", look: "cinema" }
  expect(vary({ ...base, music: [], assets: [], look: "cinema" }, [last]).some((p) => p.includes("same look"))).toBe(true)
  expect(vary({ ...base, music: [], assets: [], look: "quiet" }, [last]).some((p) => p.includes("same look"))).toBe(false)
})
