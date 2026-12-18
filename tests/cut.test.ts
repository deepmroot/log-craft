import { describe, expect, test } from "bun:test"
import { filterFor, parseFormats } from "../src/cut"

describe("cut", () => {
  test("parses social formats and rejects unknown ones", () => {
    expect(parseFormats()).toEqual(["9:16", "1:1"])
    expect(parseFormats("9:16, 1:1, 4:5")).toEqual(["9:16", "1:1", "4:5"])
    expect(() => parseFormats("9:16,21:9")).toThrow("unknown cut format")
  })

  test("builds smart, center and blur filtergraphs with clamped crop coordinates", () => {
    const center = filterFor(1920, 1080, 1080, 1920, "center", 0.2)
    expect(center).toContain("crop=608:1080:656:0")
    expect(center).toContain("scale=1080:1920")

    const smartLeft = filterFor(1920, 1080, 1080, 1920, "smart", 0.0)
    expect(smartLeft).toContain("crop=608:1080:0:0")

    const smartRight = filterFor(1920, 1080, 1080, 1920, "smart", 1.0)
    expect(smartRight).toContain("crop=608:1080:1312:0")

    const blur = filterFor(1920, 1080, 1080, 1920, "blur", 0.5)
    expect(blur).toContain("boxblur=24:2")
    expect(blur).toContain("overlay=(W-w)/2:(H-h)/2")
  })
})
