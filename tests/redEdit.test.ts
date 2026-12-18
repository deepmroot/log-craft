import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { engineOf } from "../src/trailer"
import { readRedEdit, redFormats } from "../src/redEdit"

describe("redEdit", () => {
  test("engineOf routes redEdit films to the redEdit engine", () => {
    const dir = mkdtempSync(join(tmpdir(), "logcraft-red-"))
    try {
      const file = join(dir, "film.json")
      writeFileSync(
        file,
        JSON.stringify({
          title: "Test Red Edit",
          style: "redEdit",
          shots: [{ kind: "text", seconds: 2, text: "HELLO" }],
        }),
      )
      expect(engineOf(file)).toBe("redEdit")
      const parsed = readRedEdit(file)
      expect(parsed.shots.length).toBe(1)
      expect(redFormats.wide).toEqual({ width: 1920, height: 1080 })
      expect(redFormats.tall).toEqual({ width: 1080, height: 1920 })
      expect(redFormats.feed).toEqual({ width: 1080, height: 1350 })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("rejects invalid redEdit shot kinds", () => {
    const dir = mkdtempSync(join(tmpdir(), "logcraft-red-"))
    try {
      const file = join(dir, "bad.json")
      writeFileSync(file, JSON.stringify({ title: "Bad", style: "redEdit", shots: [{ kind: "unknown", seconds: 2 }] }))
      expect(() => readRedEdit(file)).toThrow("unknown redEdit kind")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
