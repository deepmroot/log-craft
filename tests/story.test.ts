import { expect, test } from "bun:test"
import { checkStory, readGates } from "../src/story"

const table = (verdicts: string[]) => ["| Gate | Verdict | Why |", "| --- | --- | --- |", ...["Stop", "Stay", "Feel", "Finish", "Send"].map((g, n) => `| ${g} | ${verdicts[n]} | because ${g} |`)].join("\n")

test("reads the last gate table, so a rewrite's verdicts win over the first draft's", () => {
  const md = `# Story\n\n${table(["**Fail**", "**Fail**", "**Fail**", "**Fail**", "**Fail**"])}\n\n## Rewrite\n\n${table(["Pass", "Pass", "Pass", "Pass", "Pass"])}\n`
  expect(readGates(md).every((v) => v.pass)).toBe(true)
  expect(checkStory(md).ok).toBe(true)
})

test("a failed or missing gate blocks the film and says why", () => {
  const failed = checkStory(table(["Pass", "Fail", "Pass", "Pass", "Pass"]))
  expect(failed.ok).toBe(false)
  expect(failed.problems).toEqual(["gate Stay fails: because Stay"])
  expect(checkStory("| Gate | Verdict |\n| --- | --- |\n| Stop | Pass |").problems).toHaveLength(4)
  expect(checkStory("no table here").ok).toBe(false)
})
