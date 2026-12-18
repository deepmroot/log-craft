import { describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { isVideoFramework, listTemplates, resolveProjectPath, runTemplate, templatesDir } from "../src/templates"

// templates/ is gitignored and installed by `log-craft setup templates`; a fresh clone skips the catalog test.
const installed = existsSync(join(templatesDir, "video", "netflixTrailer", "build.py"))

describe("templates", () => {
  test.skipIf(!installed)("lists installed video frameworks, motion templates and skills", () => {
    const cat = listTemplates()
    expect(cat.frameworks.map((f) => f.id)).toEqual(["netflixTrailer", "streamerVertical", "streamerIrl"])
    expect(cat.frameworks.every((f) => f.ready)).toBe(true)
    expect(cat.motionTemplates.length).toBeGreaterThanOrEqual(20)
    expect(cat.skills).toContain("netflix-trailer-style")
    expect(cat.skills).toContain("rea-video")
    expect(cat.skills).toContain("viral-story")
  })

  test("resolves project paths from config JSON and rejects unknown frameworks", async () => {
    expect(isVideoFramework("netflixTrailer")).toBe(true)
    expect(isVideoFramework("streamerVertical")).toBe(true)
    expect(isVideoFramework("streamerIrl")).toBe(true)
    expect(isVideoFramework("unknownThing")).toBe(false)

    const dir = mkdtempSync(join(tmpdir(), "logcraft-tpl-"))
    try {
      const cfg = join(dir, "trailer.json")
      writeFileSync(cfg, JSON.stringify({ out: "myLaunch.ecproj" }))
      expect(resolveProjectPath("netflixTrailer", cfg)).toBe(join(dir, "myLaunch.ecproj"))

      const cfgDefault = join(dir, "spot.json")
      writeFileSync(cfgDefault, JSON.stringify({ title: "demo" }))
      expect(resolveProjectPath("netflixTrailer", cfgDefault)).toBe(join(dir, "spot.ecproj"))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    await expect(runTemplate("nope" as "netflixTrailer", "missing.json")).rejects.toThrow("unknown template framework")
  })
})
