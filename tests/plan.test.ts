import { expect, test } from "bun:test"
import { fitToDrop, gridOf, nearest, problems, type Plan } from "../src/plan"

test("the shots before the drop are fitted in whole beats so the drop shot lands on the drop", () => {
  expect(fitToDrop([2, 2, 4, 2], 3, 16)).toEqual([4, 4, 8, 2])
  const squeezed = fitToDrop([4, 4, 4, 2], 3, 5)
  expect(squeezed.slice(0, 3).reduce((a, b) => a + b, 0)).toBe(5)
  expect(squeezed.every((b) => b >= 1)).toBe(true)
  expect(fitToDrop([2, 2], -1, 10)).toEqual([2, 2])
})

test("the grid is the found beats, extended at the tempo on both sides", () => {
  const grid = gridOf({ seconds: 4, beat: 0.5, beats: [0.7, 1.2, 1.7], drop: 1.2 })
  expect(grid.slice(0, 5)).toEqual([-0.3, 0.2, 0.7, 1.2, 1.7])
  expect(grid[nearest(grid, 0)]).toBe(0.2)
})

test("a plan with missing fields or unknown kinds is refused before anything downloads", () => {
  const plan: Plan = { title: "t", style: "launchTrailer", music: { file: "m.mp3" }, shots: [{ kind: "video" }, { kind: "sparkle" }, { kind: "portrait", find: "a face" }, { kind: "chrome", text: "A", drop: true }, { kind: "word", text: "B", drop: true }] }
  const wrong = problems(plan)
  expect(wrong).toContain("shot 1 (video): needs src, find or make")
  expect(wrong.some((w) => w.includes('unknown kind "sparkle"'))).toBe(true)
  expect(wrong).toContain("shot 3 (portrait): can't search for or make this kind; give src")
  expect(wrong).toContain("only one shot can be the drop")
})

test("the bundled demo is a valid plan whose story passes, with every file it needs in the repo", async () => {
  const { existsSync, readFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const { repoRoot } = await import("../src/shared/paths")
  const { checkStory } = await import("../src/story")
  const dir = join(repoRoot, "demo")
  const plan = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")) as Plan
  expect(problems(plan)).toEqual([])
  expect(plan.shots.some((s) => s.find) || Boolean(plan.music.find)).toBe(false)
  const files = [plan.music.file!, ...plan.shots.flatMap((s) => [s.src, s.a?.src, s.b?.src]).filter((f): f is string => Boolean(f))]
  for (const f of files) expect(existsSync(join(dir, f))).toBe(true)
  expect(checkStory(readFileSync(join(dir, "story.md"), "utf8")).ok).toBe(true)
})
