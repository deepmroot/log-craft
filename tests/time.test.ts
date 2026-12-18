import { expect, test } from "bun:test"
import { clock } from "../src/film/time"
import type { Timeline } from "../src/score/plan"

const t = { seconds: 100, finalAt: 90, place: [{ start: 10 }, { start: 20 }, { start: 40 }] } as unknown as Timeline
const at = clock(t)

test("reads seconds, lines, the final card and the end", () => {
  expect(at(5)).toBe(5)
  expect(at("L1")).toBe(20)
  expect(at("F")).toBe(90)
  expect(at("T")).toBe(100)
  expect(at("F+0.8")).toBeCloseTo(90.8)
  expect(at("L2-1.5")).toBeCloseTo(38.5)
})

test("goes part of the way between two points", () => {
  expect(at("L0>L1@0.5")).toBe(15)
})

test("refuses times it can't read", () => {
  expect(() => at("L9")).toThrow()
  expect(() => at("soon")).toThrow()
})
