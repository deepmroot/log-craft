import { expect, test } from "bun:test"
import { paletteDistance, review, vary, type Fingerprint } from "../src/channel"
import { platform } from "../src/channel/platforms"
import type { Grammar } from "../src/study"

const print = (film: string, over: Partial<Fingerprint> = {}): Fingerprint => ({ film, date: "2026-12-03", music: [], assets: [], opening: `photo:${film}.jpg`, palette: [], cutsPerMinute: null, ...over })

test("palette distance is zero for the same colours and large for opposites", () => {
  expect(paletteDistance(["#000000", "#ffffff"], ["#ffffff", "#000000"])).toBeCloseTo(0)
  expect(paletteDistance(["#000000"], ["#ffffff"])).toBeGreaterThan(90)
  expect(paletteDistance([], ["#000000"])).toBe(Infinity)
})

test("a sibling passes", () => {
  const history = [print("The Question", { music: ["out/a/heartbeat.wav"], assets: ["sage.mp4"], palette: ["#000000", "#e9e4da"] })]
  expect(vary(print("Next", { music: ["out/b/cello.mp3"], assets: ["other.mp4"], palette: ["#2a1608", "#f0c070"] }), history)).toEqual([])
})

test("a twin is caught: same music, footage, opening and palette", () => {
  const history = [print("The Question", { music: ["out/a/Heartbeat.wav"], assets: ["sage.mp4", "logo.png"], opening: "archive:sage.mp4", palette: ["#000000", "#e9e4da"] })]
  const problems = vary(print("Nvidia", { music: ["C:/elsewhere/heartbeat.wav"], assets: ["sage.mp4", "logo.png"], opening: "archive:sage.mp4", palette: ["#010101", "#e8e3d9"] }), history, { sharedAssets: ["logo.png"] })
  expect(problems.some((p) => p.startsWith("music reused") && p.includes("heartbeat.wav"))).toBe(true)
  expect(problems.some((p) => p.startsWith("footage reused") && p.includes("sage.mp4") && !p.includes("logo.png"))).toBe(true)
  expect(problems.some((p) => p.startsWith("same opening"))).toBe(true)
  expect(problems.some((p) => p.startsWith("palette too close"))).toBe(true)
})

test("a film is never its own twin", () => {
  const p = print("Same", { music: ["a.wav"] })
  expect(vary(p, [p])).toEqual([])
})

test("review flags pace, platform length and a late hook", () => {
  const g = { pace: { cutsPerMinute: { median: 6, min: 5, max: 7 } }, picture: { brightness: { median: 50, min: 40, max: 60 }, saturation: { median: 0.2, min: 0.1, max: 0.3 } }, sound: { loudness: { median: -16, min: -17, max: -15 } } } as unknown as Grammar
  const notes = review({ seconds: 200, cutsPerMinute: 30, brightness: 50, saturation: 0.2, loudness: -16, firstCutAt: 12 }, g, platform("x"))
  expect(notes.some((n) => n.startsWith("cuts a minute"))).toBe(true)
  expect(notes.some((n) => n.includes("140 s limit"))).toBe(true)
  expect(notes.some((n) => n.includes("hook by 2 s"))).toBe(true)
  expect(notes.some((n) => n.startsWith("brightness"))).toBe(false)
  expect(review({ seconds: 60, cutsPerMinute: 6, brightness: 50, saturation: 0.2, loudness: -15, firstCutAt: 1 }, g, platform("youtube"))).toEqual([])
})

test("unknown platforms are refused", () => {
  expect(() => platform("myspace")).toThrow()
})
