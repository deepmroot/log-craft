import { expect, test } from "bun:test"
import { search, tagsOf, type ClipLog } from "../src/bank"

const words = (text: string, from: number) => text.split(" ").map((w, i) => ({ w, from: from + i * 0.3, to: from + i * 0.3 + 0.25, p: 0.9 }))
const seg = (text: string, from: number) => ({ from, to: from + text.split(" ").length * 0.3, text, words: words(text, from) })

const clip: ClipLog = {
  file: "C:/footage/talk.mp4",
  id: "talk",
  stamp: "1",
  seconds: 12,
  width: 1920,
  height: 1080,
  shots: [{ from: 0, to: 12, faceShare: 0.9, size: "medium", faceAt: [0.5, 0.4], sharpness: 200, motion: 2, brightness: 100 }],
  sound: { loudness: -18, truePeak: -3, clipping: false },
  segments: [seg("we built the launch video in a day", 0), seg("we built the launch video in one day", 4), seg("and it got a million views", 8)],
  fillers: [],
  retakes: [0],
  keep: [[4, 10]],
  tags: [],
}

test("search finds what was said, best match first, and skips retakes", () => {
  const hits = search([{ ...clip, tags: tagsOf(clip) }], "launch video")
  const said = hits.filter((h) => h.why.startsWith("said"))
  expect(said).toHaveLength(1)
  expect(said[0]!.from).toBe(4)
  expect(search([clip], "million views")[0]!.text).toBe("and it got a million views")
  expect(search([clip], "zebra")).toEqual([])
})

test("tags come from the log", () => {
  const tags = tagsOf(clip)
  expect(tags).toContain("talkingHead")
  expect(tags).toContain("medium")
  expect(tags).toContain("horizontal")
  expect(tags).toContain("locked")
  expect(tags).toContain("hasRetakes")
  expect(tags).not.toContain("bRoll")
  expect(search([{ ...clip, tags }], "talkinghead")[0]!.why).toContain("tags")
})
