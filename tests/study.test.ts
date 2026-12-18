import { expect, test } from "bun:test"
import type { Analysis } from "../src/remix"
import { grammarOf, paceCurve, range, type Measure, type Reference } from "../src/study"

test("range gives the median, min and max", () => {
  expect(range([3, 1, 2])).toEqual({ median: 2, min: 1, max: 3 })
  expect(range([1, 2, 3, 4])).toEqual({ median: 2.5, min: 1, max: 4 })
  expect(range([])).toEqual({ median: 0, min: 0, max: 0 })
})

test("pace curve puts the busiest tenth at 1", () => {
  expect(paceCurve([1, 2, 3, 95, 96], 100)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0.67])
})

const picture: Measure["picture"] = { brightness: 50, key: "low", contrast: 40, saturation: 0.1, colourfulShare: 0.05, mainHues: ["red"], palette: [{ hex: "#000000", share: 0.6 }], letterbox: 0.12, faceShare: 0.5, shotSizes: { wide: 0, medium: 0.5, close: 0.5, extremeClose: 0 }, subjectX: null, motion: 3 }
const ref = (cuts: number[], seconds: number, beat: number): Reference => ({
  file: `C:/x/${seconds}.mp4`,
  analysis: { source: "", durationSeconds: seconds, width: 1920, height: 1080, aspect: "horizontal", hasAudio: true, cuts, cutsPerSecond: cuts.length / seconds, averageShotSeconds: seconds / (cuts.length + 1), pacing: "slow", sheet: "" } as Analysis,
  measure: { picture, sound: { tempo: 90, onsetsPerSecond: 1, cutsOnBeat: beat, loudness: -16, silentShare: 0, energyCurve: Array(10).fill(1) }, voice: null },
})

test("grammar combines references and writes notes", () => {
  const g = grammarOf("doc", [ref([10, 20, 30], 60, 0.8), ref([30], 60, 0.6)])
  expect(g.pace.cutsPerMinute).toEqual({ median: 2, min: 1, max: 3 })
  expect(g.pace.cutsOnBeat?.median).toBe(0.7)
  expect(g.notes).toContain("cuts land on the beat")
  expect(g.notes).toContain("letterboxed")
  expect(g.notes).toContain("nearly monochrome")
  expect(g.notes).toContain("no narration: music and picture carry it")
  expect(g.hook.cutsInFirst3s.median).toBe(0)
})
