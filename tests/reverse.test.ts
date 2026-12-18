import { expect, test } from "bun:test"
import { onsetScore, weightedScore } from "../src/reverse/rate"
import { scoreOf, suggestLook, type Measured } from "../src/reverse"

const summary = (over: Partial<Measured["summary"]> = {}): Measured["summary"] => ({ seconds: 16, size: [1280, 720], shots: 17, cutsPerMinute: 58, medianShot: 0.6, shortShots: 0.47, beat: 0.46, bpm: 129, light: 0.14, saturation: 0.003, colourFrames: 0.03, mono: true, dark: 0.75, letterbox: false, transitions: { flash: 6, smear: 3 }, ...over })
const measured = (over: Partial<Measured["summary"]> = {}, light = [0.1, 0.5, 0.2, 0.8, 0.1]): Measured => ({ video: "x.mp4", board: "b.png", summary: summary(over), shots: [], transitions: [], light, fps: 30 })

test("a video scores 100 against itself, and a slower, brighter cut scores lower", () => {
  expect(scoreOf(measured(), measured()).score).toBe(100)
  const off = scoreOf(measured(), measured({ cutsPerMinute: 12, medianShot: 3, shortShots: 0, light: 0.6, dark: 0.1 }, [0.8, 0.2, 0.7, 0.1, 0.9]))
  expect(off.score).toBeLessThan(60)
  expect(off.parts.find((p) => p.name === "cuts a minute")!.score).toBe(21)
})

test("the suggested look follows what was measured", () => {
  expect(suggestLook(summary()).look).toBe("particle")
  expect(suggestLook(summary({ letterbox: true })).look).toBe("cinema")
  expect(suggestLook(summary({ mono: false, saturation: 0.4, dark: 0.2 })).look).toBe("glitch")
  expect(suggestLook(summary({ mono: false, saturation: 0.1, dark: 0.2, cutsPerMinute: 10 })).look).toBe("quiet")
})

test("attack matching is symmetric, tolerates 40 ms and never counts one hit twice", () => {
  expect(onsetScore([2, 8], [2, 8])).toBe(100)
  expect(onsetScore([2, 6], [4])).toBe(67)
  expect(onsetScore([4], [2, 6])).toBe(67)
  expect(onsetScore([2], [5])).toBe(0)
  expect(onsetScore([], [])).toBeNull()
})

test("a missing measurement drops out while a real mismatch lowers the grade", () => {
  const picture = { score: 40, weight: 35 }
  const pacing = { score: 100, weight: 10 }
  expect(weightedScore([picture, pacing, { score: null, weight: 5 }])).toBe(53)
  expect(weightedScore([picture, pacing, { score: 0, weight: 5 }])).toBe(48)
})
