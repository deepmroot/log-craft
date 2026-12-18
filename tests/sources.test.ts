import { expect, test } from "bun:test"
import { rank, score, sources } from "../src/gather/sources"
import type { Candidate } from "../src/gather/stock"

const clip = (source: string, title: string, about = "", seconds = 20): Candidate => ({ source, kind: "video", id: `${source}-${title}`, title, about, url: "", download: `https://x/${title}.mp4`, page: "", width: 1920, height: 1080, seconds, license: "", credit: "" })

test("a candidate whose title and tags hold the query's words ranks first", () => {
  const found = [clip("archive", "Design for Dreaming (1956)", "", 540), clip("commonsVideo", "City at night", "traffic lights on a city street at night"), clip("nasa", "Rocket launch")]
  expect(rank("city traffic night", found)[0]!.title).toBe("City at night")
  expect(score("coffee beans roasting", clip("pixabay", "roasted coffee beans"))).toBeGreaterThan(score("coffee beans roasting", clip("pixabay", "coffee cup")))
})

test("a ten-minute film loses a tie to a short clip, and ties keep the source order", () => {
  expect(score("coffee", clip("archive", "coffee", "", 700))).toBeLessThan(score("coffee", clip("pixabay", "coffee", "", 15)))
  expect(rank("coffee", [clip("commonsVideo", "coffee"), clip("pixabay", "coffee")])[0]!.source).toBe("pixabay")
})

test("every source says what it has and its licence, and keyless sources cover video and photos", () => {
  for (const s of sources) expect(s.kinds.length && s.license.length).toBeTruthy()
  expect(sources.filter((s) => !s.key && s.kinds.includes("video")).length).toBeGreaterThanOrEqual(3)
  expect(sources.filter((s) => !s.key && s.kinds.includes("photo")).length).toBeGreaterThanOrEqual(3)
})
